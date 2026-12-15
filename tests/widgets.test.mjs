import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import request from 'supertest'
import { createApp } from '../server/app.mjs'
import { digest, openDatabase } from '../server/database.mjs'
import { openPostgres } from '../server/postgres.mjs'
import { addDays, localDate, monday, summarize, weekday } from '../src/stats.ts'

const path = '/api/widgets'
const timezone = 'Pacific/Kiritimati'
const date = localDate(new Date(), timezone)
const first = addDays(date, -6)
const habit = {
  name: 'Lectura',
  type: 'time',
  category: 'En casa',
  description: 'Descripción privada',
  icon: 'BookOpen',
  color: '#8055df',
  startDate: monday(first),
  goal: 30,
  frequency: 'daily',
  days: [1, 2, 3, 4, 5, 6, 7],
}

async function fixture(t, url) {
  const db = url ? await openPostgres(url) : openDatabase(':memory:')
  const users = []
  const messages = []
  const mailer = { local: false, send: async (_, link) => messages.push(new URL(link)) }
  const app = createApp({ db, secret: randomUUID(), baseUrl: 'http://localhost:4173', mailer })
  t.after(async () => {
    try {
      for (const owner of users) await db.prepare('DELETE FROM users WHERE id = ?').run(owner)
    } finally {
      await db.close()
    }
  })
  async function account() {
    const api = request.agent(app)
    const email = randomUUID() + '@example.invalid'
    const input = { name: 'Eva', email, password: randomUUID(), timezone }
    const { body } = await api.post('/api/register').send(input).expect(200)
    users.push(body.user.id)
    return { api, user: body.user }
  }
  const exchange = (code) =>
    request(app)
      .post(path + '/exchange')
      .send({ code })
  const device = (token) => request.agent(app).set('Authorization', 'Bearer ' + token)
  return { app, db, messages, account, exchange, device }
}

const issue = async (api, name = 'Mi iPhone') => (await api.post(path).send({ name }).expect(200)).body
const devices = async (api) => (await api.get(path).expect(200)).body.devices

async function pairAndRead(t, url) {
  const { account, db, exchange, device } = await fixture(t, url)
  const { api, user } = await account()
  const before = Date.now()
  const { code, expiresAt } = await issue(api, '  Mi Mac  ')
  assert.match(code, /^[A-HJ-NP-Z2-9]{12}$/)
  assert.ok(Date.parse(expiresAt) - before >= 600_000 && Date.parse(expiresAt) - Date.now() <= 600_000)
  const stored = () => db.prepare('SELECT key FROM widgets WHERE owner = ?').get(user.id)
  assert.equal((await stored()).key, digest(code))
  assert.deepEqual(await devices(api), [])
  const formatted = code.toLowerCase().match(/.{4}/g).join(' - ')
  const replies = await Promise.all([exchange(formatted), exchange(formatted)])
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 400])
  const paired = replies.find((r) => r.status === 200)
  assert.equal(paired.headers['set-cookie'], undefined)
  const { token } = paired.body
  assert.match(token, /^[\w-]{43}$/)
  assert.equal((await stored()).key, digest(token))
  const [entry] = await devices(api)
  assert.deepEqual(Object.keys(entry).sort(), ['createdAt', 'expiresAt', 'id', 'name'])
  assert.equal(entry.name, 'Mi Mac')
  assert.equal(Date.parse(entry.expiresAt) - Date.parse(entry.createdAt), 90 * 86_400_000)
  const client = device(token)
  const today = async () =>
    (
      await client
        .get(path + '/today')
        .expect(200)
        .expect('Cache-Control', /no-store/)
    ).body
  const empty = await today()
  assert.equal(empty.scheduled, 0)
  assert.equal(empty.week.length, 7)
  await client.get('/api/state').expect(401)
  await client.post('/api/habits').send(habit).expect(401)
  await client.get(path).expect(401)
  await client.delete(path + '/' + entry.id).expect(401)
  await api.get(path + '/today').expect(401)
  await api.delete(path + '/current').expect(401)

  const add = async (options) =>
    (
      await api
        .post('/api/habits')
        .send({ ...habit, ...options })
        .expect(200)
    ).body.habits.at(-1).id
  const log = (habitId, day, value) =>
    api
      .post('/api/entries')
      .send({ id: randomUUID(), habitId, date: day, value, note: 'Nota privada' })
      .expect(200)
  const daily = await add()
  const weekly = await add({
    name: 'Paseos',
    type: 'count',
    unit: 'paseos',
    frequency: 'weekly',
    goal: 3,
  })
  await add({ name: 'Descanso', days: [weekday(addDays(date, 1))] })
  await add({ name: 'Pausa', status: 'paused' })
  await add({ name: 'Archivo', status: 'archived' })
  await log(daily, date, 30.5)
  if (monday(first) < monday(date)) await log(weekly, monday(first), 3)
  await log(weekly, monday(date), 1)
  const { body: state } = await log(weekly, date, 1)
  const { daily: days } = summarize(state.habits, state.entries, first, date, date)
  assert.deepEqual(await today(), {
    date,
    timezone,
    scheduled: 2,
    completed: 1,
    habits: [
      { name: 'Paseos', color: habit.color, value: 2, target: 3, unit: 'paseos', weekly: true },
      { name: 'Lectura', color: habit.color, value: 30.5, target: 30, unit: 'min', weekly: false },
    ],
    week: days.map(({ date, completed, scheduled }) => ({ date, completed, scheduled })),
  })
  for (let i = 1; i <= 6; i++) await add({ name: 'Objetivo ' + i })
  const all = await today()
  assert.equal(all.scheduled, 8)
  assert.equal(all.completed, 1)
  assert.equal(all.habits.length, 6)
  assert.ok(all.habits.every((h) => h.value < h.target))

  const other = await account()
  await other.api.delete(path + '/' + entry.id).expect(404)
  assert.deepEqual(await devices(other.api), [])
  await api.post('/api/logout').send({}).expect(200)
  assert.deepEqual(await today(), all)
  await client.delete(path + '/current').expect(200)
  await client.get(path + '/today').expect(401)
}

test('Widgets de solo lectura, canje único, zona horaria y objetivos de los últimos siete días', (t) =>
  pairAndRead(t))
const pgUrl = process.env.RITMA_TEST_DATABASE_URL
test(
  'PostgreSQL vincula un solo dispositivo por código y conserva el resumen del widget',
  { skip: !pgUrl },
  (t) => pairAndRead(t, pgUrl)
)

test('El código se reemplaza y caduca. Los dispositivos se revocan desde la web o al recuperar la contraseña', async (t) => {
  const { account, app, db, exchange, device, messages } = await fixture(t)
  const { api, user } = await account()
  const guest = request.agent(app)
  await guest.post(path).send({ name: 'Widget' }).expect(401)
  await guest.post('/api/demo').send({ timezone }).expect(200)
  await guest.get(path).expect(403)
  await guest.post(path).send({ name: 'Widget' }).expect(403)
  await api.post(path).send({ name: '  ' }).expect(400)
  const previous = await issue(api)
  const expired = await issue(api)
  await exchange(previous.code).expect(400)
  const expire = () =>
    db.prepare('UPDATE widgets SET expires = ? WHERE owner = ?').run(Date.now() - 1, user.id)
  await expire()
  await exchange(expired.code).expect(400)
  async function pair() {
    const { code } = await issue(api)
    return device((await exchange(code).expect(200)).body.token)
  }
  const lost = await pair()
  await expire()
  await lost.get(path + '/today').expect(401)
  assert.deepEqual(await devices(api), [])
  const phone = await pair()
  const [record] = await devices(api)
  const mac = await pair()
  const removed = await api.delete(path + '/' + record.id).expect(200)
  assert.deepEqual(removed.body.devices, await devices(api))
  await phone.get(path + '/today').expect(401)
  await mac.get(path + '/today').expect(200)
  const pending = await issue(api)
  await api.post('/api/forgot').send({ email: user.email }).expect(200)
  const token = new URLSearchParams(messages[0].hash.slice(1)).get('reset')
  await api.post('/api/reset').send({ token, password: randomUUID() }).expect(200)
  await mac.get(path + '/today').expect(401)
  await exchange(pending.code).expect(400)
})

test('Límite de diez dispositivos por cuenta y de intentos de canje por dirección', async (t) => {
  const { account, exchange } = await fixture(t)
  const { api } = await account()
  for (let i = 0; i < 10; i++) await exchange((await issue(api)).code).expect(200)
  assert.equal((await devices(api)).length, 10)
  await api.post(path).send({ name: 'Otro dispositivo' }).expect(409)
  for (let i = 0; i < 10; i++) await exchange('invalido').expect(400)
  await exchange('invalido').expect(429)
})
