import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Habit, Entry, Plan } from '../src/types.ts'
import {
  localDate,
  addDays,
  monday,
  weekday,
  daysBetween,
  dateRange,
  planAt,
  getPeriod,
  summarize,
  streak,
} from '../src/stats.ts'

const startDate = '2025-12-29' // lunes
const day = (offset: number) => addDays(startDate, offset)
const daily: Plan = {
  from: startDate,
  goal: 10,
  days: [1, 2, 3, 4, 5, 6, 7],
  frequency: 'daily',
  status: 'active',
}
const weekly: Plan = { ...daily, frequency: 'weekly', days: [] }
const habit = (plans = [daily], id = 'lectura'): Habit => ({
  id,
  startDate,
  plans,
  name: 'Lectura',
  icon: 'book',
  color: 'violet',
  description: '',
  category: 'Aprendizaje',
  type: 'time',
  unit: 'min',
})
function entry(offset: number, value: number, habitId = 'lectura'): Entry {
  return { habitId, id: crypto.randomUUID(), date: day(offset), value, note: '', createdAt: '' }
}

test('la fecha local distingue zonas al cambiar el día y el año', () => {
  const instant = new Date('2026-01-01T04:59:59Z')
  assert.equal(localDate(instant, 'America/Bogota'), '2025-12-31')
  assert.equal(localDate(instant, 'Europe/Madrid'), '2026-01-01')
  assert.equal(localDate(new Date('2026-01-01T05:00:00Z'), 'America/Bogota'), '2026-01-01')
})

test('las fechas civiles respetan cambios horarios, año bisiesto y cruce de año', () => {
  assert.deepEqual(dateRange('2024-02-28', '2024-03-01'), ['2024-02-28', '2024-02-29', '2024-03-01'])
  assert.equal(daysBetween('2026-03-07', '2026-03-09'), 2)
  assert.equal(daysBetween('2026-11-02', '2026-10-31'), -2)
  assert.deepEqual(dateRange(day(1), day(0)), [])
  assert.equal(addDays('2026-01-01', -1), '2025-12-31')
  assert.equal(monday('2026-01-04'), '2025-12-29')
  assert.equal(monday('2026-01-05'), '2026-01-05')
  assert.equal(weekday('1969-12-28'), 7)
})

test('sin objetivos los porcentajes no equivalen a cero', () => {
  const empty = summarize([], [], day(0), day(1), day(1))
  assert.equal(empty.percent, null)
  assert.equal(empty.completionRate, null)
  const future = { ...habit(), startDate: day(4) }
  assert.equal(planAt(future, day(0)), null)
  const summary = summarize([future], [], day(0), day(4), day(1))
  assert.equal(summary.scheduled, 0)
  assert.equal(summary.byHabit.lectura.average, null)
  assert.equal(summary.daily.length, 2)
  assert.deepEqual(streak(future, [], day(1)), { current: 0, best: 0 })
})

test('varios registros, correcciones y eliminación recalculan metas, excedentes y racha', () => {
  const a = habit()
  const entries = [entry(0, 6), entry(0, 7), entry(1, 5)]
  const recalc = () => summarize([a], entries, day(0), day(1), day(1))
  let summary = recalc()
  assert.equal(summary.time, 18)
  assert.equal(summary.completed, 1)
  assert.equal(summary.pending, 1)
  assert.equal(summary.expired, 0)
  assert.equal(summary.percent, 75)
  assert.equal(summary.completionRate, 50)
  assert.equal(summary.byHabit.lectura.excess, 3)
  assert.equal(summary.byHabit.lectura.average, 9)
  entries[2].value = 10
  assert.deepEqual(streak(a, entries, day(1)), { current: 2, best: 2 })
  assert.equal(recalc().percent, 100)
  entries.shift()
  summary = recalc()
  assert.equal(summary.byHabit.lectura.excess, 0)
  assert.equal(summary.expired, 1)
  assert.equal(summary.percent, 85)
  assert.deepEqual(streak(a, entries, day(1)), { current: 1, best: 1 })
})

test('el excedente de una unidad nunca compensa otra y cada hábito conserva su unidad', () => {
  const agua: Habit = { ...habit([daily], 'agua'), type: 'count', unit: 'vasos' }
  const paginas: Habit = { ...habit([daily], 'libro'), type: 'count', unit: 'páginas' }
  const entries = [
    entry(0, 20),
    entry(0, 5, 'agua'),
    entry(0, 2, 'libro'),
    entry(0, 99, 'ajeno'),
    entry(1, 78),
  ]
  const summary = summarize([habit(), agua, paginas], entries, day(0), day(0), day(0))
  assert.equal(summary.time, 20)
  assert.equal(summary.daily[0].time, 20)
  assert.equal(summary.daily[0].values.agua, 5)
  assert.equal(summary.byHabit.agua.time, 0)
  assert.equal(summary.byHabit.libro.total, 2)
  assert.equal(summary.byHabit.lectura.excess, 10)
  assert.equal(summary.scheduled, 3)
  assert.equal(summary.completed, 1)
  assert.ok(Math.abs((summary.percent ?? 0) - 170 / 3) < 1e-10)
})

test('los descansos no rompen la racha, ni los objetivos todavía abiertos', () => {
  const a = habit([{ ...daily, days: [1, 3, 5] }])
  const entries = [entry(0, 10), entry(2, 12), entry(4, 10), entry(5, 12)]
  assert.deepEqual(streak(a, entries, day(7)), { current: 3, best: 3 })
  assert.deepEqual(streak(a, entries, day(8)), { current: 0, best: 3 })
  assert.equal(getPeriod(a, entries, day(5), day(7)), null)
  assert.equal(getPeriod(a, entries, day(7), day(7))?.status, 'pending')
  assert.equal(getPeriod(a, entries, day(7), day(8))?.status, 'expired')
  const summary = summarize([a], entries, day(0), day(7), day(7))
  assert.equal(summary.scheduled, 4)
  assert.equal(summary.pending, 1)
  assert.equal(summary.time, 44)
  assert.equal(summary.byHabit.lectura.average, 8)
})

test('las metas y los días históricos sobreviven a edición, pausa, reanudación y archivo', () => {
  const a = habit([
    daily,
    { ...daily, from: day(1), status: 'paused' },
    { ...daily, from: day(4), status: 'archived' },
    { ...daily, from: day(2), days: [3], goal: 20 },
  ])
  const entries = [entry(0, 10), entry(2, 20)]
  assert.equal(planAt(a, day(1))?.status, 'paused')
  assert.equal(planAt(a, day(6))?.status, 'archived')
  const summary = summarize([a], entries, day(0), day(10), day(10))
  assert.deepEqual(
    summary.goals.map((g) => g.target),
    [10, 20]
  )
  assert.equal(summary.completed, 2)
  assert.deepEqual(streak(a, entries, day(10)), { current: 2, best: 2 })
})

test('la meta semanal cuenta una sola vez al domingo o al día actual', () => {
  const a = habit([weekly])
  const entries = [entry(0, 8), entry(6, 5), entry(7, 3), entry(8, 2)]
  const summary = summarize([a], entries, day(0), day(8), day(8))
  assert.equal(summary.scheduled, 2)
  assert.equal(summary.completed, 1)
  assert.equal(summary.pending, 1)
  assert.equal(summary.percent, 75)
  assert.equal(summary.byHabit.lectura.average, 9)
  assert.deepEqual(
    summary.daily.map((d) => d.scheduled),
    [0, 0, 0, 0, 0, 0, 1, 0, 1]
  )
  assert.equal(getPeriod(a, entries, day(8), day(8))?.value, 5)
  assert.equal(getPeriod(a, entries, day(8), day(8))?.end, day(13))
  assert.deepEqual(streak(a, entries, day(13)), { current: 1, best: 1 })
  assert.deepEqual(streak(a, entries, day(14)), { current: 0, best: 1 })
  assert.deepEqual(streak(a, [...entries, entry(13, 5)], day(14)), { current: 2, best: 2 })
})

test('los filtros contiguos no duplican metas ni suman registros fuera del intervalo', () => {
  const a = habit([weekly])
  const entries = [entry(0, 8), entry(6, 5), entry(7, 3), entry(8, 2)]
  const previous = summarize([a], entries, day(0), day(3), day(8))
  const present = summarize([a], entries, day(4), day(7), day(8))
  assert.equal(previous.scheduled, 0)
  assert.equal(previous.time, 8)
  assert.equal(present.scheduled, 1)
  assert.equal(present.time, 8)
  assert.equal(present.completed, 1)
  assert.equal(present.goals[0].value, 13)
  assert.equal(present.byHabit.lectura.excess, 3)
})

test('al iniciar una semana en curso o editarla se conserva la primera meta activa', () => {
  const a = habit([
    { ...weekly, from: day(2) },
    { ...weekly, from: day(3), goal: 20 },
    { ...weekly, from: day(4), status: 'paused' },
    { ...weekly, from: day(5), goal: 25 },
  ])
  const entries = [entry(2, 4), entry(3, 5), entry(4, 9), entry(5, 1)]
  const summary = summarize([a], entries, day(0), day(7), day(7))
  assert.deepEqual(
    summary.goals.map((g) => g.target),
    [10, 25]
  )
  assert.equal(summary.goals[0].value, 10)
  assert.equal(summary.goals[0].start, day(2))
  assert.equal(getPeriod(a, entries, day(4), day(7)), null)
  assert.equal(getPeriod(a, entries, day(5), day(7))?.target, 10)
})

test('al cambiar de frecuencia los mismos registros no cuentan para dos metas', () => {
  const a = habit([weekly, { ...daily, from: day(3) }])
  const entries = [entry(2, 8), entry(3, 10)]
  const summary = summarize([a], entries, day(0), day(3), day(3))
  assert.deepEqual(
    summary.goals.map((g) => g.value),
    [8, 10]
  )
  assert.equal(summary.expired, 0)
  assert.equal(summary.pending, 1)
  assert.equal(summary.completed, 1)
  assert.equal(summary.percent, 90)
})

test('los decimales no crean excedentes ni incumplimientos por redondeo', () => {
  const a = habit([{ ...daily, goal: 0.3 }])
  for (const entries of [
    [entry(0, 0.1), entry(0, 0.2)],
    Array.from({ length: 3 }, () => entry(0, 0.1)),
  ]) {
    const g = getPeriod(a, entries, day(0), day(0))
    assert.equal(g?.status, 'completed')
    assert.equal(g?.excess, 0)
    assert.equal(g?.percent, 100)
  }
})
