import { randomBytes, randomInt, randomUUID } from 'node:crypto'
import { addDays, getPeriod, localDate, monday, summarize } from '../src/stats.ts'
import { digest, transaction } from './database.mjs'
import { requireValue, text } from './validation.mjs'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const codeLifetime = 10 * 60 * 1000
const tokenLifetime = 90 * 24 * 60 * 60 * 1000
const expiredSession = 'Tu sesión terminó. Vuelve a iniciar sesión.'
const invalidCode = 'El código no es válido o ya caducó. Solicita uno nuevo en Ritma.'
const disconnected = 'Vuelve a vincular este dispositivo desde Ritma.'

function personalAccount(req) {
  requireValue(req.user, expiredSession, 401)
  requireValue(!req.user.demo, 'Crea una cuenta personal para vincular widgets.', 403)
  return req.user
}

// La sesión web no sustituye al token del dispositivo ni el token crea una sesión.
function deviceKey(req) {
  const match = /^Bearer ([a-z0-9_-]{43})$/i.exec(req.get('Authorization') ?? '')
  requireValue(match, disconnected, 401)
  return digest(match[1])
}

async function list(db, owner) {
  const rows = await db
    .prepare(
      'SELECT id, name, linked_at AS "createdAt", expires FROM widgets ' +
        'WHERE owner = ? AND linked_at IS NOT NULL AND expires > ? ORDER BY linked_at DESC'
    )
    .all(owner, Date.now())
  return {
    devices: rows.map(({ expires, ...device }) => ({
      ...device,
      expiresAt: new Date(Number(expires)).toISOString(),
    })),
  }
}

async function progress(db, key) {
  const device = await db
    .prepare(
      'SELECT w.owner, u.timezone FROM widgets w JOIN users u ON u.id = w.owner ' +
        'WHERE w.key = ? AND w.linked_at IS NOT NULL AND w.expires > ? AND u.demo = 0'
    )
    .get(key, Date.now())
  requireValue(device, disconnected, 401)
  const { owner, timezone } = device
  const date = localDate(new Date(), timezone)
  const start = addDays(date, -6)
  // Una meta semanal puede sumar registros anteriores al primer día visible.
  // Solo necesitamos remontarnos hasta ese lunes y nunca leemos las notas.
  const [rows, entries] = await Promise.all([
    db.prepare('SELECT body FROM habits WHERE owner = ? ORDER BY rowid').all(owner),
    db
      .prepare(
        'SELECT habitId AS "habitId", date, value FROM entries ' +
          'WHERE owner = ? AND date BETWEEN ? AND ? ORDER BY date DESC, createdAt DESC, rowid DESC'
      )
      .all(owner, monday(start), date),
  ])
  const habits = rows.map((row) => JSON.parse(row.body))
  const goals = habits.flatMap((habit) => {
    const goal = getPeriod(habit, entries, date, date)
    if (!goal) return []
    return [
      {
        name: habit.name,
        color: habit.color,
        value: goal.value,
        target: goal.target,
        unit: habit.type === 'time' ? 'min' : habit.unit,
        weekly: goal.frequency === 'weekly',
      },
    ]
  })
  const complete = (g) => g.value >= g.target
  const week = summarize(habits, entries, start, date, date).daily
  return {
    date,
    timezone,
    completed: goals.filter(complete).length,
    scheduled: goals.length,
    habits: goals.sort((a, b) => Number(complete(a)) - Number(complete(b))).slice(0, 6),
    week: week.map(({ date, completed, scheduled }) => ({ date, completed, scheduled })),
  }
}

export function widgetRoutes(router, db, throttle) {
  router.get('/widgets', async (req, res) => res.json(await list(db, personalAccount(req).id)))

  router.post('/widgets', throttle(20), async (req, res) => {
    const { id, epoch } = personalAccount(req)
    const name = text(req.body.name, 'el nombre del dispositivo', 60)
    const code = Array.from({ length: 12 }, () => alphabet[randomInt(alphabet.length)]).join('')
    const expires = Date.now() + codeLifetime
    await transaction(
      db,
      async (tx) => {
        const user = await tx.prepare('SELECT epoch FROM users WHERE id = ? AND demo = 0').get(id)
        requireValue(user?.epoch === epoch, expiredSession, 401)
        // Al generar un código nuevo, el anterior deja de ser válido.
        await tx
          .prepare('DELETE FROM widgets WHERE owner = ? AND (linked_at IS NULL OR expires <= ?)')
          .run(id, Date.now())
        const count = await tx.prepare('SELECT COUNT(*) AS total FROM widgets WHERE owner = ?').get(id)
        requireValue(Number(count.total) < 10, 'Desvincula un dispositivo antes de añadir otro.', 409)
        await tx
          .prepare('INSERT INTO widgets (id, owner, name, key, expires) VALUES (?, ?, ?, ?, ?)')
          .run(randomUUID(), id, name, digest(code), expires)
      },
      id
    )
    res.json({ code, expiresAt: new Date(expires).toISOString() })
  })

  router.post('/widgets/exchange', throttle(20), async (req, res) => {
    const code = text(req.body.code, 'el código', 64).replace(/[\s-]/g, '').toUpperCase()
    requireValue(code.length === 12 && [...code].every((c) => alphabet.includes(c)), invalidCode)
    const token = randomBytes(32).toString('base64url')
    const now = Date.now()
    // Este único UPDATE consume el código y guarda solo el resumen del token.
    // Si dos dispositivos lo canjean a la vez, solo uno modifica la fila.
    const linked = await db
      .prepare(
        'UPDATE widgets SET key = ?, linked_at = ?, expires = ? ' +
          'WHERE key = ? AND linked_at IS NULL AND expires > ?'
      )
      .run(digest(token), new Date(now).toISOString(), now + tokenLifetime, digest(code), now)
    requireValue(linked.changes, invalidCode)
    res.json({ token })
  })

  router.get('/widgets/today', throttle(240), async (req, res) => {
    res.json(await progress(db, deviceKey(req)))
  })

  router.delete('/widgets/current', throttle(30), async (req, res) => {
    const deleted = await db
      .prepare('DELETE FROM widgets WHERE key = ? AND linked_at IS NOT NULL AND expires > ?')
      .run(deviceKey(req), Date.now())
    requireValue(deleted.changes, disconnected, 401)
    res.json({ ok: true })
  })

  router.delete('/widgets/:id', throttle(30), async (req, res) => {
    const { id } = personalAccount(req)
    const deleted = await db
      .prepare('DELETE FROM widgets WHERE id = ? AND owner = ? AND linked_at IS NOT NULL')
      .run(req.params.id, id)
    requireValue(deleted.changes, 'No encontramos este dispositivo.', 404)
    res.json(await list(db, id))
  })
}
