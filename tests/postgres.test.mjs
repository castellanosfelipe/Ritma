import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import request from 'supertest'
import { createApp } from '../server/app.mjs'
import { openPostgres } from '../server/postgres.mjs'

const url = process.env.RITMA_TEST_DATABASE_URL
const options = { skip: !url && 'Define RITMA_TEST_DATABASE_URL con una base de pruebas.' }

test('PostgreSQL comparte sesiones y evita duplicados entre dos instancias', options, async (t) => {
  const secret = randomUUID()
  const databases = []
  const users = []
  t.after(async () => {
    try {
      for (const id of users) await databases[0].prepare('DELETE FROM users WHERE id = ?').run(id)
    } finally {
      await Promise.all(databases.map((db) => db.close()))
    }
  })
  async function instance() {
    const db = await openPostgres(url)
    databases.push(db)
    return createApp({ db, secret, baseUrl: 'http://127.0.0.1:4173' })
  }

  const a = await instance()
  const b = await instance()
  const account = {
    email: randomUUID() + '@example.invalid',
    password: randomUUID(),
    name: 'Nora',
    timezone: 'UTC',
  }
  const auth = await request(a).post('/api/register').send(account).expect(200)
  users.push(auth.body.user.id)
  assert.equal(auth.body.user.demo, false)
  assert.deepEqual(auth.body.entries, [])
  const cookie = auth.headers['set-cookie'][0].split(';')[0]
  const replicas = [a, b].map((app) => request.agent(app).set('Cookie', cookie))
  const [first, second] = replicas
  const date = new Date().toISOString().slice(0, 10)
  const habit = {
    name: 'Lectura',
    type: 'time',
    category: 'Aprendizaje',
    icon: 'BookOpen',
    color: '#8055df',
    startDate: date,
    goal: 30,
    frequency: 'weekly',
  }
  const created = await second.post('/api/habits').send(habit).expect(200)
  const habitId = created.body.habits[0].id
  const starts = await Promise.all(
    replicas.map((api) => api.put('/api/timer').send({ action: 'start', habitId }))
  )
  assert.deepEqual(starts.map((r) => r.status).sort(), [200, 409])
  const { timer } = (await first.get('/api/state').expect(200)).body
  assert.equal(timer.habitId, habitId)
  assert.ok(Number.isSafeInteger(timer.startedAt))
  assert.equal(timer.elapsed, 0)

  const entry = { id: randomUUID(), timerId: timer.id, habitId, date, value: 0.75 }
  const [saved, retry] = await Promise.all(
    replicas.map((api) => api.post('/api/entries').send(entry).expect(200))
  )
  assert.deepEqual(saved.body, retry.body)
  assert.equal(saved.body.timer, null)
  assert.equal(saved.body.entries.length, 1)
  assert.equal(saved.body.entries[0].value, entry.value)
  assert.equal(saved.body.entries[0].habitId, habitId)
  assert.ok(Number.isFinite(Date.parse(saved.body.entries[0].createdAt)))

  const guest = request.agent(b)
  const demo = await guest.post('/api/demo').send({ timezone: 'UTC' }).expect(200)
  users.push(demo.body.user.id)
  assert.equal(demo.body.user.demo, true)
  assert.equal(demo.body.habits.length, 5)
  assert.ok(demo.body.entries.length > 0)
  assert.ok(demo.body.entries.every((item) => item.habitId !== habitId))
  await guest.delete('/api/entries/' + entry.id).expect(404)
  await first.post('/api/logout').send({}).expect(200)
  await second.get('/api/state').expect(401)
  const restored = await request(b).post('/api/login').send(account).expect(200)
  assert.deepEqual(restored.body, saved.body)
})
