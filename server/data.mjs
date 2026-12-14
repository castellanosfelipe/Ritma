import { randomUUID } from 'node:crypto'
import { findUser, getTimer, snapshot, transaction } from './database.mjs'
import { choice, positive, requireValue, text, timezone, today, validateDate } from './validation.mjs'

const week = [1, 2, 3, 4, 5, 6, 7]

async function ownHabit(db, owner, id) {
  const row = await db
    .prepare('SELECT body FROM habits WHERE owner = ? AND id = ?')
    .get(owner, text(id, 'el hábito', 80))
  requireValue(row, 'No encontramos este hábito.', 404)
  return JSON.parse(row.body)
}

function planFor(body, from) {
  const frequency = choice(body.frequency, ['daily', 'weekly'], 'la frecuencia')
  const days = frequency === 'weekly' ? week : body.days
  requireValue(
    Array.isArray(days) && days.length > 0 && days.every((d) => week.includes(d)),
    'Elige al menos un día de la semana.'
  )
  return {
    from,
    goal: positive(body.goal),
    frequency,
    days: [...new Set(days)].sort(),
    status: choice(body.status ?? 'active', ['active', 'paused', 'archived'], 'el estado'),
  }
}

async function saveHabit(db, { owner, date, body, id }) {
  const previous = id && (await ownHabit(db, owner, id))
  const type = choice(body.type, ['time', 'count'], 'el tipo de seguimiento')
  const startDate = validateDate(body.startDate)
  const unit = type === 'time' ? 'minutos' : text(body.unit, 'la unidad', 32)
  const color = text(body.color, 'el color', 7)
  requireValue(/^#[0-9a-f]{6}$/i.test(color), 'Elige un color válido.')
  const habit = {
    id: id ?? randomUUID(),
    name: text(body.name, 'el nombre del hábito', 80),
    description: text(body.description, 'la descripción', 500, true),
    category: text(body.category, 'la categoría', 50),
    icon: text(body.icon, 'el icono', 64),
    color,
    startDate,
    type,
    unit,
    plans: [],
  }
  const plan = planFor(body, startDate)
  if (previous) {
    const timer = await getTimer(db, owner)
    const timing = timer?.habitId === id
    const changedBasis =
      previous.type !== type || previous.unit !== unit || previous.startDate !== startDate
    requireValue(
      !timing || (!changedBasis && plan.status === 'active'),
      'Finaliza o descarta el cronómetro de este hábito antes de hacer ese cambio.',
      409
    )
    if (changedBasis) {
      const hasEntries = await db
        .prepare('SELECT 1 FROM entries WHERE owner = ? AND habitId = ? LIMIT 1')
        .get(owner, id)
      requireValue(
        !hasEntries,
        'El tipo, la unidad y la fecha inicial se conservan cuando hay registros.',
        409
      )
    } else {
      // Preserve all past dates, replacing only today's version on repeated edits.
      const latest = previous.plans.at(-1)
      if (JSON.stringify({ ...plan, from: latest.from }) === JSON.stringify(latest)) {
        habit.plans = previous.plans
      } else {
        plan.from = date > startDate ? date : startDate
        habit.plans = previous.plans.filter((item) => item.from < plan.from)
        habit.plans.push(plan)
      }
    }
  }
  if (!habit.plans.length) habit.plans.push(plan)
  await db
    .prepare(
      `INSERT INTO habits (owner, id, body) VALUES (?, ?, ?)
    ON CONFLICT(owner, id) DO UPDATE SET body = excluded.body`
    )
    .run(owner, habit.id, JSON.stringify(habit))
}

async function saveEntry(db, { owner, date: now, body, id }) {
  const updating = Boolean(id)
  const entryId = updating ? id : text(body.id, 'el identificador del registro', 80)
  requireValue(/^[a-z0-9_-]+$/i.test(entryId), 'El identificador del registro no es válido.')
  const previous = await db
    .prepare('SELECT habitId AS "habitId", date, value, note FROM entries WHERE owner = ? AND id = ?')
    .get(owner, entryId)
  if (updating) requireValue(previous, 'No encontramos este registro.', 404)
  const habit = await ownHabit(db, owner, updating ? previous.habitId : body.habitId)
  const date = validateDate(body.date)
  requireValue(
    date >= habit.startDate && date <= now,
    'Elige una fecha entre el inicio del hábito y hoy.'
  )
  const value = positive(body.value)
  const note = text(body.note, 'la nota', 1000, true)

  if (updating) {
    await db
      .prepare('UPDATE entries SET date = ?, value = ?, note = ? WHERE owner = ? AND id = ?')
      .run(date, value, note, owner, entryId)
    return
  }
  if (previous) {
    // A retry after a network interruption must not record the same session twice.
    requireValue(
      previous.habitId === habit.id &&
        previous.date === date &&
        previous.value === value &&
        previous.note === note,
      'Este registro ya existe. Actualiza la página.',
      409
    )
    return
  }
  if (body.timerId != null) {
    const consumed = await db
      .prepare('DELETE FROM timers WHERE owner = ? AND id = ? AND habitId = ?')
      .run(owner, text(body.timerId, 'el cronómetro', 80), habit.id)
    requireValue(consumed.changes, 'Este cronómetro ya no está disponible. Actualiza la página.', 409)
  }
  await db
    .prepare(
      'INSERT INTO entries (owner, id, habitId, date, value, note, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(owner, entryId, habit.id, date, value, note, new Date().toISOString())
}

async function removeEntry(db, { owner, id }) {
  const result = await db.prepare('DELETE FROM entries WHERE owner = ? AND id = ?').run(owner, id)
  requireValue(result.changes, 'No encontramos este registro.', 404)
}

async function changeTimer(db, { owner, date, body }) {
  const action = choice(body.action, ['start', 'pause', 'resume', 'discard'], 'el cronómetro')
  const timer = await getTimer(db, owner)
  const now = Date.now()
  if (action === 'start') {
    const habit = await ownHabit(db, owner, body.habitId)
    const plan = habit.plans.findLast((item) => item.from <= date)
    requireValue(
      habit.type === 'time' && plan?.status === 'active',
      'Elige un hábito activo con seguimiento por tiempo.'
    )
    requireValue(!timer, 'Ya tienes un cronómetro. Finalízalo antes de iniciar otro.', 409)
    await db
      .prepare(
        'INSERT INTO timers (owner, id, habitId, startedAt, elapsed, date) VALUES (?, ?, ?, ?, 0, ?)'
      )
      .run(owner, randomUUID(), habit.id, now, date)
    return
  }
  requireValue(
    timer && timer.id === body.id,
    'Este cronómetro ya no está disponible. Actualiza la página.',
    409
  )
  if (action === 'discard') {
    await db.prepare('DELETE FROM timers WHERE owner = ? AND id = ?').run(owner, timer.id)
  } else if (action === 'pause' && timer.startedAt != null) {
    await db
      .prepare('UPDATE timers SET elapsed = ?, startedAt = NULL WHERE owner = ? AND id = ?')
      .run(timer.elapsed + Math.max(0, now - timer.startedAt), owner, timer.id)
  } else if (action === 'resume' && timer.startedAt == null) {
    await db
      .prepare('UPDATE timers SET startedAt = ? WHERE owner = ? AND id = ?')
      .run(now, owner, timer.id)
  }
}

async function preferences(db, { user, body }) {
  const name = body.name === undefined ? user.name : text(body.name, 'tu nombre', 80)
  const theme = body.theme === undefined ? user.theme : choice(body.theme, ['light', 'dark'], 'el tema')
  const zone = body.timezone === undefined ? user.timezone : timezone(body.timezone)
  await db
    .prepare('UPDATE users SET name = ?, theme = ?, timezone = ? WHERE id = ?')
    .run(name, theme, zone, user.id)
}

export function dataRoutes(router, db) {
  const expired = 'Tu sesión terminó. Inicia sesión de nuevo para continuar.'
  router.use((req, res, next) => {
    requireValue(req.isAuthenticated(), expired, 401)
    next()
  })
  router.get('/state', async (req, res) => res.json(await snapshot(db, req.user.id)))
  const update = (operation) => async (req, res) => {
    const owner = req.user.id
    const state = await transaction(
      db,
      async (tx) => {
        // Preferences or credentials may have changed while waiting for another update.
        const user = await findUser(tx, owner)
        requireValue(user && user.epoch === req.user.epoch, expired, 401)
        await operation(tx, {
          owner,
          user,
          date: today(user.timezone),
          body: req.body,
          id: req.params.id,
        })
        return snapshot(tx, owner)
      },
      owner
    )
    res.json(state)
  }
  router.patch('/preferences', update(preferences))
  router.post('/habits', update(saveHabit))
  router.put('/habits/:id', update(saveHabit))
  router.post('/entries', update(saveEntry))
  router.put('/entries/:id', update(saveEntry))
  router.delete('/entries/:id', update(removeEntry))
  router.put('/timer', update(changeTimer))
}
