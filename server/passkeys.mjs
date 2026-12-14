import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { COSEALG } from '@simplewebauthn/server/helpers'
import { digest, transaction } from './database.mjs'
import { password, requireValue, text } from './validation.mjs'

const lifetime = 5 * 60 * 1000
const timeout = 120_000
// Todas las instancias ofrecen y verifican los mismos algoritmos estables en Node 24.
const supportedAlgorithmIDs = [COSEALG.ES256, COSEALG.EdDSA, COSEALG.ES384, COSEALG.RS256]
const limit = 10
const full = 'Ya tienes diez llaves de acceso. Elimina una para añadir otra.'
const expired = 'Tu sesión terminó. Inicia sesión de nuevo para continuar.'
const retry = 'Esta solicitud ya no es válida. Inicia el proceso de nuevo.'
const invalid = 'No pudimos verificar la llave de acceso. Inténtalo de nuevo o usa tu contraseña.'

function account(req) {
  requireValue(req.user, expired, 401)
  requireValue(!req.user.demo, 'Crea una cuenta personal para añadir llaves de acceso.', 403)
  return req.user
}

async function list(db, owner) {
  const passkeys = await db
    .prepare(
      'SELECT id, name, created_at AS "createdAt" FROM passkeys WHERE owner = ? ORDER BY created_at'
    )
    .all(owner)
  return { passkeys }
}

async function confirmPassword(req, db, verify) {
  const user = account(req)
  const row = await db
    .prepare('SELECT hash FROM users WHERE id = ? AND epoch = ? AND demo = 0')
    .get(user.id, user.epoch)
  requireValue(row, expired, 401)
  requireValue(await verify(password(req.body.password), row.hash), 'Revisa tu contraseña.', 403)
  return user
}

async function saveChallenge(db, req, purpose, challenge, name = null) {
  const now = Date.now()
  if (!req.user) {
    // El primer paso del acceso necesita una cookie incluso sin una cuenta activa.
    // Passport renueva la sesión y su duración al autenticar la llave.
    req.session.passkeyLogin = now
    req.session.cookie.maxAge = lifetime
    await promisify(req.session.save.bind(req.session))()
  }
  const session = digest(req.sessionID)
  const user = purpose === 'register' ? req.user : null
  await db.prepare('DELETE FROM passkey_challenges WHERE expires <= ?').run(now)
  const saved = await db
    .prepare(
      `INSERT INTO passkey_challenges (session_key, purpose, origin, challenge, expires, owner, epoch, name)
       SELECT key, ?, ?, ?, ?, ?, ?, ? FROM sessions WHERE key = ? AND expires > ?
       ON CONFLICT(session_key, purpose) DO UPDATE SET
         origin = excluded.origin, challenge = excluded.challenge, expires = excluded.expires,
         owner = excluded.owner, epoch = excluded.epoch, name = excluded.name`
    )
    .run(
      purpose,
      req.get('Origin'),
      challenge,
      now + lifetime,
      user?.id ?? null,
      user?.epoch ?? null,
      name,
      session,
      now
    )
  requireValue(saved.changes, expired, 401)
}

async function consumeChallenge(db, req, purpose) {
  // El borrado atómico impide que dos instancias acepten el mismo desafío.
  // También lo consumimos si la verificación de la firma termina en error.
  const row = await db
    .prepare(
      `DELETE FROM passkey_challenges WHERE session_key = ? AND purpose = ?
       RETURNING origin, challenge, expires, owner, epoch, name`
    )
    .get(digest(req.sessionID), purpose)
  requireValue(row && row.origin === req.get('Origin') && Number(row.expires) > Date.now(), retry)
  return row
}

function expectations(req, challenge) {
  return {
    response: req.body.response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: challenge.origin,
    expectedRPID: new URL(challenge.origin).hostname,
    requireUserVerification: true,
  }
}

export function passkeyRoutes(router, db, { baseUrl, development, login, verify, throttle }) {
  const primary = new URL(baseUrl)
  const origins = new Set([primary.origin])
  const viteOrigins = new Set()
  if (development && primary.protocol === 'http:') {
    for (const host of ['localhost', '127.0.0.1']) {
      origins.add('http://' + host + ':' + (primary.port || '80'))
      viteOrigins.add('http://' + host + ':5173')
    }
  }
  router.use('/passkeys', (req, res, next) => {
    const target = req.protocol + '://' + req.get('Host')
    const origin = req.get('Origin')
    // En desarrollo Vite sustituye Host por el del servidor local y conserva Origin.
    const knownHost = origins.has(target) || viteOrigins.has(target)
    const validOrigin = origin === target || (origins.has(target) && viteOrigins.has(origin))
    requireValue(
      knownHost && (req.method === 'GET' || validOrigin),
      'Para usar llaves de acceso, abre Ritma en ' + primary.origin + '.',
      403
    )
    next()
  })

  router.get('/passkeys', async (req, res) => res.json(await list(db, account(req).id)))

  router.post('/passkeys/register/options', throttle(12), async (req, res) => {
    const user = await confirmPassword(req, db, verify)
    const name = text(req.body.name, 'el nombre de la llave', 60)
    const excludeCredentials = await db
      .prepare('SELECT credential_id AS id FROM passkeys WHERE owner = ?')
      .all(user.id)
    requireValue(excludeCredentials.length < limit, full, 409)
    const options = await generateRegistrationOptions({
      rpName: 'Ritma',
      rpID: new URL(req.get('Origin')).hostname,
      userID: Buffer.from(user.id),
      userName: user.email,
      userDisplayName: user.name,
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      attestationType: 'none',
      supportedAlgorithmIDs,
      excludeCredentials,
      timeout,
    })
    await saveChallenge(db, req, 'register', options.challenge, name)
    res.json(options)
  })

  router.post('/passkeys/register/verify', throttle(15), async (req, res) => {
    const user = account(req)
    const challenge = await consumeChallenge(db, req, 'register')
    requireValue(user.id === challenge.owner && user.epoch === challenge.epoch, retry)
    const result = await verifyRegistrationResponse({
      ...expectations(req, challenge),
      supportedAlgorithmIDs,
    }).catch(() => null)
    requireValue(result?.verified, 'No pudimos registrar esta llave de acceso. Vuelve a intentarlo.')
    const { credential, credentialDeviceType } = result.registrationInfo
    requireValue(credential.id === req.body.response.id, retry)
    const updated = await transaction(
      db,
      async (tx) => {
        const row = await tx.prepare('SELECT epoch FROM users WHERE id = ?').get(user.id)
        requireValue(row?.epoch === user.epoch, expired, 401)
        const existing = await list(tx, user.id)
        requireValue(existing.passkeys.length < limit, full, 409)
        const saved = await tx
          .prepare(
            `INSERT INTO passkeys (id, owner, credential_id, public_key, counter, device_type, name, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(credential_id) DO NOTHING`
          )
          .run(
            randomUUID(),
            user.id,
            credential.id,
            Buffer.from(credential.publicKey).toString('base64url'),
            credential.counter,
            credentialDeviceType,
            challenge.name,
            new Date().toISOString()
          )
        requireValue(saved.changes, 'Esta llave ya está registrada. Elige otra.', 409)
        return list(tx, user.id)
      },
      user.id
    )
    res.json(updated)
  })

  router.delete('/passkeys/:id', throttle(12), async (req, res) => {
    const user = await confirmPassword(req, db, verify)
    const removed = await db
      .prepare('DELETE FROM passkeys WHERE owner = ? AND id = ?')
      .run(user.id, req.params.id)
    requireValue(removed.changes, 'No encontramos esta llave de acceso.', 404)
    res.json(await list(db, user.id))
  })

  router.post('/passkeys/login/options', throttle(30), async (req, res) => {
    const options = await generateAuthenticationOptions({
      rpID: new URL(req.get('Origin')).hostname,
      userVerification: 'required',
      timeout,
    })
    await saveChallenge(db, req, 'login', options.challenge)
    res.json(options)
  })

  router.post('/passkeys/login/verify', throttle(30), async (req, res) => {
    const challenge = await consumeChallenge(db, req, 'login')
    const response = req.body.response
    requireValue(typeof response?.id === 'string' && /^[\w-]{1,1364}$/.test(response.id), invalid, 401)
    const key = await db
      .prepare(
        `SELECT p.id, p.owner, p.public_key, p.counter, p.device_type, u.epoch
         FROM passkeys p JOIN users u ON p.owner = u.id
         WHERE p.credential_id = ? AND u.demo = 0`
      )
      .get(response.id)
    requireValue(
      key && response.response?.userHandle === Buffer.from(key.owner).toString('base64url'),
      invalid,
      401
    )
    const result = await verifyAuthenticationResponse({
      ...expectations(req, challenge),
      credential: {
        id: response.id,
        publicKey: Buffer.from(key.public_key, 'base64url'),
        counter: Number(key.counter),
      },
    }).catch(() => null)
    requireValue(
      result?.verified && result.authenticationInfo.credentialDeviceType === key.device_type,
      invalid,
      401
    )
    // Si la llave se eliminó o su contador cambió durante la verificación,
    // la respuesta ya no se puede usar para abrir una sesión.
    const updated = await db
      .prepare('UPDATE passkeys SET counter = ? WHERE id = ? AND owner = ? AND counter = ?')
      .run(result.authenticationInfo.newCounter, key.id, key.owner, key.counter)
    requireValue(updated.changes, invalid, 401)
    await login(req, res, db, { id: key.owner, epoch: key.epoch })
  })
}
