import { useMemo, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  CalendarDays,
  ChartNoAxesColumn,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Ellipsis,
  ListFilter,
  MoonStar,
  PauseCircle,
  Pencil,
  Play,
  PlayCircle,
  Plus,
  Sprout,
  Sun,
  Sunrise,
  Timer,
  X,
} from 'lucide-react'
import type { Habit, Plan, Snapshot } from './types'
import type { Goal } from './stats'
import { addDays, getPeriod, summarize, weekday } from './stats'
import {
  capital,
  CheckLabel,
  dateLabel,
  daysShort,
  DigitalTime,
  formatTime,
  formatValue,
  HabitIcon,
  habitStyle,
  latest,
  num,
  Popover,
} from './ui'

export interface ListActions {
  data: Snapshot
  today: string
  create: () => void
  stats: () => void
  detail: (habit: Habit) => void
  edit: (habit: Habit) => void
  register: (habit: Habit, manual?: boolean) => void
  status: (habit: Habit, status: Plan['status']) => void
}
const statuses = { active: 'Activos', paused: 'En pausa', archived: 'Archivados' }
export function NewButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="btn btn-primary add-btn" onClick={onClick} aria-label="Nuevo hábito">
      <Plus size={20} strokeWidth={2.35} />
      <span>Nuevo hábito</span>
    </button>
  )
}
function Empty({ create }: { create: () => void }) {
  return (
    <section className="card empty-panel">
      <div className="empty-icon">
        <Sprout size={40} />
      </div>
      <h2>¿Qué te gustaría hacer más seguido?</h2>
      <p className="muted">
        Elige una actividad y una meta de tiempo o cantidad. Puedes cambiarla cuando quieras.
      </p>
      <button className="btn btn-primary" onClick={create}>
        <Plus size={19} />
        Crear mi primer hábito
      </button>
    </section>
  )
}

function menuFor(h: Habit, a: ListActions) {
  const state = latest(h).status
  return (
    <Popover
      trigger={<Ellipsis size={21} />}
      label={'Opciones de ' + h.name}
      className="icon-btn more-btn"
    >
      <button onClick={() => a.detail(h)}>
        <ChartNoAxesColumn size={17} />
        Ver detalle e historial
      </button>
      {h.startDate <= a.today && (
        <button onClick={() => a.register(h, true)}>
          <Plus size={17} />
          Registro manual
        </button>
      )}
      <button onClick={() => a.edit(h)}>
        <Pencil size={16} />
        Editar hábito
      </button>
      {state === 'active' ? (
        <button onClick={() => a.status(h, 'paused')}>
          <PauseCircle size={17} />
          Pausar hábito
        </button>
      ) : (
        <button onClick={() => a.status(h, 'active')}>
          {state === 'paused' ? <PlayCircle size={17} /> : <ArchiveRestore size={17} />}{' '}
          {state === 'paused' ? 'Reanudar' : 'Restaurar'}
        </button>
      )}
      {state !== 'archived' && (
        <button onClick={() => a.status(h, 'archived')}>
          <Archive size={17} />
          Archivar hábito
        </button>
      )}
    </Popover>
  )
}
function Ring({ complete, total }: { complete: number; total: number }) {
  const ratio = total ? complete / total : 0
  return (
    <div
      className={'hero-ring' + (ratio === 1 ? ' finished' : '')}
      role="img"
      aria-label={
        total ? Math.round(ratio * 100) + ' % de hábitos completados' : 'Sin metas programadas'
      }
    >
      <svg viewBox="0 0 108 108" aria-hidden>
        <circle
          cx="54"
          cy="54"
          r="47"
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          className="track"
        />
        {ratio > 0 && (
          <circle
            cx="54"
            cy="54"
            r="47"
            fill="none"
            stroke="currentColor"
            strokeWidth="10"
            strokeLinecap="round"
            transform="rotate(-90 54 54)"
            pathLength={100}
            strokeDasharray={ratio * 100 + ' 100'}
          />
        )}
      </svg>
      <b>{total ? Math.round(ratio * 100) + '%' : '–'}</b>
    </div>
  )
}

const filters = ['Todos', 'Pendientes', 'En progreso', 'Completados']
function TodayRow({ a, h, g }: { a: ListActions; h: Habit; g: Goal }) {
  const done = g.status === 'completed',
    running = a.data.timer?.habitId === h.id ? a.data.timer : null
  const state = done ? 'Completado' : g.value ? 'En progreso' : 'Pendiente'
  const week = g.frequency === 'weekly'
  const label =
    (h.type === 'time' && !Number.isInteger(g.value) ? formatTime(g.value) : num(g.value)) +
    ' de ' +
    num(g.target) +
    ' ' +
    (h.type === 'time' ? 'minutos' : h.unit)
  return (
    <article className={'card habit-row' + (done ? ' complete' : '')} style={habitStyle(h.color)}>
      <button
        className="row-main"
        onClick={() => a.detail(h)}
        aria-label={'Ver detalle de ' + h.name + ', ' + label + ', ' + state}
      >
        <HabitIcon habit={h} size={50} />
        <div className="row-content">
          <div className="row-title">
            <strong>{h.name}</strong>
            {week && <span className="week-badge">Semanal</span>}
          </div>
          <div className="row-value">
            {label}
            {g.excess > 0 && <span className="extra"> · +{formatValue(g.excess, h)} extra</span>}
          </div>
          <span className="bar-track">
            <span style={{ width: g.percent + '%' }} />
          </span>
        </div>
      </button>
      <div className={'state-label ' + (done ? 'success' : g.value ? 'partial' : 'waiting')}>
        {done ? <CheckCircle2 size={14} /> : <i />}
        {state}
      </div>
      <div className="row-controls">
        <button
          className={'log-btn' + (running ? ' running' : '')}
          aria-label={'Registrar ' + h.name}
          title={'Registrar ' + h.name}
          onClick={() => a.register(h)}
        >
          {running ? (
            <Timer size={21} />
          ) : h.type === 'time' && !done ? (
            <Play fill="currentColor" size={17} />
          ) : (
            <Plus size={22} strokeWidth={2.25} />
          )}
        </button>
        {menuFor(h, a)}
      </div>
    </article>
  )
}
function WeekCard({ data, today, stats }: ListActions) {
  const days = useMemo(
    () => summarize(data.habits, data.entries, addDays(today, -6), today, today),
    [data, today]
  )
  const [selected, pick] = useState<string>('')
  const current = days.daily.find((d) => d.date === selected)
  return (
    <section className="card aside-card week-card">
      <div className="aside-heading">
        <h3>Últimos 7 días</h3>
        <button className="text-action" onClick={stats}>
          Ver más
          <ArrowRight size={15} />
        </button>
      </div>
      <p className="chart-caption">Hábitos completados por día</p>
      <div className="mini-chart" aria-label="Proporción diaria de objetivos completados">
        {days.daily.map((d) => {
          const active = d.date === today
          const txt =
            capital(dateLabel(d.date, { weekday: 'long', day: 'numeric', month: 'long' })) +
            ': ' +
            (d.scheduled ? d.completed + ' de ' + d.scheduled + ' completados' : 'Sin objetivos')
          return (
            <button
              key={d.date}
              aria-label={txt}
              className={(active ? 'current ' : '') + (d.date === selected ? 'picked' : '')}
              onClick={() => pick(d.date)}
              onMouseEnter={() => pick(d.date)}
              onMouseLeave={() => pick('')}
              onFocus={() => pick(d.date)}
              onBlur={() => pick('')}
            >
              <span className="chart-track">
                <i
                  style={{ height: (d.completionRate ?? 0) + '%' }}
                  className={d.completionRate === 100 ? 'full' : ''}
                />
              </span>
              <span>{daysShort[weekday(d.date) - 1]}</span>
            </button>
          )
        })}
      </div>
      <div className="week-total" aria-live="polite">
        <span>
          {current
            ? capital(dateLabel(current.date, { weekday: 'short', day: 'numeric', month: 'short' }))
            : 'Total completado'}
        </span>
        <strong>
          {(current ?? days).scheduled
            ? (current ?? days).completed + ' de ' + (current ?? days).scheduled
            : 'Sin datos'}
        </strong>
      </div>
    </section>
  )
}

function TimeCard({ data, today, detail }: ListActions) {
  const timed = data.habits
    .filter((h) => h.type === 'time')
    .map((h) => ({
      h,
      n: data.entries.reduce(
        (sum, e) => (e.date === today && e.habitId === h.id ? sum + e.value : sum),
        0
      ),
    }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
  const total = timed.reduce((s, x) => s + x.n, 0)
  let at = 0
  const stops = timed.map(({ h, n }) => {
    const from = at
    at += (100 * n) / total
    return h.color + ' ' + from + '% ' + at + '%'
  })
  return (
    <section className="card aside-card time-card">
      <div className="aside-heading">
        <h3>Tiempo de hoy</h3>
        <Clock3 size={19} className="muted" />
      </div>
      {total > 0 ? (
        <div className="time-content">
          <div className="time-ring" style={{ background: 'conic-gradient(' + stops.join(',') + ')' }}>
            <div>
              {total >= 60 || !Number.isInteger(total) ? (
                <b className="small-time">{formatTime(total)}</b>
              ) : (
                <>
                  <b>{total}</b>
                  <span>min</span>
                </>
              )}
            </div>
          </div>
          <div className="time-legend">
            {timed.map(({ h, n }) => (
              <button onClick={() => detail(h)} key={h.id}>
                <i style={{ background: h.color }} />
                <span>{h.name}</span>
                <b>{formatTime(n)}</b>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="time-empty muted">
          Tus minutos aparecerán aquí cuando registres una actividad por tiempo.
        </p>
      )}
    </section>
  )
}

export function Overview(a: ListActions) {
  const { data, today } = a
  const [filter, setFilter] = useState(0)
  const scheduled = useMemo(
    () =>
      data.habits.flatMap((h) => {
        const g = getPeriod(h, data.entries, today, today)
        return g ? [{ h, g }] : []
      }),
    [data, today]
  )
  const visible = scheduled.filter(
    ({ g }) => !filter || filter === (g.status === 'completed' ? 3 : g.value ? 2 : 1)
  )
  const completed = scheduled.filter(({ g }) => g.status === 'completed').length
  const total = scheduled.length
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: data.user.timezone,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date())
  )
  const greeting = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches'
  const name = data.user.name.trim().split(/\s+/)[0]
  const Icon = hour < 12 ? Sun : hour < 19 ? Sunrise : MoonStar
  return (
    <div className="overview">
      <header className="page-top">
        <div>
          <h1>
            ¡{greeting}, {name}! <Icon className="greet-icon" aria-hidden strokeWidth={1.85} />
          </h1>
          <div className="today-date">
            <CalendarDays size={16} />
            {capital(
              dateLabel(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
            )}
          </div>
        </div>
        <NewButton onClick={a.create} />
      </header>
      <section className="hero">
        {total > 0 && <Ring complete={completed} total={total} />}
        <div className="hero-text">
          <div className="hero-kicker">{total ? 'Progreso de hoy' : 'Dale tiempo a tus hábitos.'}</div>
          <h2>
            {total
              ? completed +
                ' de ' +
                total +
                (total === 1 ? ' hábito completado' : ' hábitos completados')
              : data.habits.length
                ? 'Un día a tu ritmo'
                : 'Empieza a tu ritmo'}
          </h2>
          <p>
            {!total
              ? 'Cada pequeño paso cuenta.'
              : completed === total
                ? '¡Lo lograste! Disfruta de tu avance.'
                : completed
                  ? '¡Vas muy bien! Sigue a tu ritmo.'
                  : 'Cada pequeño paso cuenta.'}
          </p>
        </div>
      </section>
      {!data.habits.length ? (
        <Empty create={a.create} />
      ) : (
        <div className="today-grid">
          <div className="schedule">
            <div className="section-title">
              <h2>
                Hábitos de hoy <span className="habit-count">{total}</span>
              </h2>
              {total > 0 && (
                <Popover
                  className="filter-btn"
                  trigger={
                    <>
                      <ListFilter size={16} />
                      {filters[filter]}
                    </>
                  }
                  label="Filtrar hábitos de hoy"
                  arrow
                >
                  {filters.map((f, i) => (
                    <button key={f} onClick={() => setFilter(i)}>
                      <CheckLabel text={f} checked={filter === i} />
                    </button>
                  ))}
                </Popover>
              )}
            </div>
            <div className="habit-list">
              {visible.map(({ h, g }) => (
                <TodayRow a={a} key={h.id} h={h} g={g} />
              ))}
              {!visible.length && (
                <div className="card empty-panel small">
                  <p>
                    {total
                      ? 'No hay hábitos en este filtro.'
                      : 'No tienes hábitos programados para hoy.'}
                  </p>
                  <button className="text-action" onClick={() => (total ? setFilter(0) : a.create())}>
                    {total ? 'Mostrar todos' : 'Crear un hábito'}
                    <ArrowRight size={16} />
                  </button>
                </div>
              )}
            </div>
          </div>
          <aside className="today-aside" aria-label="Resumen de actividad">
            <WeekCard {...a} />
            <TimeCard {...a} />
          </aside>
        </div>
      )}
    </div>
  )
}

export function Library(a: ListActions) {
  const [status, select] = useState<Plan['status']>('active')
  const [query, search] = useState('')
  const { habits } = a.data
  const normalized = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
  const items = habits.filter((h) => latest(h).status === status)
  const matches = items.filter((h) =>
    normalized(h.name + ' ' + h.category).includes(normalized(query.trim()))
  )
  return (
    <>
      <header className="page-top">
        <div>
          <h1>Mis hábitos</h1>
          <p className="today-date">Organiza tus metas y consulta tu historial.</p>
        </div>
        <NewButton onClick={a.create} />
      </header>
      {!habits.length ? (
        <Empty create={a.create} />
      ) : (
        <>
          <div className="lib-toolbar">
            <div className="lib-tabs" role="group" aria-label="Estado del hábito">
              {(Object.keys(statuses) as Plan['status'][]).map((k) => (
                <button
                  key={k}
                  aria-pressed={status === k}
                  onClick={() => {
                    select(k)
                    search('')
                  }}
                >
                  {statuses[k]} <span>{habits.filter((h) => latest(h).status === k).length}</span>
                </button>
              ))}
            </div>
            <input
              className="lib-search"
              placeholder="Buscar hábito o categoría"
              type="search"
              aria-label="Buscar hábito o categoría"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <div className="library-grid">
            {matches.map((h) => {
              const plan = latest(h)
              return (
                <article key={h.id} className="card lib-card">
                  <div className="lib-head">
                    <button className="lib-name" onClick={() => a.detail(h)}>
                      <HabitIcon habit={h} />
                      <div>
                        <strong>{h.name}</strong>
                        <span>{h.category}</span>
                      </div>
                    </button>
                    {menuFor(h, a)}
                  </div>
                  <div className="lib-goal">
                    <strong>{formatValue(plan.goal, h)}</strong>{' '}
                    {plan.frequency === 'weekly'
                      ? 'por semana'
                      : plan.days.length === 7
                        ? 'cada día'
                        : '· ' + plan.days.map((i) => daysShort[i - 1]).join(' · ')}
                  </div>
                  {h.startDate > a.today && (
                    <p className="small-hint">
                      Empieza el{' '}
                      {dateLabel(h.startDate, { day: 'numeric', month: 'long', year: 'numeric' })}
                    </p>
                  )}
                  {h.description && <p className="lib-desc">{h.description}</p>}
                  <div className="lib-foot">
                    <button className="text-action" onClick={() => a.detail(h)}>
                      Ver detalle
                      <ChevronRight size={16} />
                    </button>
                    {status === 'active' ? (
                      <button
                        className="btn btn-secondary"
                        onClick={() => a.register(h)}
                        disabled={h.startDate > a.today}
                      >
                        <Plus size={16} />
                        Registrar
                      </button>
                    ) : (
                      <button className="btn btn-secondary" onClick={() => a.status(h, 'active')}>
                        {status === 'paused' ? 'Reanudar' : 'Restaurar'}
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
          {!matches.length && (
            <div className="card empty-panel small">
              <p>
                {query
                  ? 'No encontramos coincidencias.'
                  : 'No tienes hábitos ' + statuses[status].toLowerCase() + '.'}
              </p>
              {query && (
                <button className="text-action" onClick={() => search('')}>
                  <X size={16} />
                  Limpiar búsqueda
                </button>
              )}
            </div>
          )}
        </>
      )}
    </>
  )
}
