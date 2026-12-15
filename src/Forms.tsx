import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  Check,
  Clock3,
  Hash,
  Pause,
  Play,
  Square,
  Timer as TimerIcon,
  PenLine,
  Trash2,
  AlertCircle,
} from 'lucide-react'
import type { Snapshot, Entry, Habit, HabitInput, Mutate, Timer } from './types'
import {
  HabitIcon,
  Modal,
  Spinner,
  DigitalTime,
  elapsedMs,
  formatTime,
  latest,
  num,
  icons,
  iconLabels,
  colors,
  colorLabels,
  weekdays,
  daysShort,
  habitStyle,
} from './ui'
import { browserZone, errorText } from './api'
import { getPeriod } from './stats'

interface FormProps {
  data: Snapshot
  today: string
  mutate: Mutate
  close: () => void
  done: (text: string) => void
}
export function useSaving() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  async function run(task: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  return { busy, error, setError, run }
}
export function Feedback({ text }: { text: string }) {
  return text ? (
    <p role="alert" className="feedback">
      <AlertCircle size={18} />
      {text}
    </p>
  ) : null
}
export function Actions({
  cancel,
  busy,
  label,
  danger = false,
}: {
  cancel: () => void
  busy: boolean
  label: string
  danger?: boolean
}) {
  return (
    <footer className="actions">
      <button className="btn btn-secondary" type="button" onClick={cancel} disabled={busy}>
        Cancelar
      </button>
      <button className={'btn ' + (danger ? 'btn-danger' : 'btn-primary')} disabled={busy}>
        {busy ? <Spinner /> : null}
        {label}
      </button>
    </footer>
  )
}
export function habitInput(h: Habit): HabitInput {
  const { id, plans, ...props } = h
  const { from, ...plan } = latest(h)
  return { ...props, ...plan }
}
const defaults: HabitInput = {
  name: '',
  description: '',
  category: 'Personal',
  startDate: '',
  icon: 'BookOpen',
  color: colors[0],
  type: 'time',
  goal: 30,
  unit: 'minutos',
  frequency: 'daily',
  days: [1, 2, 3, 4, 5, 6, 7],
  status: 'active',
}
export function HabitForm({ data, habit, today, mutate, close, done }: FormProps & { habit?: Habit }) {
  const [f, set] = useState<HabitInput>(habit ? habitInput(habit) : { ...defaults, startDate: today })
  const [countUnit, setCountUnit] = useState(f.type === 'count' ? f.unit : '')
  const [goal, setGoal] = useState(String(f.goal))
  const [showIcons, show] = useState(false)
  const { busy, error, setError, run } = useSaving()
  const locked =
    !!habit && (data.entries.some((e) => e.habitId === habit.id) || data.timer?.habitId === habit.id)
  function update(part: Partial<HabitInput>) {
    set((old) => ({ ...old, ...part }))
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!f.name.trim()) return setError('Dale un nombre a tu hábito.')
    if (!f.category.trim()) return setError('Elige o escribe una categoría.')
    if (f.type === 'count' && !countUnit.trim())
      return setError('Escribe una unidad, como vasos o páginas.')
    if (!goal || !(Number(goal) > 0)) return setError('La meta debe ser mayor que cero.')
    if (!f.days.length && f.frequency === 'daily')
      return setError('Selecciona al menos un día para tu hábito.')
    run(async () => {
      await mutate(
        'habits' + (habit ? '/' + habit.id : ''),
        { ...f, goal: Number(goal), unit: f.type === 'time' ? 'minutos' : countUnit },
        habit ? 'PUT' : 'POST'
      )
      done(habit ? 'Cambios guardados' : 'Hábito creado')
    })
  }
  return (
    <Modal title={habit ? 'Editar hábito' : 'Nuevo hábito'} onClose={close} busy={busy} wide>
      <form className="form-stack" onSubmit={submit}>
        <div className="name-line">
          <button
            type="button"
            aria-label="Elegir icono"
            aria-expanded={showIcons}
            onClick={() => show(!showIcons)}
          >
            <HabitIcon habit={f} size={50} />
          </button>
          <label>
            Nombre del hábito
            <input
              autoFocus
              required
              maxLength={80}
              placeholder="Ej. Lectura"
              value={f.name}
              onChange={(e) => update({ name: e.target.value })}
            />
          </label>
        </div>
        <div className="color-line">
          <button
            type="button"
            className="text-action"
            onClick={() => show(!showIcons)}
            aria-expanded={showIcons}
          >
            {showIcons ? 'Ocultar iconos' : 'Cambiar icono'}
          </button>
          <div className="swatches" aria-label="Color" role="group">
            {colors.map((color, i) => (
              <button
                type="button"
                style={{ background: color }}
                aria-label={colorLabels[i]}
                key={color}
                aria-pressed={color === f.color}
                onClick={() => update({ color })}
              >
                {color === f.color && <Check size={16} strokeWidth={3} />}
              </button>
            ))}
          </div>
        </div>
        {showIcons && (
          <div className="icon-grid" role="group" aria-label="Iconos" style={habitStyle(f.color)}>
            {Object.entries(icons).map(([key, Icon], i) => (
              <button
                type="button"
                aria-pressed={f.icon === key}
                key={key}
                aria-label={iconLabels[i]}
                onClick={() => {
                  update({ icon: key })
                  show(false)
                }}
              >
                <Icon size={22} />
              </button>
            ))}
          </div>
        )}
        <label>
          Descripción <span className="optional">(opcional)</span>
          <input
            placeholder="¿Qué te gustaría conseguir?"
            value={f.description}
            maxLength={500}
            onChange={(e) => update({ description: e.target.value })}
          />
        </label>
        <div className="two-fields">
          <label>
            Categoría
            <input
              list="categories"
              required
              maxLength={50}
              value={f.category}
              onFocus={(e) => e.target.select()}
              onChange={(e) => update({ category: e.target.value })}
            />
          </label>
          <datalist id="categories">
            {[
              ...new Set([
                'Personal',
                'Bienestar',
                'Salud',
                'Aprendizaje',
                'Trabajo',
                'Ocio',
                'Hogar',
                ...data.habits.map((h) => h.category),
              ]),
            ].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <label>
            Fecha de inicio
            <input
              type="date"
              required
              value={f.startDate}
              min="1900-01-01"
              max="9999-12-31"
              disabled={locked}
              onChange={(e) => update({ startDate: e.target.value })}
            />
          </label>
        </div>
        <div>
          <div className="field-label">Seguimiento</div>
          <div className="segmented" role="group" aria-label="Seguimiento">
            <button
              type="button"
              disabled={locked}
              aria-pressed={f.type === 'time'}
              onClick={() => update({ type: 'time' })}
            >
              <Clock3 size={18} />
              Por tiempo
            </button>
            <button
              type="button"
              disabled={locked}
              aria-pressed={f.type === 'count'}
              onClick={() => update({ type: 'count' })}
            >
              <Hash size={18} />
              Por cantidad
            </button>
          </div>
        </div>
        {locked && (
          <p className="small-hint">
            El inicio, el tipo y la unidad se mantienen para conservar tu historial.
          </p>
        )}
        <div className="two-fields">
          <label>
            Meta{f.type === 'time' ? ' en minutos' : ''}
            <input
              type="number"
              min={f.type === 'time' ? 1 : 0.001}
              step={f.type === 'time' ? 1 : 0.001}
              max="1000000"
              required
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
          </label>
          {f.type === 'count' && (
            <label>
              Unidad
              <input
                required
                disabled={locked}
                maxLength={32}
                value={countUnit}
                placeholder="vasos, páginas…"
                onChange={(e) => setCountUnit(e.target.value)}
              />
            </label>
          )}
          <label className={f.type === 'count' ? 'fill-row' : ''}>
            Frecuencia
            <select
              value={f.frequency}
              onChange={(e) => update({ frequency: e.target.value as HabitInput['frequency'] })}
            >
              <option value="daily">Diaria</option>
              <option value="weekly">Semanal</option>
            </select>
          </label>
        </div>
        {f.frequency === 'daily' ? (
          <div>
            <div className="days-head">
              <span className="field-label">Días de la semana</span>
              <button
                type="button"
                className="text-action"
                onClick={() => update({ days: f.days.length === 7 ? [1, 2, 3, 4, 5] : defaults.days })}
              >
                {f.days.length === 7 ? 'De lunes a viernes' : 'Todos los días'}
              </button>
            </div>
            <div className="day-choices" role="group" aria-label="Días de la semana">
              {daysShort.map((label, i) => {
                const d = i + 1,
                  checked = f.days.includes(d)
                return (
                  <button
                    key={d}
                    type="button"
                    aria-label={weekdays[i]}
                    aria-pressed={checked}
                    onClick={() =>
                      update({ days: checked ? f.days.filter((x) => x !== d) : [...f.days, d].sort() })
                    }
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </div>
        ) : (
          <p className="small-hint">
            La semana va del lunes al domingo. Puedes repartir la meta entre varios días.
          </p>
        )}
        {habit && (
          <p className="small-hint">
            {f.frequency === 'weekly' && latest(habit).frequency === 'weekly'
              ? 'Si la semana ya empezó, tu nueva meta se aplicará el próximo lunes.'
              : 'Los cambios de meta se aplican desde hoy. Las metas anteriores se conservan.'}
          </p>
        )}
        <Feedback text={error} />
        <Actions cancel={close} busy={busy} label={habit ? 'Guardar cambios' : 'Crear hábito'} />
      </form>
    </Modal>
  )
}

type TrackingMode = 'manual' | 'timer' | 'review' | 'discard'
export function EntryForm({
  data,
  habit: h,
  entry,
  today,
  mutate,
  close,
  done,
  manual,
}: FormProps & { habit: Habit; entry?: Entry; manual?: boolean }) {
  const clock = data.timer?.habitId === h.id ? data.timer : null
  const time = h.type === 'time'
  const canTime = time && !entry && latest(h).status === 'active' && h.startDate <= today
  const [mode, change] = useState<TrackingMode>(
    canTime && !manual && (clock || !data.timer) ? 'timer' : 'manual'
  )
  const [id] = useState(() => crypto.randomUUID())
  const [date, setDate] = useState(entry?.date ?? today)
  const [note, setNote] = useState(entry?.note ?? '')
  const [value, setValue] = useState(
    entry ? String(time ? Math.floor(Math.round(entry.value * 60) / 60) : entry.value) : ''
  )
  const [seconds, setSeconds] = useState(String(time && entry ? Math.round(entry.value * 60) % 60 : 0))
  const { busy, error, setError, run } = useSaving()
  const review = mode === 'review'
  function switchMode(m: TrackingMode) {
    if (mode === 'review' && m === 'timer') {
      setValue('')
      setSeconds('0')
      setDate(today)
      setNote('')
    }
    setError('')
    change(m)
  }
  function timerAction(action: 'start' | 'pause' | 'resume' | 'discard' | 'finish') {
    run(async () => {
      const result = await mutate(
        'timer',
        { id: clock?.id, habitId: h.id, action: action === 'finish' ? 'pause' : action },
        'PUT'
      )
      if (action === 'finish' && result.timer) reviewTime(result.timer)
      if (action === 'discard') done('Cronómetro descartado')
    })
  }
  function reviewTime(t: Timer) {
    const s = Math.max(1, Math.round(elapsedMs(t) / 1000))
    setValue(String(Math.floor(s / 60)))
    setSeconds(String(s % 60))
    setDate(t.date)
    switchMode('review')
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    const n = Number(value) + (time ? Number(seconds) / 60 : 0)
    if (!(n > 0))
      return setError(
        time ? 'Indica una duración mayor que cero.' : 'Escribe una cantidad mayor que cero.'
      )
    if (review && !clock)
      return setError('Esta sesión ya terminó. Cierra esta ventana y consulta tu historial.')
    run(async () => {
      const before = getPeriod(h, data.entries, today, today)
      const current = await mutate(
        'entries' + (entry ? '/' + entry.id : ''),
        { id, habitId: h.id, date, value: n, note, timerId: review ? clock?.id : undefined },
        entry ? 'PUT' : 'POST'
      )
      const after = getPeriod(h, current.entries, today, today)
      done(
        after?.status === 'completed' && before?.status !== 'completed'
          ? '¡Meta alcanzada! ' + h.name
          : entry
            ? 'Registro actualizado'
            : 'Actividad guardada'
      )
    })
  }
  const quick = time ? [5, 10, 15, 30] : [1, 2, 5, 10]
  return (
    <Modal
      title={
        entry
          ? 'Editar registro'
          : review
            ? 'Guardar sesión'
            : mode === 'discard'
              ? '¿Descartar sesión?'
              : 'Registrar actividad'
      }
      onClose={close}
      busy={busy}
    >
      <div className="modal-habit">
        <HabitIcon habit={h} />
        <div>
          <strong>{h.name}</strong>
          <span className="muted">{h.category}</span>
        </div>
      </div>
      {canTime && !review && mode !== 'discard' && (
        <div className="segmented tracker-tabs">
          <button disabled={busy} aria-pressed={mode === 'timer'} onClick={() => switchMode('timer')}>
            <TimerIcon size={17} />
            Cronómetro
          </button>
          <button disabled={busy} aria-pressed={mode === 'manual'} onClick={() => switchMode('manual')}>
            <PenLine size={17} />
            Manual
          </button>
        </div>
      )}
      {mode === 'timer' ? (
        <div className="clock-body">
          <div className="clock-counter">
            {clock ? <DigitalTime timer={clock} /> : <span className="digital">00:00:00</span>}
          </div>
          <p className="muted">
            {clock
              ? clock.startedAt
                ? 'En marcha · Puedes cerrar esta ventana'
                : 'En pausa'
              : data.timer
                ? 'Hay otro cronómetro activo. Finalízalo o registra el tiempo manualmente.'
                : 'Cuando quieras, empieza a contar.'}
          </p>
          <Feedback text={error} />
          <div className="clock-actions">
            {clock ? (
              <>
                <button
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => timerAction(clock.startedAt ? 'pause' : 'resume')}
                >
                  {clock.startedAt ? (
                    <>
                      <Pause size={16} />
                      Pausar
                    </>
                  ) : (
                    <>
                      <Play size={16} />
                      Continuar
                    </>
                  )}
                </button>
                <button
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => timerAction('finish')}
                >
                  <Square size={15} fill="currentColor" />
                  Finalizar
                </button>
              </>
            ) : (
              <button
                className="btn btn-primary"
                disabled={busy || !!data.timer}
                onClick={() => timerAction('start')}
              >
                {busy ? <Spinner /> : <Play size={17} fill="currentColor" />}Iniciar cronómetro
              </button>
            )}
          </div>
          {clock && (
            <button
              className="text-action discard"
              disabled={busy}
              onClick={() => switchMode('discard')}
            >
              <Trash2 size={15} />
              Descartar sesión
            </button>
          )}
        </div>
      ) : mode === 'discard' ? (
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault()
            timerAction('discard')
          }}
        >
          <p>Se perderá el tiempo de esta sesión sin guardar. Tus demás registros se conservarán.</p>
          <Feedback text={error} />
          <Actions cancel={() => switchMode('timer')} busy={busy} danger label="Descartar" />
        </form>
      ) : (
        <form onSubmit={submit} className="form-stack">
          {review && clock && (
            <div className="review-time">
              Duración de la sesión{' '}
              <b>{formatTime(Math.max(1, Math.round(elapsedMs(clock) / 1000)) / 60)}</b>
            </div>
          )}
          <div>
            <div className={time ? 'two-fields' : ''}>
              <label>
                {time ? 'Minutos' : 'Cantidad (' + h.unit + ')'}
                <input
                  autoFocus
                  type="number"
                  min="0"
                  max="1000000"
                  step={time ? 1 : 0.001}
                  placeholder="0"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
              {time && (
                <label>
                  Segundos
                  <input
                    type="number"
                    min="0"
                    max="59"
                    step="1"
                    value={seconds}
                    onChange={(e) => setSeconds(e.target.value)}
                  />
                </label>
              )}
            </div>
            {!entry && !review && (
              <div className="quick">
                {quick.map((n) => (
                  <button
                    type="button"
                    key={n}
                    onClick={() => setValue(String(Number((Number(value) + n).toFixed(3))))}
                  >
                    +{num(n)}
                    {time ? ' min' : ''}
                  </button>
                ))}
              </div>
            )}
          </div>
          <label>
            Fecha
            <input
              required
              type="date"
              min={h.startDate}
              max={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            Nota <span className="optional">(opcional)</span>
            <textarea
              rows={2}
              maxLength={1000}
              placeholder="¿Cómo te fue?"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <Feedback text={error} />
          <Actions
            cancel={review ? () => switchMode('timer') : close}
            busy={busy}
            label={entry ? 'Guardar cambios' : 'Guardar registro'}
          />
        </form>
      )}
    </Modal>
  )
}

export function Confirm({
  title,
  children,
  action,
  label,
  close,
  danger = false,
}: {
  title: string
  children: ReactNode
  action: () => Promise<void>
  label: string
  close: () => void
  danger?: boolean
}) {
  const { busy, error, run } = useSaving()
  return (
    <Modal title={title} onClose={close} busy={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          run(action)
        }}
        className="form-stack"
      >
        <div className="confirm-info">{children}</div>
        <Feedback text={error} />
        <Actions cancel={close} busy={busy} label={label} danger={danger} />
      </form>
    </Modal>
  )
}
export function ProfileForm({ close, data: { user }, mutate, done }: FormProps) {
  const [name, setName] = useState(user.name)
  const [timezone, setZone] = useState(user.timezone)
  const zones = [...new Set([browserZone, user.timezone, 'UTC', ...Intl.supportedValuesOf('timeZone')])]
  const { busy, error, run } = useSaving()
  return (
    <Modal title="Mi perfil" onClose={close} busy={busy}>
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => {
            await mutate('preferences', { name, timezone }, 'PATCH')
            done('Perfil actualizado')
          })
        }}
      >
        <label>
          Nombre
          <input required value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </label>
        <label>
          Cuenta
          <input value={user.demo ? 'Demostración' : user.email} disabled />
        </label>
        <label>
          Zona horaria
          <select value={timezone} onChange={(e) => setZone(e.target.value)}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replaceAll('_', ' ')}
                {z === browserZone ? ' (del dispositivo)' : ''}
              </option>
            ))}
          </select>
        </label>
        <p className="small-hint">
          Se usa para definir el día actual. Tus registros mantienen la fecha que elegiste.
        </p>
        <Feedback text={error} />
        <Actions cancel={close} busy={busy} label="Guardar cambios" />
      </form>
    </Modal>
  )
}
