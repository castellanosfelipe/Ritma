import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import '@fontsource-variable/dm-sans/index.css'
import {
  CalendarCheck,
  ChartColumn,
  CheckCircle2,
  ChevronDown,
  ChevronsUpDown,
  CircleAlert,
  Fingerprint,
  LayoutGrid,
  LogIn,
  LogOut,
  MonitorSmartphone,
  Moon,
  Sun,
  Timer as TimerIcon,
  UserPlus,
  UserRound,
  X,
  Sparkles,
} from 'lucide-react'
import './style.css'
import './forms.css'
import './responsive.css'
import { Overview, Library, type ListActions } from './Overview'
import { Confirm, EntryForm, HabitForm, ProfileForm, habitInput } from './Forms'
import Access, { type AccessMode } from './Access'
import { PasskeyManager } from './Passkeys'
import { WidgetManager } from './Widgets'
import { Brand, DigitalTime, Popover, Spinner, dateLabel, formatValue } from './ui'
import { api, ApiError, browserZone, errorText } from './api'
import { localDate } from './stats'
import type { Entry, Habit, Mutate, Plan, Snapshot } from './types'

const Insights = lazy(() => import('./Insights'))
const sections = [
  { key: 'hoy', Icon: CalendarCheck, title: 'Hoy' },
  { key: 'habitos', Icon: LayoutGrid, title: 'Hábitos' },
  { key: 'estadisticas', Icon: ChartColumn, title: 'Estadísticas' },
] as const
type Dialog =
  | { type: 'habit'; habit?: Habit }
  | { type: 'entry'; habit: Habit; entry?: Entry; manual?: boolean }
  | { type: 'remove'; habit: Habit; entry: Entry }
  | { type: 'status'; habit: Habit; status: Plan['status'] }
  | { type: 'profile' }
  | { type: 'passkeys' }
  | { type: 'widgets' }

// El fragmento nunca se envía al servidor al abrir el enlace. Acepta también
// enlaces antiguos y limpia la barra de direcciones antes de mostrar el formulario.
const resetToken =
  new URLSearchParams(location.hash.slice(1)).get('reset') ||
  new URL(location.href).searchParams.get('reset') ||
  undefined
if (resetToken) history.replaceState(null, '', location.pathname)
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ritma-session') : null
const sessionMarker = 'ritma-access'
const expired = 'Tu sesión terminó. Vuelve a iniciar sesión para ver tus hábitos.'
const currentPath = () => location.hash.slice(1) || 'hoy'
function Loading() {
  return (
    <div className="loading" role="status">
      <Spinner />
      Cargando…
    </div>
  )
}
function App() {
  const [data, setData] = useState<Snapshot | null>(null)
  const [access, showAccess] = useState<AccessMode | null>(resetToken ? 'reset' : null)
  const [message, notice] = useState('')
  const [error, setError] = useState('')
  const [path, setPath] = useState(currentPath)
  const [dialog, open] = useState<Dialog | null>(null)
  const [toast, notify] = useState<{ text: string; bad?: boolean } | null>(null)
  const [date, setDate] = useState(new Date())
  const [changing, change] = useState(false)
  const generation = useRef(0)
  const widgetLink = path === 'widgets'
  const [section, id] = (widgetLink ? 'hoy' : path).split('/')
  const detail = data?.habits.find((h) => h.id === id)
  function home() {
    history.replaceState(null, '', location.pathname + '#hoy')
    setPath('hoy')
    window.scrollTo(0, 0)
  }
  function toAccess(mode: AccessMode, why = '') {
    generation.current++
    open(null)
    notify(null)
    setData(null)
    setError('')
    notice(why)
    showAccess(mode)
    // Conserva la ruta de vinculación durante el acceso con contraseña o llave.
    if (currentPath() !== 'widgets') home()
  }
  function authenticated(next: Snapshot, initial = false) {
    generation.current++
    localStorage.setItem(sessionMarker, 'session')
    setData(next)
    showAccess(null)
    notice('')
    setError('')
    open(null)
    setDate(new Date())
    if (!initial) {
      if (next.user.demo || currentPath() !== 'widgets') home()
      channel?.postMessage('session')
    }
  }
  async function demo() {
    authenticated(await api('demo', { timezone: browserZone }))
  }
  async function boot() {
    setError('')
    const attempt = ++generation.current
    try {
      const next = await api('state')
      if (attempt === generation.current) authenticated(next, true)
    } catch (e) {
      if (attempt !== generation.current) return
      if (e instanceof ApiError && e.status === 401) {
        const previous = localStorage.getItem(sessionMarker)
        if (!previous && currentPath() !== 'widgets') {
          try {
            await demo()
          } catch (reason) {
            setError(errorText(reason))
          }
        } else toAccess('login', previous === 'session' ? expired : '')
      } else setError(errorText(e))
    }
  }
  useEffect(() => {
    if (!resetToken) void boot()
    function navigate() {
      setPath(currentPath())
      open(null)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = data?.user.theme ?? 'light'
  }, [data?.user.theme])
  useEffect(() => {
    if (!data) return
    const userId = data.user.id
    let mounted = true
    async function refresh() {
      if (document.hidden) return
      const attempt = generation.current
      try {
        const next = await api('state')
        if (!mounted || attempt !== generation.current) return
        if (next.user.id !== userId) authenticated(next)
        else setData(next)
        setDate(new Date())
      } catch (e) {
        if (!mounted || attempt !== generation.current) return
        if (e instanceof ApiError && e.status === 401) toAccess('login', expired)
      }
    }
    function broadcast(e: MessageEvent) {
      if (e.data === 'out') toAccess('login')
      else void refresh()
    }
    const dayTick = window.setInterval(() => setDate(new Date()), 30000)
    const sync = window.setInterval(refresh, 120000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    channel?.addEventListener('message', broadcast)
    return () => {
      mounted = false
      clearInterval(dayTick)
      clearInterval(sync)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
      channel?.removeEventListener('message', broadcast)
    }
  }, [data?.user.id])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => notify(null), toast.bad ? 7000 : 3200)
    return () => clearTimeout(t)
  }, [toast])

  async function logout() {
    if (changing) return
    change(true)
    try {
      await api('logout', {})
      localStorage.setItem(sessionMarker, 'out')
      channel?.postMessage('out')
      toAccess('login')
    } catch (e) {
      notify({ text: errorText(e), bad: true })
    } finally {
      change(false)
    }
  }
  const mutate: Mutate = async (path, body, method) => {
    const attempt = ++generation.current
    try {
      const next = await api(path, body, method)
      if (attempt === generation.current) {
        setData(next)
        setDate(new Date())
        channel?.postMessage('data')
      }
      return next
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) toAccess('login', expired)
      throw e
    }
  }
  if (error)
    return (
      <main className="startup">
        <Brand />
        <p role="alert">{error}</p>
        <button className="btn btn-primary" onClick={boot}>
          Reintentar
        </button>
      </main>
    )
  if (access || (widgetLink && data?.user.demo))
    return (
      <Access
        mode={access ?? 'login'}
        token={resetToken}
        message={
          widgetLink && (!access || access === 'login')
            ? 'Inicia sesión en tu cuenta personal para vincular los widgets de Ritma.'
            : message
        }
        onSuccess={(next) => authenticated(next)}
        onDemo={demo}
      />
    )
  if (!data)
    return (
      <main className="startup">
        <Brand />
        <Loading />
      </main>
    )
  const { user, timer } = data
  const today = localDate(date, user.timezone)
  const dark = user.theme === 'dark'
  async function toggleTheme() {
    change(true)
    try {
      await mutate('preferences', { theme: dark ? 'light' : 'dark' }, 'PATCH')
    } catch (e) {
      notify({ text: errorText(e), bad: true })
    } finally {
      change(false)
    }
  }
  const go = (path: string) => {
    location.hash = '#' + path
  }
  const a: ListActions = {
    data,
    today,
    create: () => open({ type: 'habit' }),
    stats: () => go('estadisticas'),
    edit: (habit) => open({ type: 'habit', habit }),
    register: (habit, manual) => open({ type: 'entry', habit, manual }),
    status: (habit, status) => open({ type: 'status', habit, status }),
    detail: (habit) => go(section + '/' + habit.id),
  }
  const f = {
    data,
    today,
    mutate,
    close: () => open(null),
    done: (text: string) => {
      open(null)
      notify({ text })
    },
  }
  const timerHabit = timer && data.habits.find((h) => h.id === timer.habitId)
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase()
  function nav() {
    return (
      <nav aria-label="Navegación principal">
        {sections.map(({ key, Icon, title }) => (
          <a href={'#' + key} key={key} aria-current={section === key ? 'page' : undefined}>
            <Icon size={21} strokeWidth={section === key ? 2.25 : 1.9} />
            {title}
          </a>
        ))}
      </nav>
    )
  }
  function profile(mobile = false) {
    return (
      <Popover
        label="Menú de usuario"
        above={!mobile}
        className="profile-button"
        trigger={
          <>
            <span className="avatar">{initials}</span>
            {!mobile ? (
              <>
                <span className="profile-text">
                  <b>{user.name}</b>
                  <span>{user.demo ? 'Cuenta demo' : user.email}</span>
                </span>
                <ChevronsUpDown size={17} />
              </>
            ) : (
              <ChevronDown size={15} />
            )}
          </>
        }
      >
        <button onClick={() => open({ type: 'profile' })}>
          <UserRound size={16} />
          Mi perfil
        </button>
        {!user.demo && (
          <>
            <button onClick={() => open({ type: 'passkeys' })}>
              <Fingerprint size={16} />
              Llaves de acceso
            </button>
            <button onClick={() => open({ type: 'widgets' })}>
              <MonitorSmartphone size={16} />
              Widgets
            </button>
          </>
        )}
        {mobile && (
          <button onClick={toggleTheme} disabled={changing}>
            {dark ? <Sun size={16} /> : <Moon size={16} />}Modo {dark ? 'claro' : 'oscuro'}
          </button>
        )}
        {user.demo && (
          <>
            <button onClick={() => toAccess('register')}>
              <UserPlus size={16} />
              Crear cuenta
            </button>
            <button onClick={() => toAccess('login')}>
              <LogIn size={16} />
              Iniciar sesión
            </button>
          </>
        )}
        <button onClick={logout} disabled={changing}>
          <LogOut size={16} />
          {user.demo ? 'Salir de la demo' : 'Cerrar sesión'}
        </button>
      </Popover>
    )
  }
  return (
    <div
      className="app-shell"
      onInvalidCapture={(e) => {
        const field = e.target
        if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) return
        const state = field.validity
        field.setCustomValidity(
          state.valueMissing
            ? 'Completa este campo.'
            : state.rangeUnderflow || state.rangeOverflow
              ? 'Elige un valor dentro del intervalo permitido.'
              : state.stepMismatch
                ? 'Revisa los decimales de este valor.'
                : 'Revisa el valor de este campo.'
        )
        window.setTimeout(() => field.setCustomValidity(''), 0)
      }}
      onInputCapture={(e) => {
        const field = e.target
        if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement)
          field.setCustomValidity('')
      }}
    >
      <a
        href="#contenido"
        className="skip"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('contenido')?.focus()
        }}
      >
        Saltar al contenido
      </a>
      <aside className="sidebar">
        <div className="side-brand">
          <Brand />
          <span>Dale tiempo a tus hábitos.</span>
        </div>
        {nav()}
        <div className="sidebar-end">
          {user.demo && (
            <div className="demo-note">
              <b>
                <Sparkles size={16} />
                Modo demo
              </b>
              <p>Explora con datos de ejemplo o empieza desde cero.</p>
              <button className="btn" onClick={() => toAccess('register')}>
                Crear mi cuenta
              </button>
              <button className="text-action" onClick={() => toAccess('login')}>
                <LogIn size={15} />
                Iniciar sesión
              </button>
            </div>
          )}
          <button
            className="theme-control"
            role="switch"
            aria-checked={dark}
            onClick={toggleTheme}
            disabled={changing}
          >
            <Moon size={19} />
            Modo oscuro
            <span className="switch" />
          </button>
          {profile()}
        </div>
      </aside>
      <div className="mobile-top">
        <Brand />
        {user.demo && (
          <button className="demo-chip" onClick={() => toAccess('register')}>
            Modo demo
          </button>
        )}
        {profile(true)}
      </div>
      <div className="mobile-nav">{nav()}</div>
      <main className="content" id="contenido" tabIndex={-1}>
        {timer && timerHabit && (
          <button className="timer-strip" onClick={() => a.register(timerHabit)}>
            <TimerIcon size={19} />
            <strong>{timerHabit.name}</strong>
            {timer.startedAt ? 'En marcha' : 'En pausa'}
            <DigitalTime timer={timer} />
          </button>
        )}
        {detail || section === 'estadisticas' ? (
          <Suspense fallback={<Loading />}>
            <Insights
              data={data}
              today={today}
              habit={detail}
              onDetail={a.detail}
              onEdit={a.edit}
              onRegister={(h) => a.register(h)}
              onBack={() => go(section)}
              onCreate={a.create}
              onEditEntry={(entry) =>
                open({ type: 'entry', entry, habit: data.habits.find((h) => h.id === entry.habitId)! })
              }
              onDeleteEntry={(entry) =>
                open({ type: 'remove', entry, habit: data.habits.find((h) => h.id === entry.habitId)! })
              }
            />
          </Suspense>
        ) : section === 'habitos' ? (
          <Library {...a} />
        ) : (
          <Overview {...a} />
        )}
      </main>
      {dialog?.type === 'profile' && <ProfileForm {...f} />}
      {dialog?.type === 'passkeys' && !user.demo && (
        <PasskeyManager user={user} close={f.close} expired={() => toAccess('login', expired)} />
      )}
      {(dialog?.type === 'widgets' || widgetLink) && !user.demo && (
        <WidgetManager
          key={user.id}
          user={user}
          close={widgetLink ? home : f.close}
          expired={() => toAccess('login', expired)}
        />
      )}
      {dialog?.type === 'habit' && <HabitForm {...f} habit={dialog.habit} />}
      {dialog?.type === 'entry' && (
        <EntryForm {...f} habit={dialog.habit} entry={dialog.entry} manual={dialog.manual} />
      )}
      {dialog?.type === 'remove' && (
        <Confirm
          title="¿Eliminar registro?"
          danger
          label="Eliminar"
          close={f.close}
          action={async () => {
            await mutate('entries/' + dialog.entry.id, {}, 'DELETE')
            f.done('Registro eliminado')
          }}
        >
          El registro de <b>{formatValue(dialog.entry.value, dialog.habit)}</b> de {dialog.habit.name}{' '}
          del {dateLabel(dialog.entry.date, { day: 'numeric', month: 'long', year: 'numeric' })} se
          eliminará de tu historial. Esta acción no se puede deshacer.
        </Confirm>
      )}
      {dialog?.type === 'status' && (
        <Confirm
          title={
            dialog.status === 'paused'
              ? '¿Pausar hábito?'
              : dialog.status === 'archived'
                ? '¿Archivar hábito?'
                : '¿Activar hábito?'
          }
          close={f.close}
          label={
            dialog.status === 'active' ? 'Activar' : dialog.status === 'paused' ? 'Pausar' : 'Archivar'
          }
          action={async () => {
            await mutate(
              'habits/' + dialog.habit.id,
              { ...habitInput(dialog.habit), status: dialog.status },
              'PUT'
            )
            f.done(
              dialog.status === 'active'
                ? 'Hábito activo'
                : dialog.status === 'paused'
                  ? 'Hábito en pausa'
                  : 'Hábito archivado'
            )
          }}
        >
          <b>{dialog.habit.name}</b>{' '}
          {dialog.status === 'active'
            ? 'volverá a aparecer en los días programados.'
            : 'dejará de generar metas desde hoy. Puedes volver a activarlo en Hábitos.'}{' '}
          Tu historial se conserva.
        </Confirm>
      )}
      {toast && (
        <div role={toast.bad ? 'alert' : 'status'} className={'toast' + (toast.bad ? ' error' : '')}>
          {toast.bad ? <CircleAlert size={19} /> : <CheckCircle2 size={19} />}
          {toast.text}
          <button aria-label="Cerrar aviso" onClick={() => notify(null)}>
            <X size={17} />
          </button>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
