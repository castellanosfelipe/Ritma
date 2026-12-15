import { callbackify, promisify } from 'node:util'
import { randomUUID, randomBytes, timingSafeEqual, scrypt } from 'node:crypto'
import passport from 'passport'
import { Strategy as LocalStrategy } from 'passport-local'
import session from 'express-session'
import { rateLimit } from 'express-rate-limit'
import { SessionStore, sessionDuration, digest, findUser, snapshot, transaction } from './database.mjs'
import { email, password, requireValue, text, timezone, PublicError } from './validation.mjs'
import { createDemo } from './demo.mjs'
import { passkeyRoutes } from './passkeys.mjs'
import { widgetRoutes } from './widgets.mjs'

const derive = promisify(scrypt)
const cost = { N: 65_536, r: 8, p: 2, maxmem: 128 * 1024 * 1024 }
const cookieName = 'ritma.sid'
const invalidLogin = 'Revisa tu correo y tu contraseña.'
const invalidToken = 'El enlace ya no es válido. Solicita uno nuevo para cambiar tu contraseña.'

async function hashPassword(value) {
  const salt = randomBytes(16).toString('hex')
  const key = await derive(value, salt, 64, cost)
  return 'scrypt-v1$' + salt + '$' + key.toString('hex')
}

async function verify(value, hash) {
  const [, salt, encoded] = hash?.split('$') ?? []
  const result = await derive(value, salt ?? '0'.repeat(32), 64, cost)
  const matches = timingSafeEqual(result, Buffer.from(encoded ?? '0'.repeat(128), 'hex'))
  return Boolean(hash && matches)
}

function configurePassport(db) {
  const auth = new passport.Passport()
  auth.serializeUser((user, done) => done(null, { id: user.id, epoch: user.epoch }))
  async function currentUser({ id, epoch }) {
    const user = await findUser(db, id)
    return user && user.epoch === epoch ? user : false
  }
  auth.deserializeUser(callbackify(currentUser))
  auth.use(
    new LocalStrategy(
      { usernameField: 'email' },
      callbackify(async (address, value) => {
        const row = await db
          .prepare('SELECT id, hash, epoch FROM users WHERE email = ? AND demo = 0')
          .get(address)
        if (!(await verify(value, row?.hash))) return false
        // A reset in another tab could have invalidated credentials during scrypt.
        return currentUser(row)
      })
    )
  )
  return auth
}

async function login(req, res, db, user) {
  await promisify(req.logIn.bind(req))(user)
  res.json(await snapshot(db, user.id))
}

const throttle = (limit) =>
  rateLimit({
    limit,
    windowMs: 15 * 60 * 1000,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Has hecho varios intentos seguidos. Espera unos minutos para volver a intentarlo.',
    },
  })

async function sendReset(db, mailer, baseUrl, address) {
  const account = await db
    .prepare('SELECT id, epoch FROM users WHERE email = ? AND demo = 0')
    .get(address)
  if (!account) return
  const token = randomBytes(32).toString('base64url')
  const key = digest(token)
  const lifetime = 30 * 60 * 1000
  const reserved = await transaction(
    db,
    async (tx) => {
      // El límite por cuenta se comparte entre las distintas instancias de Vercel.
      const now = Date.now()
      const user = await findUser(tx, account.id)
      if (!user || user.epoch !== account.epoch) return false
      await tx.prepare('DELETE FROM resets WHERE expires <= ?').run(now)
      const active = await tx.prepare('SELECT expires FROM resets WHERE owner = ?').all(account.id)
      if (active.length >= 3 || active.some((row) => Number(row.expires) > now + lifetime - 60_000))
        return false
      await tx
        .prepare('INSERT INTO resets (key, owner, expires) VALUES (?, ?, ?)')
        .run(key, account.id, now + lifetime)
      return true
    },
    account.id
  )
  if (!reserved) return
  try {
    await mailer.send(address, baseUrl + '/#reset=' + token)
  } catch {
    await db.prepare('DELETE FROM resets WHERE key = ?').run(key)
    throw new PublicError('No pudimos enviar el correo. Vuelve a intentarlo en unos minutos.', 503)
  }
}

export function authRoutes(router, db, { secret, secure, mailer, baseUrl, development, defer }) {
  const auth = configurePassport(db)
  router.use(
    session({
      name: cookieName,
      secret,
      store: new SessionStore(db),
      resave: false,
      saveUninitialized: false,
      cookie: { httpOnly: true, sameSite: 'lax', secure, maxAge: sessionDuration, path: '/' },
    })
  )
  router.use(auth.initialize(), auth.session())
  passkeyRoutes(router, db, { baseUrl, development, login, verify, throttle })
  widgetRoutes(router, db, throttle)

  router.post('/register', throttle(15), async (req, res) => {
    const address = email(req.body.email)
    const name = text(req.body.name, 'tu nombre', 80)
    const zone = timezone(req.body.timezone)
    const key = await hashPassword(password(req.body.password))
    const user = await db
      .prepare(
        `INSERT INTO users (id, email, name, hash, timezone)
         VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING RETURNING id, epoch`
      )
      .get(randomUUID(), address, name, key, zone)
    requireValue(user, 'Ese correo ya tiene cuenta. Inicia sesión con tu contraseña.', 409)
    await login(req, res, db, user)
  })

  router.post('/login', throttle(30), (req, res, next) => {
    req.body.email = email(req.body.email)
    password(req.body.password)
    auth.authenticate('local', (error, user) => {
      if (error) return next(error)
      if (!user) return next(new PublicError(invalidLogin, 401))
      login(req, res, db, user).catch(next)
    })(req, res, next)
  })

  router.post('/demo', throttle(30), async (req, res) => {
    if (req.user) return res.json(await snapshot(db, req.user.id))
    const demo = await createDemo(db, timezone(req.body.timezone))
    await login(req, res, db, demo)
  })

  router.post('/logout', async (req, res) => {
    await promisify(req.session.destroy.bind(req.session))()
    res.clearCookie(cookieName, { path: '/', httpOnly: true, sameSite: 'lax', secure })
    res.json({ message: 'Sesión cerrada.' })
  })

  router.post('/forgot', throttle(8), async (req, res) => {
    const address = email(req.body.email)
    requireValue(
      mailer,
      'El envío de correo no está configurado. Contacta con quien administra Ritma.',
      503
    )
    // En producción la respuesta no espera al SMTP ni revela si existe la cuenta.
    const delivery = sendReset(db, mailer, baseUrl, address)
    if (defer)
      defer(delivery.catch(() => console.error('No se pudo entregar el correo de recuperación.')))
    else await delivery
    const message = mailer.local
      ? 'Si existe esa cuenta, el enlace está en la carpeta «correos» de los datos locales de Ritma. Caduca en 30 minutos. El envío por correo todavía no está configurado.'
      : 'Si hay una cuenta con ese correo, recibirás un enlace válido durante 30 minutos.'
    res.json({ message, local: mailer.local })
  })

  router.post('/reset', throttle(12), async (req, res) => {
    const key = digest(text(req.body.token, 'el enlace de recuperación', 128))
    const request = await db
      .prepare('SELECT owner FROM resets WHERE key = ? AND expires > ?')
      .get(key, Date.now())
    requireValue(request, invalidToken)
    const hash = await hashPassword(password(req.body.password))
    await transaction(
      db,
      async (tx) => {
        // Only one concurrent request can consume a valid token.
        const consumed = await tx
          .prepare('DELETE FROM resets WHERE key = ? AND expires > ?')
          .run(key, Date.now())
        requireValue(consumed.changes, invalidToken)
        await tx
          .prepare('UPDATE users SET hash = ?, epoch = epoch + 1 WHERE id = ?')
          .run(hash, request.owner)
        await tx.prepare('DELETE FROM resets WHERE owner = ?').run(request.owner)
        await tx.prepare('DELETE FROM passkeys WHERE owner = ?').run(request.owner)
        await tx.prepare('DELETE FROM widgets WHERE owner = ?').run(request.owner)
        await tx.prepare('DELETE FROM sessions WHERE owner = ?').run(request.owner)
      },
      request.owner
    )
    res.json({ message: 'Contraseña actualizada. Inicia sesión con tu nueva contraseña.' })
  })
}
