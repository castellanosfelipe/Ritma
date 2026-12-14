import type { Habit, Entry, Plan } from './types.ts'

export interface Goal {
  habitId: string
  start: string
  end: string
  frequency: Plan['frequency']
  target: number
  value: number
  excess: number
  percent: number
  status: 'pending' | 'completed' | 'expired'
}

export interface Totals {
  goals: Goal[]
  completed: number
  scheduled: number
  pending: number
  expired: number
  /** Promedio del progreso de cada meta, de 0 a 100. */
  percent: number | null
  /** Proporción de objetivos alcanzados, de 0 a 100. */
  completionRate: number | null
  /** Solo duración, en minutos. */
  time: number
}

export interface HabitSummary extends Totals {
  habitId: string
  /** Suma de registros del hábito dentro del intervalo (incluso en descanso). */
  total: number
  /** Suma de excedentes de los objetivos del hábito. */
  excess: number
  /** Media del valor de los objetivos, sin excluir excedentes. */
  average: number | null
}

export interface DaySummary extends Totals {
  date: string
  /** Suma de registros por hábito, sin mezclar unidades. */
  values: Record<string, number>
}

export interface Summary extends Totals {
  start: string
  end: string
  byHabit: Record<string, HabitSummary>
  daily: DaySummary[]
}

export interface Streak {
  current: number
  best: number
}

// Las fechas de los registros ya son fechas civiles del usuario. Únicamente
// localDate convierte un instante a fecha. El resto usa días de calendario,
// incluso cuando un cambio horario da lugar a jornadas de 23 o 25 horas.
const DAY_MS = 86_400_000
const dayNumber = (date: string) => Date.parse(date + 'T00:00:00Z') / DAY_MS
const isoDate = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10)

export function localDate(date = new Date(), timezone?: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return [fields.year.padStart(4, '0'), fields.month, fields.day].join('-')
}

export function addDays(day: string, n: number): string {
  return isoDate(dayNumber(day) + n)
}

export function daysBetween(start: string, end: string): number {
  return dayNumber(end) - dayNumber(start)
}

export function dateRange(start: string, end: string): string[] {
  const first = dayNumber(start)
  const count = dayNumber(end) - first + 1
  return Array.from({ length: count }, (_, i) => isoDate(first + i))
}

/** Lunes = 1, domingo = 7. El día cero de Unix fue jueves. */
export function weekday(day: string): number {
  return ((((dayNumber(day) + 3) % 7) + 7) % 7) + 1
}

export function monday(day: string): string {
  return addDays(day, 1 - weekday(day))
}

export function planAt(habit: Habit, day: string): Plan | null {
  if (day < habit.startDate) return null
  let plan: Plan | null = null
  for (const version of habit.plans) {
    if (version.from <= day && (!plan || version.from >= plan.from)) plan = version
  }
  return plan
}

type Log = Map<string, number>

function indexEntries(entries: Entry[], today: string): Map<string, Log> {
  const index = new Map<string, Log>()
  for (const entry of entries) {
    if (entry.date > today) continue
    let log = index.get(entry.habitId)
    if (!log) {
      log = new Map()
      index.set(entry.habitId, log)
    }
    log.set(entry.date, (log.get(entry.date) ?? 0) + entry.value)
  }
  return index
}

// Evita que errores de coma flotante como 0,1 + 0,2 se vean como excedentes.
const clean = (value: number) => Number(value.toPrecision(14))

function goalFor(
  habit: Habit,
  plan: Plan,
  start: string,
  end: string,
  value: number,
  today: string,
  deadline = end
): Goal {
  value = clean(value)
  const target = plan.goal
  return {
    habitId: habit.id,
    start,
    end,
    frequency: plan.frequency,
    target,
    value,
    excess: Math.max(0, clean(value - target)),
    percent: Math.min(100, clean((100 * value) / target)),
    status: value >= target ? 'completed' : deadline < today ? 'expired' : 'pending',
  }
}

// Hay una sola meta semanal. Conserva la meta del primer día semanal
// activo, incluso al editar el plan o reanudar dentro de la misma semana.
// Solo los días regidos por ese tipo de plan aportan valor a esta meta.
function weeklyGoal(habit: Habit, log: Log, day: string, today: string): Goal | null {
  const first = monday(day)
  const sunday = addDays(first, 6)
  let start = '',
    end = '',
    value = 0
  let initial: Plan | null = null
  for (const date of dateRange(first, sunday)) {
    const plan = planAt(habit, date)
    if (plan?.status !== 'active' || plan.frequency !== 'weekly') continue
    initial ??= plan
    start ||= date
    end = date
    value += log.get(date) ?? 0
  }
  return initial ? goalFor(habit, initial, start, end, value, today, sunday) : null
}

/** Objetivo programado para el día seleccionado. En días libres devuelve null. */
export function getPeriod(
  habit: Habit,
  entries: Entry[],
  day: string,
  today = localDate()
): Goal | null {
  const plan = planAt(habit, day)
  if (plan?.status !== 'active') return null
  const log =
    indexEntries(
      entries.filter((entry) => entry.habitId === habit.id),
      today
    ).get(habit.id) ?? new Map()
  if (plan.frequency === 'weekly') return weeklyGoal(habit, log, day, today)
  if (!plan.days.includes(weekday(day))) return null
  return goalFor(habit, plan, day, day, log.get(day) ?? 0, today)
}

// Una semana se atribuye a su último día programado (hoy si sigue abierta).
// Así, dividir el intervalo en días no multiplica el peso de esa meta por 7.
const attributedDate = (goal: Goal, today: string) => (goal.end > today ? today : goal.end)

function* goalsInRange(
  habit: Habit,
  log: Log,
  start: string,
  end: string,
  today: string
): Generator<Goal> {
  const first = dayNumber(start < habit.startDate ? habit.startDate : start)
  const last = dayNumber(end)
  let weekly: Goal | null = null
  for (let i = first; i <= last; i++) {
    const day = isoDate(i)
    const plan = planAt(habit, day)
    if (plan?.status !== 'active') continue
    if (plan.frequency === 'weekly') {
      if (!weekly || day > weekly.end) weekly = weeklyGoal(habit, log, day, today)
      if (weekly && attributedDate(weekly, today) === day) yield weekly
    } else if (plan.days.includes(weekday(day))) {
      yield goalFor(habit, plan, day, day, log.get(day) ?? 0, today)
    }
  }
}

function totals(goals: Goal[], time: number): Totals {
  let completed = 0,
    expired = 0,
    pending = 0,
    sum = 0
  for (const goal of goals) {
    if (goal.status === 'completed') completed++
    else if (goal.status === 'expired') expired++
    else pending++
    sum += goal.percent
  }
  const scheduled = goals.length
  return {
    goals,
    time: clean(time),
    completed,
    scheduled,
    expired,
    pending,
    percent: scheduled ? clean(sum / scheduled) : null,
    completionRate: scheduled ? (100 * completed) / scheduled : null,
  }
}

/** Intervalo inclusivo. Los acumulados solo contemplan registros del intervalo.
 * Una meta semanal, si cuenta en él, usa toda su semana desde el lunes. */
export function summarize(
  habits: Habit[],
  entries: Entry[],
  start: string,
  end: string,
  today = localDate()
): Summary {
  if (end > today) end = today
  const index = indexEntries(entries, today)
  const byHabit: Summary['byHabit'] = Object.create(null)
  const byDay = new Map(
    dateRange(start, end).map((date) => [
      date,
      {
        date,
        values: Object.create(null) as Record<string, number>,
        goals: [] as Goal[],
        time: 0,
      },
    ])
  )
  let time = 0
  for (const habit of habits) {
    const log = index.get(habit.id) ?? new Map()
    const goals = Array.from(goalsInRange(habit, log, start, end, today))
    let total = 0,
      excess = 0,
      scheduledValue = 0
    for (const [date, value] of log) {
      const row = byDay.get(date)
      if (!row) continue
      row.values[habit.id] = clean(value)
      total += value
      if (habit.type === 'time') row.time += value
    }
    for (const goal of goals) {
      byDay.get(attributedDate(goal, today))!.goals.push(goal)
      scheduledValue += goal.value
      excess += goal.excess
    }
    const elapsed = habit.type === 'time' ? total : 0
    time += elapsed
    byHabit[habit.id] = {
      ...totals(goals, elapsed),
      habitId: habit.id,
      total: clean(total),
      excess: clean(excess),
      average: goals.length ? clean(scheduledValue / goals.length) : null,
    }
  }
  const daily = Array.from(byDay.values(), ({ date, values, goals, time }) => ({
    date,
    values,
    ...totals(goals, time),
  }))
  return {
    start,
    end,
    byHabit,
    daily,
    ...totals(
      daily.flatMap((row) => row.goals),
      time
    ),
  }
}

/** La racha recorre objetivos programados, omitiendo descansos y plazos abiertos. */
export function streak(habit: Habit, entries: Entry[], today = localDate()): Streak {
  const log = indexEntries(
    entries.filter((entry) => entry.habitId === habit.id),
    today
  ).get(habit.id)
  let current = 0,
    best = 0
  if (!log) return { current, best }
  let start = today
  for (const date of log.keys()) if (date < start) start = date
  for (const goal of goalsInRange(habit, log, start, today, today)) {
    if (goal.status === 'expired') current = 0
    if (goal.status === 'completed') best = Math.max(best, ++current)
  }
  return { current, best }
}
