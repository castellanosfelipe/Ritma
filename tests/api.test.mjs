import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import request from 'supertest'
import nodemailer from 'nodemailer'
import { openDatabase } from '../server/database.mjs'
import { createApp } from '../server/app.mjs'
import { resetMailer } from '../server/mail.mjs'
import { addDays, localDate, summarize } from '../src/stats.ts'

const timezone = 'America/Bogota'
const date = localDate(new Date(), timezone)
const yesterday = addDays(date, -1)
const habit = {
  name: 'Leer',
  type: 'time',
  category: 'Aprendizaje',
  description: 'Cada tarde',
  icon: 'BookOpen',
  color: '#8055df',
  startDate: addDays(date, -4),
  unit: 'minutos',
  goal: 30,
  frequency: 'daily',
  days: [1, 2, 3, 4, 5, 6, 7],
  status: 'active',
}
const account = () => ({
  name: 'Nora',
  email: randomUUID() + '@example.invalid',
  password: randomUUID(),
  timezone,
})

function fixture(t) {
  const folder = mkdtempSync(join(tmpdir(), 'ritma-test-'))
  const secret = randomBytes(48).toString('hex')
  const baseUrl = 'http://127.0.0.1:4173'
  const mailer = resetMailer({}, folder)
  let db
  const launch = () => {
    db?.close()
    db = openDatabase(join(folder, 'test.sqlite'))
    return createApp({ db, secret, baseUrl, mailer })
  }
  const app = launch()
  t.after(() => {
    db.close()
    rmSync(folder, { recursive: true, force: true })
  })
  const agent = () => request.agent(app)
  return { agent, api: agent(), db, folder, launch }
}

const cookieOf = (response) => response.headers['set-cookie'][0].split(';')[0]

test('Cuenta nueva vacía, autenticación persistente, salida y caducidad', async (t) => {
  const { api, db, launch } = fixture(t)
  const input = account()
  await api.get('/api/state').expect(401)
  await api.post('/api/habits').send(habit).expect(401)
  await api
    .post('/api/register')
    .send({ ...input, password: 'abc' })
    .expect(400)
  const result = await api.post('/api/register').send(input).expect(200)
  assert.match(result.headers['set-cookie'][0], /HttpOnly; SameSite=Lax/)
  const { user, habits, entries, timer } = result.body
  assert.equal(user.name, input.name)
  assert.equal(user.demo, false)
  assert.equal(habits.length + entries.length, 0)
  assert.equal(timer, null)
  assert.equal('hash' in user, false)
  assert.notEqual(db.prepare('SELECT hash FROM users').get().hash, input.password)
  await api.patch('/api/preferences').send({ theme: 'dark', name: 'Lina' }).expect(200)
  await api.post('/api/logout').send({}).expect(200)
  await api.get('/api/state').set('Cookie', cookieOf(result)).expect(401)
  await api
    .post('/api/login')
    .send({ ...input, password: randomUUID() })
    .expect(401)
  const logged = await api
    .post('/api/login')
    .send({ ...input, email: input.email.toUpperCase() })
    .expect(200)
  assert.equal(logged.body.user.name, 'Lina')
  assert.equal(logged.body.user.theme, 'dark')
  assert.notEqual(cookieOf(logged), cookieOf(result))
  db.prepare('UPDATE sessions SET expires = ?').run(Date.now() - 1)
  await api.get('/api/state').expect(401)
  const fresh = await api.post('/api/login').send(input).expect(200)
  const restarted = request(launch())
  const loaded = await restarted.get('/api/state').set('Cookie', cookieOf(fresh)).expect(200)
  assert.deepEqual(loaded.body, fresh.body)
})

test('Dos cuentas no comparten hábitos, registros, sesiones, preferencias ni cronómetros', async (t) => {
  const { api: owner, agent } = fixture(t)
  const other = agent()
  const a = await owner.post('/api/register').send(account()).expect(200)
  await other.post('/api/register').send(account()).expect(200)
  const creation = await owner.post('/api/habits').send(habit).expect(200)
  const habitId = creation.body.habits[0].id
  const record = { id: randomUUID(), habitId, value: 20, date, note: 'Con calma' }
  await owner.post('/api/entries').send(record).expect(200)
  const timer = await owner.put('/api/timer').send({ action: 'start', habitId }).expect(200)
  await other
    .put('/api/habits/' + habitId)
    .send({ ...habit, status: 'archived' })
    .expect(404)
  await other
    .post('/api/entries')
    .send({ ...record, owner: a.body.user.id })
    .expect(404)
  await other
    .put('/api/entries/' + record.id)
    .send({ date, value: 3 })
    .expect(404)
  await other.delete('/api/entries/' + record.id).expect(404)
  await other.put('/api/timer').send({ action: 'start', habitId }).expect(404)
  await other.put('/api/timer').send({ action: 'discard', id: timer.body.timer.id }).expect(409)
  await other.patch('/api/preferences').send({ id: a.body.user.id, theme: 'dark' }).expect(200)
  const isolated = await other.get('/api/state').query({ userId: a.body.user.id }).expect(200)
  assert.deepEqual(isolated.body.habits, [])
  assert.deepEqual(isolated.body.entries, [])
  assert.equal(isolated.body.timer, null)
  const unchanged = await owner.get('/api/state').expect(200)
  assert.deepEqual(unchanged.body, timer.body)
})

test('Cambiar y eliminar registros actualiza estadísticas y mantiene metas históricas', async (t) => {
  const { api } = fixture(t)
  await api.post('/api/register').send(account()).expect(200)
  const creation = await api.post('/api/habits').send(habit).expect(200)
  const habitId = creation.body.habits[0].id
  const entry = { id: randomUUID(), habitId, value: 15, date: yesterday, note: 'Primera sesión' }
  const totals = ({ body }) => summarize(body.habits, body.entries, yesterday, yesterday, date)
  const partial = await api.post('/api/entries').send(entry).expect(200)
  assert.equal(totals(partial).percent, 50)
  const other = await api
    .post('/api/entries')
    .send({ ...entry, id: randomUUID() })
    .expect(200)
  assert.equal(totals(other).completed, 1)
  const updated = await api
    .put('/api/entries/' + entry.id)
    .send({ ...entry, value: 25 })
    .expect(200)
  assert.equal(totals(updated).byHabit[habitId].excess, 10)
  const changed = await api
    .put('/api/habits/' + habitId)
    .send({ ...habit, goal: 60 })
    .expect(200)
  assert.equal(totals(changed).completed, 1)
  assert.equal(changed.body.habits[0].plans[1].from, date)
  assert.equal(changed.body.habits[0].plans[1].goal, 60)
  await api
    .put('/api/habits/' + habitId)
    .send({ ...habit, type: 'count', unit: 'páginas' })
    .expect(409)
  await api
    .put('/api/habits/' + habitId)
    .send({ ...habit, startDate: date })
    .expect(409)
  const removed = await api.delete('/api/entries/' + entry.id).expect(200)
  assert.equal(totals(removed).percent, 50)
  for (const status of ['paused', 'active', 'archived']) {
    const version = await api
      .put('/api/habits/' + habitId)
      .send({ ...habit, status })
      .expect(200)
    assert.equal(version.body.habits[0].plans.length, 2)
    assert.equal(version.body.habits[0].plans[1].status, status)
    assert.equal(totals(version).time, 15)
    assert.equal(
      summarize(version.body.habits, [], date, date, date).scheduled,
      status === 'active' ? 1 : 0
    )
  }
})

test('El cronómetro persiste, se reanuda y solo permite guardar la sesión una vez', async (t) => {
  const { api, launch } = fixture(t)
  const auth = await api.post('/api/register').send(account()).expect(200)
  const creation = await api.post('/api/habits').send(habit).expect(200)
  const habitId = creation.body.habits[0].id
  const started = await api.put('/api/timer').send({ action: 'start', habitId }).expect(200)
  const { id } = started.body.timer
  await api.put('/api/timer').send({ action: 'start', habitId }).expect(409)
  await api
    .put('/api/habits/' + habitId)
    .send({ ...habit, status: 'paused' })
    .expect(409)
  const paused = await api.put('/api/timer').send({ action: 'pause', id }).expect(200)
  assert.equal(paused.body.timer.startedAt, null)
  assert.ok(paused.body.timer.elapsed > 0)
  const running = await api.put('/api/timer').send({ action: 'resume', id }).expect(200)
  assert.ok(running.body.timer.startedAt)
  const afterRestart = request.agent(launch()).set('Cookie', cookieOf(auth))
  const restored = await afterRestart.get('/api/state').expect(200)
  assert.deepEqual(restored.body.timer, running.body.timer)
  const entry = { id: randomUUID(), habitId, timerId: id, value: 45 / 60, date }
  await afterRestart
    .post('/api/entries')
    .send({ ...entry, value: 0 })
    .expect(400)
  const saved = await afterRestart.post('/api/entries').send(entry).expect(200)
  assert.equal(saved.body.timer, null)
  assert.equal(saved.body.entries[0].value, 0.75)
  const retry = await afterRestart.post('/api/entries').send(entry).expect(200)
  assert.deepEqual(retry.body, saved.body)
  await afterRestart
    .post('/api/entries')
    .send({ ...entry, id: randomUUID() })
    .expect(409)
})

test('Enlace privado de recuperación de uso único, expiración y cierre de sesiones anteriores', async (t) => {
  const { api, db, agent, folder } = fixture(t)
  const input = account()
  await api.post('/api/register').send(input).expect(200)
  const other = agent()
  await other.post('/api/login').send(input).expect(200)
  const requestReset = async () => {
    const reset = await agent().post('/api/forgot').send({ email: input.email }).expect(200)
    const unknown = await agent().post('/api/forgot').send({ email: account().email }).expect(200)
    assert.deepEqual(reset.body, unknown.body)
    assert.equal(reset.body.local, true)
    const mailbox = join(folder, 'correos')
    const file = readdirSync(mailbox).sort().at(-1)
    const message = readFileSync(join(mailbox, file), 'utf8')
    const link = message.split('\n').find((line) => line.startsWith('http'))
    assert.equal(new URL(link).origin, 'http://127.0.0.1:4173')
    assert.equal(new URL(link).search, '')
    return new URLSearchParams(new URL(link).hash.slice(1)).get('reset')
  }
  const password = randomUUID()
  const expired = await requestReset()
  db.prepare('UPDATE resets SET expires = ?').run(Date.now() - 1)
  await agent().post('/api/reset').send({ token: expired, password }).expect(400)
  const token = await requestReset()
  assert.notEqual(db.prepare('SELECT key FROM resets').get().key, token)
  await agent().post('/api/reset').send({ token, password }).expect(200)
  await agent().post('/api/reset').send({ token, password }).expect(400)
  await api.get('/api/state').expect(401)
  await other.get('/api/state').expect(401)
  await api.post('/api/login').send(input).expect(401)
  await api
    .post('/api/login')
    .send({ ...input, password })
    .expect(200)
  assert.equal(resetMailer({ NODE_ENV: 'production' }, folder), null)
})

test('Validación de fechas y zona local, origen de solicitudes y demo privada', async (t) => {
  const { api, agent, db } = fixture(t)
  await api.post('/api/demo').set('Origin', 'https://example.invalid').send({ timezone }).expect(403)
  const viteOrigin = 'http://127.0.0.1:5173'
  await api.post('/api/demo').set('Origin', viteOrigin).send({ timezone }).expect(403)
  const dev = createApp({
    db,
    secret: randomBytes(48).toString('hex'),
    baseUrl: 'http://127.0.0.1:4173',
    development: true,
  })
  await request(dev).post('/api/demo').set('Origin', viteOrigin).send({ timezone }).expect(200)
  await api.post('/api/demo').send({ timezone: 'No/SuchZone' }).expect(400)
  const { body } = await api.post('/api/demo').send({ timezone }).expect(200)
  assert.equal(body.user.demo, true)
  assert.equal(body.user.name, 'Felipe Castillo')
  assert.equal(body.habits.length, 5)
  assert.deepEqual(
    body.habits.map((h) => h.name),
    ['Lectura', 'Beber agua', 'Meditación', 'Ejercicio', 'Practicar inglés']
  )
  assert.equal(summarize(body.habits, body.entries, date, date, date).completed, 2)
  assert.equal(summarize(body.habits, body.entries, yesterday, yesterday, date).completed, 4)
  const repeat = await api.post('/api/demo').send({ timezone }).expect(200)
  assert.deepEqual(repeat.body, body)
  const second = await agent().post('/api/demo').send({ timezone }).expect(200)
  assert.notEqual(second.body.user.id, body.user.id)
  assert.notEqual(second.body.habits[0].id, body.habits[0].id)
  for (const badDate of [addDays(date, 1), '2025-02-29', addDays(date, -100)]) {
    await api
      .post('/api/entries')
      .send({
        id: randomUUID(),
        habitId: body.habits[0].id,
        date: badDate,
        value: 20,
      })
      .expect(400)
  }
  await api.put('/api/timer').send({ action: 'start', habitId: body.habits[1].id }).expect(400)
  const fresh = await api.post('/api/register').send(account()).expect(200)
  assert.equal(fresh.body.user.demo, false)
  assert.equal(fresh.body.habits.length, 0)
})

test('El correo de recuperación se genera en español con transporte SMTP cifrado y sin salir de la prueba', async (t) => {
  const createTransport = nodemailer.createTransport
  t.mock.method(nodemailer, 'createTransport', (options) => {
    assert.equal(options.requireTLS, true)
    return createTransport({ streamTransport: true, buffer: true })
  })
  const mailer = resetMailer({ SMTP_HOST: 'smtp.example.invalid', SMTP_FROM: 'ritma@example.invalid' })
  const recipient = 'nora@example.invalid'
  const message = await mailer.send(recipient, 'https://example.invalid/#reset=ejemplo')
  assert.equal(mailer.local, false)
  assert.deepEqual(message.envelope.to, [recipient])
  const body = message.message.toString('utf8')
  assert.match(body, /30 minutos/)
  assert.match(body, /example\.invalid\/#reset=3Dejemplo/)
  assert.match(body, /Content-Type: text\/html/i)
  assert.match(body, /Content-Type: text\/plain/i)
})

test('La recuperación en segundo plano responde igual y evita envíos duplicados entre solicitudes', async (t) => {
  const { db, api } = fixture(t)
  const input = account()
  await api.post('/api/register').send(input).expect(200)
  const queue = []
  const delivered = []
  const app = createApp({
    db,
    secret: randomUUID(),
    baseUrl: 'https://ritma.example.invalid',
    mailer: { local: false, send: async (to, link) => delivered.push({ to, link }) },
    defer: (work) => queue.push(work),
  })
  const send = (address) => request(app).post('/api/forgot').send({ email: address }).expect(200)
  const replies = await Promise.all([send(input.email), send(input.email), send(account().email)])
  assert.deepEqual(replies[0].body, replies[1].body)
  assert.deepEqual(replies[0].body, replies[2].body)
  assert.equal(queue.length, 3)
  await Promise.all(queue)
  assert.equal(delivered.length, 1)
  assert.equal(delivered[0].to, input.email)
  assert.match(delivered[0].link, /^https:\/\/ritma\.example\.invalid\/#reset=[\w-]{43}$/)
  assert.equal(db.prepare('SELECT key FROM resets').all().length, 1)
})

test('Un fallo SMTP descarta el enlace y permite volver a solicitarlo', async (t) => {
  const { db, api } = fixture(t)
  const input = account()
  await api.post('/api/register').send(input).expect(200)
  const mailer = {
    local: false,
    send: async () => {
      throw new Error('Fallo SMTP simulado')
    },
  }
  const app = createApp({ db, secret: randomUUID(), baseUrl: 'https://ritma.example.invalid', mailer })
  const send = () => request(app).post('/api/forgot').send({ email: input.email })
  await send().expect(503)
  assert.equal(db.prepare('SELECT key FROM resets').all().length, 0)
  mailer.send = async () => {}
  await send().expect(200)
  assert.equal(db.prepare('SELECT key FROM resets').all().length, 1)
})
