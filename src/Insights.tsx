import { useId, useMemo, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  ChartColumn,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock3,
  Flame,
  Info,
  LayoutGrid,
  Pencil,
  Plus,
  Target,
  Trash2,
  Trophy,
} from 'lucide-react'
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Entry, Habit, Snapshot } from './types'
import {
  addDays,
  daysBetween,
  getPeriod,
  monday,
  planAt,
  streak,
  summarize,
  type Summary,
} from './stats'
import { dateLabel, formatTime, formatValue, HabitIcon } from './ui'
import './insights.css'

interface InsightsProps {
  data: Snapshot
  today: string
  habit?: Habit
  onDetail: (h: Habit) => void
  onEdit: (h: Habit) => void
  onRegister: (h: Habit) => void
  onBack: () => void
  onEditEntry: (e: Entry) => void
  onDeleteEntry: (e: Entry) => void
  onCreate?: () => void
}

const presets = {
  week: 'Últimos 7 días',
  month: 'Últimos 30 días',
  current: 'Mes actual',
  custom: 'Rango personalizado',
}
type Preset = keyof typeof presets
type Period = { start: string; end: string }

const number = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 })
const pct = (value: number | null) => {
  if (value === null) return 'Sin datos'
  if (value >= 99.95 && value < 100) return '>99,9 %'
  if (value > 0 && value < 0.05) return '<0,1 %'
  return number.format(value) + ' %'
}
const shortDate = (day: string, year = false) =>
  dateLabel(day, { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) })
const interval = ({ start, end }: Period) =>
  start === end
    ? shortDate(end, true)
    : shortDate(start, start.slice(0, 4) !== end.slice(0, 4)) + ' – ' + shortDate(end, true)
const firstOfMonth = (day: string) => day.slice(0, 8) + '01'

function PeriodPicker({
  today,
  preset,
  period,
  onPreset,
  onCustom,
}: {
  today: string
  preset: Preset
  period: Period
  onPreset: (p: Preset) => void
  onCustom: (p: Period) => void
}) {
  const [draft, setDraft] = useState(period)
  const valid = draft.start >= '1900-01-01' && draft.start <= draft.end && draft.end <= today
  return (
    <div className="ins-filter">
      <div className="ins-dates" aria-live="polite">
        <CalendarDays size={18} />
        {interval(period)}
      </div>
      <div className="ins-select">
        <select
          value={preset}
          aria-label="Intervalo de las estadísticas"
          onChange={(e) => {
            if (e.target.value === 'custom') {
              setDraft(period)
              onCustom(period)
            }
            onPreset(e.target.value as Preset)
          }}
        >
          {Object.entries(presets).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <ChevronDown size={16} />
      </div>
      {preset === 'custom' && (
        <form
          className="ins-custom"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) onCustom(draft)
          }}
        >
          <label>
            Desde
            <input
              required
              type="date"
              min="1900-01-01"
              max={today}
              value={draft.start}
              onChange={(e) => setDraft({ ...draft, start: e.target.value })}
            />
          </label>
          <label>
            Hasta
            <input
              required
              type="date"
              min="1900-01-01"
              max={today}
              value={draft.end}
              onChange={(e) => setDraft({ ...draft, end: e.target.value })}
            />
          </label>
          <button disabled={!valid} className="btn btn-primary">
            Aplicar
          </button>
          {!valid && <span role="alert">Elige fechas en orden, hasta hoy.</span>}
        </form>
      )}
    </div>
  )
}

function Metric({
  icon,
  title,
  value,
  children,
  green,
}: {
  icon: ReactNode
  title: string
  value: ReactNode
  children: ReactNode
  green?: boolean
}) {
  return (
    <div className={'card ins-metric' + (green ? ' ins-success' : '')}>
      <div className="ins-label">
        <span>{icon}</span>
        {title}
      </div>
      <strong>{value}</strong>
      <div className="ins-caption">{children}</div>
    </div>
  )
}

function Metrics({
  data,
  today,
  habit,
  current,
  previous,
}: Pick<InsightsProps, 'data' | 'today' | 'habit'> & { current: Summary; previous: Summary }) {
  const values = habit && current.byHabit[habit.id]
  const active = data.habits.filter((h) => planAt(h, today)?.status === 'active').length
  const diff =
    current.percent !== null && previous.percent !== null ? current.percent - previous.percent : null
  const cadence = values?.goals.every((g) => g.frequency === 'weekly')
    ? 'semanal'
    : values?.goals.every((g) => g.frequency === 'daily')
      ? 'diario'
      : 'por meta'
  return (
    <div className="ins-metrics">
      <Metric title="Cumplimiento" icon={<Target />} value={pct(current.percent)}>
        {diff === null ? (
          'Sin datos para comparar'
        ) : (
          <span title={'Período anterior · ' + interval(previous) + ' · ' + pct(previous.percent)}>
            <b className={diff > 0 ? 'ins-positive' : ''}>
              {Math.abs(diff) < 0.05
                ? 'Sin cambios'
                : (diff > 0 ? '+' : '') + number.format(diff) + ' pts.'}
            </b>{' '}
            vs. período anterior
          </span>
        )}
      </Metric>
      <Metric
        green
        title="Objetivos logrados"
        icon={<CircleCheck />}
        value={
          current.scheduled ? (
            <>
              {current.completed} <span>de {current.scheduled}</span>
            </>
          ) : (
            'Sin datos'
          )
        }
      >
        {current.scheduled ? (
          <>
            {current.pending} pendiente{current.pending !== 1 && 's'} · {current.expired} vencido
            {current.expired !== 1 && 's'}
          </>
        ) : (
          'Sin objetivos programados'
        )}
      </Metric>
      <Metric
        title={habit?.type === 'count' ? 'Total registrado' : 'Tiempo registrado'}
        icon={<Clock3 />}
        value={habit && values ? formatValue(values.total, habit) : formatTime(current.time)}
      >
        {habit && values
          ? values.excess > 0
            ? formatValue(values.excess, habit) + ' sobre la meta'
            : 'Todos los registros del período'
          : 'Solo hábitos por tiempo'}
      </Metric>
      {habit && values ? (
        <Metric
          title={values.scheduled ? 'Promedio ' + cadence : 'Promedio'}
          icon={<ChartNoAxesCombined />}
          value={values.average === null ? 'Sin datos' : formatValue(values.average, habit)}
        >
          Total en objetivos ÷ metas programadas
        </Metric>
      ) : (
        <Metric title="Hábitos activos" icon={<LayoutGrid />} value={active}>
          Al {shortDate(today, true)}
        </Metric>
      )}
    </div>
  )
}

function CurrentGoal({ habit, data, today }: { habit: Habit; data: Snapshot; today: string }) {
  const goal = getPeriod(habit, data.entries, today, today)
  const plan = planAt(habit, today)
  const { current, best } = streak(habit, data.entries, today)
  const unit = habit.plans.every((p) => p.frequency === 'weekly')
    ? 'semana'
    : habit.plans.every((p) => p.frequency === 'daily')
      ? 'día'
      : 'objetivo'
  const status =
    habit.startDate > today
      ? 'Comienza el ' + shortDate(habit.startDate, true)
      : plan?.status === 'paused'
        ? 'Hábito pausado'
        : plan?.status === 'archived'
          ? 'Hábito archivado'
          : 'Día de descanso'
  return (
    <section className="card ins-now" aria-label="Progreso actual y rachas desde el inicio">
      <div className="ins-progress">
        {goal ? (
          <>
            <div className="ins-split">
              <b>
                {goal.frequency === 'daily' ? 'Hoy' : 'Esta semana'} · {interval(goal)}
              </b>
              <span className={goal.status === 'completed' ? 'ins-positive' : ''}>
                {goal.status === 'completed'
                  ? 'Completado'
                  : goal.value > 0
                    ? 'En progreso'
                    : 'Pendiente'}
              </span>
            </div>
            <div className="ins-split">
              <strong>
                {formatValue(goal.value, habit)} de {formatValue(goal.target, habit)}
              </strong>
              <b>{pct(goal.percent)}</b>
            </div>
            <div className="ins-track">
              <div
                style={{
                  width: goal.percent + '%',
                  background: goal.status === 'completed' ? 'var(--green)' : 'var(--primary)',
                }}
              />
            </div>
            {goal.excess > 0 && <small>Extra · {formatValue(goal.excess, habit)}</small>}
          </>
        ) : (
          <>
            <strong>{status}</strong>
            <div>Tus registros y logros se conservan.</div>
          </>
        )}
      </div>
      <div className="ins-streak">
        <Flame />
        <div>
          Racha actual
          <strong>
            {current} {unit}
            {current !== 1 && 's'}
          </strong>
        </div>
      </div>
      <div className="ins-streak">
        <Trophy />
        <div>
          Mejor racha
          <strong>
            {best} {unit}
            {best !== 1 && 's'}
          </strong>
        </div>
      </div>
    </section>
  )
}

// Agrupa intervalos largos por bloques iguales. Cada objetivo mantiene el mismo peso.
function chartRows(current: Summary, previous: Summary, habit?: Habit) {
  const step = Math.ceil(current.daily.length / 45)
  const series = (summary: Summary, offset: number) => {
    const days = summary.daily.slice(offset, offset + step)
    const goals = days.flatMap((d) => d.goals)
    return {
      date: days[0].date,
      label: interval({ start: days[0].date, end: days[days.length - 1].date }),
      percent: goals.length ? goals.reduce((n, g) => n + g.percent, 0) / goals.length : null,
      scheduled: goals.length,
      completed: goals.filter((g) => g.status === 'completed').length,
      oneGoal: habit && goals.length === 1 ? goals[0] : null,
      value: days.reduce((n, d) => n + (habit ? d.values[habit.id] || 0 : d.completed), 0),
    }
  }
  const rows = []
  for (let i = 0; i < current.daily.length; i += step) {
    const now = series(current, i)
    const prev = series(previous, i)
    rows.push({ ...now, before: prev.percent, beforeLabel: prev.label })
  }
  return { rows, step }
}

function Evolution({
  current,
  previous,
  habit,
}: {
  current: Summary
  previous: Summary
  habit?: Habit
}) {
  const [bars, setBars] = useState(false)
  const gradientId = useId().replace(/:/g, '')
  const { rows, step } = useMemo(() => chartRows(current, previous, habit), [current, previous, habit])
  const hasData = bars && habit ? !!current.byHabit[habit.id].total : !!current.scheduled
  const compare = !bars && previous.percent !== null && current.percent !== null
  const valueLabel = (value: number) =>
    habit ? formatValue(value, habit) : value + (value === 1 ? ' objetivo' : ' objetivos')
  const unit = !habit ? 'Objetivos logrados' : habit.type === 'time' ? 'Minutos' : habit.unit
  const goalLabels = { pending: 'Pendiente', expired: 'Vencido', completed: 'Completado' }
  return (
    <section className="card ins-panel ins-chart">
      <div className="ins-split">
        <h2>{bars ? 'Actividad' : 'Evolución del cumplimiento'}</h2>
        <div role="group" aria-label="Tipo de gráfico" className="ins-tabs">
          <button
            aria-pressed={!bars}
            aria-label="Evolución del cumplimiento"
            title="Evolución del cumplimiento"
            onClick={() => setBars(false)}
          >
            <ChartNoAxesCombined size={18} />
          </button>
          <button
            aria-pressed={bars}
            aria-label="Actividad por día"
            title="Actividad por día"
            onClick={() => setBars(true)}
          >
            <ChartColumn size={18} />
          </button>
        </div>
      </div>
      <p className="ins-caption">
        {bars ? unit : 'Avance medio de los objetivos'}{' '}
        {step === 1 ? 'por día' : 'por bloques de ' + step + ' días'}
      </p>
      {hasData ? (
        <>
          <div className="ins-plot">
            <ResponsiveContainer width="100%" height="100%" minWidth={1}>
              <ComposedChart
                data={rows}
                margin={{ left: 0, right: 12, top: 12, bottom: 0 }}
                accessibilityLayer
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.19} />
                    <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 4" />
                <XAxis
                  dataKey="date"
                  axisLine={false}
                  tickLine={false}
                  tickMargin={9}
                  minTickGap={15}
                  tick={{ fill: 'var(--muted)', fontSize: 12 }}
                  tickFormatter={(date: string) => shortDate(date)}
                />
                <YAxis
                  domain={bars ? [0, 'auto'] : [0, 100]}
                  ticks={bars ? undefined : [0, 25, 50, 75, 100]}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--muted)', fontSize: 12 }}
                  width={45}
                  allowDecimals={!!habit}
                  tickFormatter={(v: number) =>
                    bars ? Intl.NumberFormat('es', { notation: 'compact' }).format(v) : v + '%'
                  }
                />
                <Tooltip
                  filterNull={false}
                  cursor={
                    bars ? { fill: 'var(--soft)' } : { stroke: 'var(--primary)', strokeDasharray: '3 3' }
                  }
                  content={({ payload }) => {
                    const point = payload?.[0]?.payload as (typeof rows)[number] | undefined
                    return point ? (
                      <div className="ins-tooltip" role="status">
                        {point.label}
                        <b>{bars ? valueLabel(point.value) : pct(point.percent)}</b>
                        {!bars && point.scheduled > 0 && (
                          <div>
                            {habit && point.oneGoal ? (
                              <>
                                {goalLabels[point.oneGoal.status]} ·{' '}
                                {formatValue(point.oneGoal.value, habit)} de{' '}
                                {formatValue(point.oneGoal.target, habit)}
                              </>
                            ) : (
                              <>
                                {point.completed} de {point.scheduled} objetivos logrados
                              </>
                            )}
                          </div>
                        )}
                        {compare && (
                          <div className="ins-previous">
                            {point.beforeLabel}
                            <b>{pct(point.before)}</b>
                          </div>
                        )}
                      </div>
                    ) : null
                  }}
                />
                {bars ? (
                  <Bar
                    dataKey="value"
                    name={unit}
                    fill="var(--primary)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={34}
                    isAnimationActive={false}
                  />
                ) : (
                  <Area
                    type="monotone"
                    name="Cumplimiento"
                    dataKey="percent"
                    stroke="var(--primary)"
                    strokeWidth={3}
                    fill={'url(#' + gradientId + ')'}
                    dot={{ r: rows.length <= 10 ? 4 : 2, fill: 'var(--card)', strokeWidth: 2.5 }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={false}
                  />
                )}
                {compare && (
                  <Line
                    type="monotone"
                    name="Anterior"
                    dataKey="before"
                    stroke="var(--muted)"
                    strokeWidth={1.7}
                    strokeDasharray="4 5"
                    dot={{ r: 2, fill: 'var(--muted)' }}
                    strokeOpacity={0.65}
                    isAnimationActive={false}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {!bars && (
            <div className="ins-key">
              <span>
                {interval(current)} · <b>{pct(current.percent)}</b>
              </span>
              {compare && (
                <span>
                  {interval(previous)} · <b>{pct(previous.percent)}</b>
                </span>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="ins-empty">Sin datos para este intervalo.</div>
      )}
    </section>
  )
}

function Distribution({
  habits,
  summary,
  onDetail,
}: {
  habits: Habit[]
  summary: Summary
  onDetail: (h: Habit) => void
}) {
  let position = 0
  const times = habits
    .filter((h) => h.type === 'time' && summary.byHabit[h.id].time > 0)
    .sort((a, b) => summary.byHabit[b.id].time - summary.byHabit[a.id].time)
    .map((h) => {
      const value = summary.byHabit[h.id].time
      const start = position
      const percent = (100 * value) / summary.time
      position += percent
      return { habit: h, percent, value, slice: h.color + ' ' + start + '% ' + position + '%' }
    })
  return (
    <section className="card ins-panel ins-distribution">
      <h2>Distribución del tiempo</h2>
      {times.length ? (
        <>
          <div
            className="ins-donut"
            aria-hidden="true"
            style={{ background: 'conic-gradient(' + times.map((t) => t.slice).join(',') + ')' }}
          >
            <div>
              <b>{formatTime(summary.time)}</b>en total
            </div>
          </div>
          <div className="ins-legend">
            {times.map(({ habit, percent, value }) => (
              <button key={habit.id} onClick={() => onDetail(habit)}>
                <i style={{ background: habit.color }} />
                <span>{habit.name}</span>
                <strong>{formatTime(value)}</strong>
                <b>{pct(percent)}</b>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="ins-empty">
          <Clock3 />
          Sin datos. Registra tiempo para ver cómo lo distribuyes.
        </div>
      )}
    </section>
  )
}

function Ranking({
  habits,
  summary,
  onDetail,
}: {
  habits: Habit[]
  summary: Summary
  onDetail: (h: Habit) => void
}) {
  const rows = habits
    .map((habit) => ({ habit, ...summary.byHabit[habit.id] }))
    .sort(
      (a, b) =>
        (b.percent ?? -1) - (a.percent ?? -1) ||
        b.completed - a.completed ||
        a.habit.name.localeCompare(b.habit.name, 'es')
    )
  return (
    <section className="card ins-panel ins-ranking">
      <h2>Constancia por hábito</h2>
      <div className="ins-rank-row ins-rank-head" aria-hidden="true">
        <span>Hábito</span>
        <span>Total registrado</span>
        <span>Objetivos logrados</span>
        <span>Cumplimiento</span>
      </div>
      {rows.map(({ habit, total, excess, scheduled, completed, percent }) => (
        <button className="ins-rank-row" key={habit.id} onClick={() => onDetail(habit)}>
          <span className="ins-habit-name">
            <HabitIcon habit={habit} size={38} />
            {habit.name}
          </span>
          <span className="ins-total">
            <span className="sr-only">Total registrado </span>
            {formatValue(total, habit)}
            {excess > 0 && <small>{formatValue(excess, habit)} extra</small>}
          </span>
          <span className="ins-obj">
            {scheduled ? completed + ' de ' + scheduled : 'Sin datos'}
            <span> objetivos</span>
          </span>
          <span className="ins-score">
            <span className="sr-only">Cumplimiento </span>
            <span className="ins-track">
              <span
                style={{
                  width: (percent ?? 0) + '%',
                  background: percent === 100 ? 'var(--green)' : 'var(--primary)',
                }}
              />
            </span>
            {pct(percent)}
          </span>
          <ChevronRight size={18} />
        </button>
      ))}
    </section>
  )
}

function ActivityCalendar({
  current,
  habit,
  day,
  setDay,
}: {
  current: Summary
  habit: Habit
  day: string
  setDay: (date: string) => void
}) {
  const [month, setMonth] = useState(firstOfMonth(current.end))
  const before = firstOfMonth(addDays(month, -1))
  const after = firstOfMonth(addDays(month, 31))
  const offset = daysBetween(monday(month), month)
  const max = current.daily.reduce((n, d) => Math.max(n, d.values[habit.id] || 0), 0)
  const dates = Array.from({ length: daysBetween(month, after) }, (_, i) => addDays(month, i))
  const monthLabel = dateLabel(month, { month: 'long', year: 'numeric' })
  return (
    <section className="card ins-panel ins-calendar">
      <h2>Calendario de actividad</h2>
      <div className="ins-split ins-month">
        <button
          className="icon-btn"
          aria-label="Mes anterior"
          disabled={before < firstOfMonth(current.start)}
          onClick={() => setMonth(before)}
        >
          <ChevronLeft size={17} />
        </button>
        <b aria-live="polite">{monthLabel}</b>
        <button
          className="icon-btn"
          aria-label="Mes siguiente"
          disabled={after > current.end}
          onClick={() => setMonth(after)}
        >
          <ChevronRight size={17} />
        </button>
      </div>
      <div className="ins-calendar-grid">
        {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((label) => (
          <b key={label} aria-hidden="true">
            {label}
          </b>
        ))}
        {dates.map((date, i) => {
          const d = current.daily[daysBetween(current.start, date)]
          const value = d?.values[habit.id] || 0
          const level = !d ? -1 : value === 0 ? 0 : Math.ceil((value * 4) / max)
          const label =
            shortDate(date) +
            ' · ' +
            (!d ? 'Fuera del intervalo' : value ? formatValue(value, habit) : 'Sin registros')
          return (
            <button
              key={date}
              title={label}
              aria-label={value ? 'Filtrar historial del ' + label : label}
              disabled={!value}
              aria-pressed={date === day}
              data-intensity={level}
              style={{ gridColumnStart: i === 0 ? offset + 1 : undefined }}
              onClick={() => setDay(day === date ? '' : date)}
            >
              {i + 1}
            </button>
          )
        })}
      </div>
      <div className="ins-intensity">
        {max ? (
          <>
            <span>0</span>
            {[0, 1, 2, 3, 4].map((n) => (
              <i key={n} data-intensity={n} />
            ))}
            <span>{formatValue(max, habit)}</span>
          </>
        ) : (
          'Sin registros en el intervalo'
        )}
      </div>
      {max > 0 && (
        <p className="ins-caption">
          {day
            ? 'Historial del ' + shortDate(day)
            : 'Elige un día con actividad para filtrar el historial.'}
        </p>
      )}
    </section>
  )
}

function History({
  habit,
  entries,
  onEditEntry,
  onDeleteEntry,
  day,
  resetDay,
}: {
  habit: Habit
  entries: Entry[]
  day: string
  resetDay: () => void
} & Pick<InsightsProps, 'onEditEntry' | 'onDeleteEntry'>) {
  const [page, setPage] = useState(0)
  const count = 7
  const pages = Math.ceil(entries.length / count)
  const index = Math.max(0, Math.min(pages - 1, page))
  return (
    <section className="card ins-panel ins-history">
      <div className="ins-split">
        <h2>Historial de registros</h2>
        {day ? (
          <button onClick={resetDay}>Ver todo el intervalo</button>
        ) : (
          <span className="ins-caption">
            {entries.length} registro{entries.length !== 1 && 's'}
          </span>
        )}
      </div>
      {day && <p className="ins-caption">Solo el {shortDate(day, true)}</p>}
      {entries.length ? (
        entries.slice(index * count, (index + 1) * count).map((e) => {
          const date = shortDate(e.date, true)
          const value = formatValue(e.value, habit)
          return (
            <div className="ins-entry" key={e.id}>
              <time dateTime={e.date}>{date}</time>
              <strong>{value}</strong>
              <span>{e.note}</span>
              <div className="ins-actions">
                <button
                  className="icon-btn"
                  aria-label={'Editar registro de ' + value + ' del ' + date}
                  title="Editar registro"
                  onClick={() => onEditEntry(e)}
                >
                  <Pencil size={17} />
                </button>
                <button
                  className="icon-btn"
                  aria-label={'Eliminar registro de ' + value + ' del ' + date}
                  title="Eliminar registro"
                  onClick={() => onDeleteEntry(e)}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            </div>
          )
        })
      ) : (
        <div className="ins-empty">Sin registros. Amplía el intervalo o añade una actividad.</div>
      )}
      {pages > 1 && (
        <div className="ins-pages">
          <button
            className="icon-btn"
            disabled={!index}
            onClick={() => setPage(index - 1)}
            aria-label="Página anterior"
          >
            <ChevronLeft size={17} />
          </button>
          <span aria-live="polite">
            {index + 1} de {pages}
          </span>
          <button
            className="icon-btn"
            disabled={index === pages - 1}
            onClick={() => setPage(index + 1)}
            aria-label="Página siguiente"
          >
            <ChevronRight size={17} />
          </button>
        </div>
      )}
    </section>
  )
}

function Report({
  data,
  today,
  habit,
  period,
  onDetail,
  onEditEntry,
  onDeleteEntry,
}: InsightsProps & { period: Period }) {
  const [filter, setFilter] = useState('')
  const { start, end } = period
  const { current, previous, entries } = useMemo(() => {
    const habits = habit ? [habit] : data.habits
    const entries = habit ? data.entries.filter((entry) => entry.habitId === habit.id) : data.entries
    const width = daysBetween(start, end) + 1
    return {
      current: summarize(habits, entries, start, end, today),
      previous: summarize(habits, entries, addDays(start, -width), addDays(start, -1), today),
      entries: habit
        ? entries
            .filter((e) => e.date >= start && e.date <= end)
            .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        : [],
    }
  }, [data.habits, data.entries, today, habit, start, end])
  const day = entries.some((e) => e.date === filter) ? filter : ''
  return (
    <>
      <Metrics current={current} previous={previous} habit={habit} data={data} today={today} />
      <details className="ins-method">
        <summary>
          <Info size={15} />
          Cada objetivo aporta hasta un 100 % al promedio de cumplimiento.
          <ChevronDown size={15} />
        </summary>
        <p>
          Para cada objetivo dividimos lo registrado entre su meta, con un máximo del 100 %. Después
          promediamos esos porcentajes. Los excedentes se muestran aparte. Cada meta programada cuenta
          una vez, incluso si sigue pendiente.
        </p>
        <p>
          Comparamos con el intervalo anterior de igual duración ({interval(previous)}).{' '}
          {current.percent !== null && previous.percent !== null
            ? 'El cumplimiento anterior fue del ' +
              pct(previous.percent) +
              '. La diferencia se expresa en puntos porcentuales.'
            : 'Sin datos para comparar.'}
        </p>
        <p>
          Las semanas van de lunes a domingo. La meta semanal cuenta en su último día activo, o en el día
          de hoy si sigue abierta. Para ese objetivo se considera toda la semana. El total registrado
          solo incluye las fechas elegidas.
        </p>
        {habit ? (
          <p>
            El promedio incluye el valor registrado en las metas del intervalo, también los excedentes.
            Las rachas cuentan metas consecutivas desde el inicio del hábito. Los descansos, las pausas y
            los plazos aún abiertos no las interrumpen.
          </p>
        ) : (
          <p>
            La distribución muestra qué porcentaje del tiempo registrado corresponde a cada hábito. Las
            cantidades se mantienen separadas.
          </p>
        )}
      </details>
      <div className="ins-duo">
        <Evolution current={current} previous={previous} habit={habit} />
        {habit ? (
          <ActivityCalendar current={current} habit={habit} day={day} setDay={setFilter} />
        ) : (
          <Distribution habits={data.habits} summary={current} onDetail={onDetail} />
        )}
      </div>
      {habit ? (
        <History
          key={day}
          habit={habit}
          day={day}
          resetDay={() => setFilter('')}
          entries={day ? entries.filter((e) => e.date === day) : entries}
          onEditEntry={onEditEntry}
          onDeleteEntry={onDeleteEntry}
        />
      ) : (
        <Ranking habits={data.habits} summary={current} onDetail={onDetail} />
      )}
    </>
  )
}

export default function Insights(props: InsightsProps) {
  const { data, today, habit, onBack, onEdit, onRegister, onCreate } = props
  const [preset, setPreset] = useState<Preset>('week')
  const [custom, setCustom] = useState({ start: addDays(today, -6), end: today })
  const period =
    preset === 'custom'
      ? custom
      : {
          start:
            preset === 'current' ? firstOfMonth(today) : addDays(today, preset === 'week' ? -6 : -29),
          end: today,
        }
  const canAdd = habit && habit.startDate <= today && planAt(habit, today)?.status === 'active'
  return (
    <div className="insights">
      {habit ? (
        <>
          <button className="ins-back" onClick={onBack}>
            <ArrowLeft size={17} /> Volver
          </button>
          <div className="ins-heading">
            <div className="ins-identity">
              <HabitIcon habit={habit} size={54} />
              <div>
                <h1>{habit.name}</h1>
                <div className="muted">{habit.category}</div>
              </div>
            </div>
            <div className="ins-actions">
              <button className="btn btn-secondary" onClick={() => onEdit(habit)}>
                <Pencil size={17} />
                Editar
              </button>
              {canAdd && (
                <button className="btn btn-primary" onClick={() => onRegister(habit)}>
                  <Plus size={19} />
                  Registrar
                </button>
              )}
            </div>
          </div>
          {habit.description && <p className="ins-description">{habit.description}</p>}
          <CurrentGoal habit={habit} data={data} today={today} />
        </>
      ) : (
        <h1>Estadísticas</h1>
      )}
      {data.habits.length ? (
        <>
          <PeriodPicker
            today={today}
            preset={preset}
            period={period}
            onPreset={setPreset}
            onCustom={setCustom}
          />
          <Report key={[habit?.id, period.start, period.end].join('/')} {...props} period={period} />
        </>
      ) : (
        <section className="card ins-zero">
          <ChartNoAxesCombined size={34} />
          <h2>Tus avances, en un solo lugar</h2>
          <p>Crea un hábito y registra tu primera actividad para ver tu progreso aquí.</p>
          {onCreate && (
            <button className="btn btn-primary" onClick={onCreate}>
              <Plus size={18} />
              Crear mi primer hábito
            </button>
          )}
        </section>
      )}
    </div>
  )
}
