import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto'
import { test } from 'node:test'
import { isoCBOR } from '@simplewebauthn/server/helpers'
import request from 'supertest'
import { createApp } from '../server/app.mjs'
import { openDatabase } from '../server/database.mjs'
import { openPostgres } from '../server/postgres.mjs'

const origin = 'http://localhost:4173'
const path = '/api/passkeys'
const sha = (value) => createHash('sha256').update(value).digest()
const encode = (bytes) => Buffer.from(bytes).toString('base64url')
const cbor = (entries) => isoCBOR.encode(new Map(entries))

// Autenticador de prueba local. Produce una credencial ES256 efímera y firma
// los desafíos de la aplicación en memoria, sin simular el verificador.
function authenticator(options) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const { x, y } = publicKey.export({ format: 'jwk' })
  const key = cbor([
    [1, 2],
    [3, -7],
    [-1, 1],
    [-2, Buffer.from(x, 'base64url')],
    [-3, Buffer.from(y, 'base64url')],
  ])
  const raw = randomBytes(32)
  const id = encode(raw)
  const credential = { id, rawId: id, type: 'public-key', clientExtensionResults: {} }
  const rpHash = sha('localhost')
  function clientData(type, challenge) {
    return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }))
  }
  // Presencia, verificación de usuario y datos de la nueva credencial.
  const authData = Buffer.concat([
    rpHash,
    Buffer.from([0x45]),
    Buffer.alloc(4 + 16),
    Buffer.from([0, raw.length]),
    raw,
    key,
  ])
  const attestation = cbor([
    ['fmt', 'none'],
    ['attStmt', new Map()],
    ['authData', authData],
  ])
  return {
    registration: {
      ...credential,
      response: {
        clientDataJSON: encode(clientData('webauthn.create', options.challenge)),
        attestationObject: encode(attestation),
        transports: ['internal'],
      },
    },
    assertion(challenge, counter = 1, verified = true) {
      const data = clientData('webauthn.get', challenge)
      const number = Buffer.alloc(4)
      number.writeUInt32BE(counter)
      const auth = Buffer.concat([rpHash, Buffer.from([verified ? 5 : 1]), number])
      return {
        ...credential,
        response: {
          clientDataJSON: encode(data),
          authenticatorData: encode(auth),
          signature: encode(sign('sha256', Buffer.concat([auth, sha(data)]), privateKey)),
          userHandle: options.user.id,
        },
      }
    },
  }
}

async function fixture(t, url) {
  const db = url ? await openPostgres(url) : openDatabase(':memory:')
  const users = []
  const messages = []
  const mailer = { local: false, send: async (_, link) => messages.push(new URL(link)) }
  const app = createApp({ db, secret: randomUUID(), baseUrl: origin, mailer })
  const agent = () => request.agent(app).set('Origin', origin).set('Host', 'localhost:4173')
  t.after(async () => {
    try {
      for (const id of users) await db.prepare('DELETE FROM users WHERE id = ?').run(id)
    } finally {
      await db.close()
    }
  })
  async function account() {
    const api = agent()
    const email = randomUUID() + '@example.invalid'
    const password = randomUUID()
    const input = { name: 'Lina', email, password, timezone: 'UTC' }
    const { body } = await api.post('/api/register').send(input).expect(200)
    users.push(body.user.id)
    return { api, password, email, user: body.user }
  }
  return { db, agent, account, messages }
}

async function addKey({ api, password }) {
  const name = 'Equipo personal'
  const { body } = await api
    .post(path + '/register/options')
    .send({ name, password })
    .expect(200)
  assert.equal(body.rp.id, 'localhost')
  assert.equal(body.authenticatorSelection.residentKey, 'required')
  assert.equal(body.authenticatorSelection.userVerification, 'required')
  const key = authenticator(body)
  const register = () => api.post(path + '/register/verify').send({ response: key.registration })
  const result = await register().expect(200)
  await register().expect(400)
  assert.equal(result.body.passkeys.length, 1)
  const [saved] = result.body.passkeys
  assert.deepEqual(Object.keys(saved).sort(), ['createdAt', 'id', 'name'])
  assert.equal(saved.name, name)
  assert.notEqual(saved.id, key.registration.id)
  assert.equal(new Date(saved.createdAt).toISOString(), saved.createdAt)
  assert.deepEqual((await api.get(path).expect(200)).body, result.body)
  return { ...key, id: saved.id }
}

async function challenge(api) {
  const { body } = await api
    .post(path + '/login/options')
    .send({})
    .expect(200)
  assert.equal(body.rpId, 'localhost')
  assert.equal(body.userVerification, 'required')
  assert.equal(body.allowCredentials?.length ?? 0, 0)
  return body.challenge
}

const login = (api, response) => api.post(path + '/login/verify').send({ response })

async function lifecycle(t, url) {
  const { account, agent } = await fixture(t, url)
  const owner = await account()
  const other = await account()
  const client = agent()
  await client.get(path).expect(401)
  await owner.api
    .post(path + '/register/options')
    .send({ name: 'Equipo', password: randomUUID() })
    .expect(403)
  const key = await addKey(owner)
  assert.deepEqual((await other.api.get(path).expect(200)).body.passkeys, [])
  const remove = (api, password) => api.delete(path + '/' + key.id).send({ password })
  await remove(other.api, other.password).expect(404)
  await remove(owner.api, randomUUID()).expect(403)
  const response = key.assertion(await challenge(client))
  await login(agent(), response).expect(400)
  const logged = await login(client, response).expect(200)
  assert.deepEqual(logged.body.user, owner.user)
  assert.deepEqual((await client.get('/api/state').expect(200)).body, logged.body)
  await login(client, response).expect(400)
  await client.post('/api/logout').send({}).expect(200)
  await login(client, key.assertion(await challenge(client), 1)).expect(401)
  await login(client, key.assertion(await challenge(client), 2)).expect(200)
  assert.deepEqual((await remove(client, owner.password).expect(200)).body.passkeys, [])
  await client.post('/api/logout').send({}).expect(200)
  await login(client, key.assertion(await challenge(client), 3)).expect(401)
  await client.get('/api/state').expect(401)
  await client.post('/api/logout').send({}).expect(200)
}

test('Las llaves se registran, usan y revocan únicamente para la cuenta propietaria', (t) =>
  lifecycle(t))
const pgUrl = process.env.RITMA_TEST_DATABASE_URL
test('PostgreSQL conserva las llaves y sus contadores', { skip: !pgUrl }, (t) => lifecycle(t, pgUrl))

test('Los desafíos caducan y solo se aceptan una vez con verificación de usuario', async (t) => {
  const { db, agent, account } = await fixture(t)
  const key = await addKey(await account())
  const client = agent()
  const expired = await challenge(client)
  db.prepare('UPDATE passkey_challenges SET expires = ?').run(Date.now() - 1)
  await login(client, key.assertion(expired)).expect(400)
  const attempt = await challenge(client)
  await login(client, key.assertion(attempt, 1, false)).expect(401)
  await login(client, key.assertion(attempt)).expect(400)
  await client.get('/api/state').expect(401)
  const response = key.assertion(await challenge(client))
  const replies = await Promise.all([login(client, response), login(client, response)])
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 400])
})

test('La recuperación de contraseña invalida las llaves y las sesiones anteriores', async (t) => {
  const { account, agent, messages } = await fixture(t)
  const owner = await account()
  const key = await addKey(owner)
  const client = agent()
  await login(client, key.assertion(await challenge(client))).expect(200)
  const reset = agent()
  const email = owner.email
  await reset.post('/api/forgot').send({ email }).expect(200)
  const [link] = messages
  const token = link.searchParams.get('reset') ?? new URLSearchParams(link.hash.slice(1)).get('reset')
  const password = randomUUID()
  await reset.post('/api/reset').send({ token, password }).expect(200)
  await owner.api.get('/api/state').expect(401)
  await client.get('/api/state').expect(401)
  await login(client, key.assertion(await challenge(client), 2)).expect(401)
  await reset.post('/api/login').send({ email, password }).expect(200)
  assert.deepEqual((await reset.get(path).expect(200)).body.passkeys, [])
})
