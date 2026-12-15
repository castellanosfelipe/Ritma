import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  Info,
  Compass,
  Eye,
  EyeOff,
  Fingerprint,
  LockKeyhole,
  Mail,
  MailCheck,
  UserRound,
} from 'lucide-react'
import { api, browserZone, errorText } from './api'
import { loginWithPasskey, passkeyError, supportsPasskeys } from './passkey'
import type { Snapshot } from './types'
import { Brand, Spinner } from './ui'
import './access.css'

export type AccessMode = 'login' | 'register' | 'forgot' | 'reset'

interface AccessProps {
  mode: AccessMode
  token?: string
  message?: string
  onSuccess: (data: Snapshot) => void
  onDemo: () => void
}

const titles = {
  login: 'Inicia sesión',
  register: 'Crea tu cuenta',
  forgot: 'Recupera tu acceso',
  reset: 'Nueva contraseña',
}
const actions = {
  login: 'Iniciar sesión',
  register: 'Crear cuenta',
  forgot: 'Enviar enlace',
  reset: 'Guardar contraseña',
}
const busyActions = {
  login: 'Iniciando sesión…',
  register: 'Creando cuenta…',
  forgot: 'Enviando enlace…',
  reset: 'Guardando…',
}

function passwordHint(screen: AccessMode) {
  if (import.meta.env.RITMA_NO_MAIL && screen === 'register')
    return 'Usa al menos 8 caracteres. Guarda tu contraseña en un lugar seguro. La recuperación por correo aún no está disponible.'
  if (screen === 'login')
    return import.meta.env.RITMA_NO_MAIL
      ? 'La recuperación por correo aún no está disponible.'
      : undefined
  return 'Usa al menos 8 caracteres.'
}

type Field = 'name' | 'email' | 'password' | 'confirmation'
type Problem = { field?: Field; text: string }

function AccessField({
  name,
  label,
  mode,
  error,
  action,
  hint,
  defaultValue,
}: {
  name: Field
  label: string
  mode: AccessMode
  error?: string
  action?: ReactNode
  hint?: string
  defaultValue?: string
}) {
  const [visible, setVisible] = useState(false)
  const secret = name === 'password' || name === 'confirmation'
  const Icon = secret ? LockKeyhole : name === 'email' ? Mail : UserRound
  const id = 'access-' + name
  return (
    <div className="access-field">
      <div className="access-label">
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      <div className="access-control">
        <Icon size={18} aria-hidden />
        <input
          required
          name={name}
          id={id}
          defaultValue={defaultValue}
          type={secret && !visible ? 'password' : name === 'email' ? 'email' : 'text'}
          autoComplete={
            secret
              ? mode === 'login'
                ? 'current-password'
                : 'new-password'
              : name === 'email' && mode === 'login'
                ? 'username'
                : name
          }
          autoCapitalize={secret || name === 'email' ? 'none' : 'words'}
          spellCheck={false}
          maxLength={secret ? 128 : name === 'email' ? 254 : 80}
          minLength={secret ? 8 : undefined}
          aria-invalid={!!error}
          aria-describedby={error || hint ? id + '-hint' : undefined}
          placeholder={name === 'email' ? 'tu@correo.com' : name === 'name' ? 'Tu nombre' : undefined}
        />
        {secret && (
          <button
            type="button"
            className="icon-btn access-eye"
            aria-label={
              (visible ? 'Ocultar ' : 'Mostrar ') +
              (name === 'confirmation' ? 'confirmación de contraseña' : 'contraseña')
            }
            aria-controls={id}
            onClick={() => setVisible((v) => !v)}
          >
            {visible ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </div>
      {error ? (
        <small className="access-error" id={id + '-hint'} role="alert">
          {error}
        </small>
      ) : (
        hint && <small id={id + '-hint'}>{hint}</small>
      )}
    </div>
  )
}

export default function Access({ mode, token, message, onSuccess, onDemo }: AccessProps) {
  const [screen, setScreen] = useState(mode)
  const [busy, setBusy] = useState<'submit' | 'demo' | 'passkey' | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [notice, setNotice] = useState(message)
  const [sent, setSent] = useState('')
  const [local, setLocal] = useState(false)
  const email = useRef('')
  const heading = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const focusHeading = useRef(false)

  useEffect(() => {
    setNotice(message)
  }, [message])
  useEffect(() => {
    if (focusHeading.current) {
      heading.current?.focus()
      focusHeading.current = false
    }
  }, [screen, sent])

  function change(next: AccessMode, feedback?: string) {
    if (screen === 'reset') {
      const url = new URL(window.location.href)
      url.searchParams.delete('reset')
      window.history.replaceState(window.history.state, '', url)
    }
    focusHeading.current = true
    setScreen(next)
    setSent('')
    setNotice(feedback)
    setProblem(null)
  }

  function fail(field: Field, text: string) {
    setProblem({ field, text })
    form.current?.querySelector<HTMLInputElement>('#access-' + field)?.focus()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const values = new FormData(event.currentTarget)
    const name = String(values.get('name') ?? '').trim()
    const address = String(values.get('email') ?? '').trim()
    const password = String(values.get('password') ?? '')
    setNotice(undefined)
    if (screen === 'register' && !name) return fail('name', 'Escribe tu nombre.')
    if (screen !== 'reset' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(address)) {
      return fail('email', 'Escribe un correo válido, como tu@correo.com.')
    }
    if (screen !== 'forgot' && (!password.trim() || password.length < 8 || password.length > 128)) {
      return fail('password', 'Usa entre 8 y 128 caracteres.')
    }
    if (screen === 'reset' && password !== values.get('confirmation')) {
      return fail('confirmation', 'Las contraseñas deben coincidir.')
    }

    setBusy('submit')
    setProblem(null)
    try {
      if (screen === 'forgot') {
        const result = await api<{ message: string; local: boolean }>('forgot', { email: address })
        setLocal(result.local)
        focusHeading.current = true
        setSent(result.message)
      } else if (screen === 'reset') {
        const result = await api<{ message: string }>('reset', { password, token })
        change('login', result.message)
      } else {
        const account = screen === 'register' ? { name, timezone: browserZone } : {}
        onSuccess(await api(screen, { email: address, password, ...account }))
      }
    } catch (error) {
      setProblem({ text: errorText(error) })
    } finally {
      setBusy(null)
    }
  }

  async function demo() {
    if (busy) return
    setBusy('demo')
    setProblem(null)
    try {
      await onDemo()
    } catch (error) {
      setProblem({ text: errorText(error) })
    } finally {
      setBusy(null)
    }
  }

  async function passkeyLogin() {
    if (busy) return
    setBusy('passkey')
    setProblem(null)
    setNotice(undefined)
    try {
      onSuccess(await loginWithPasskey())
    } catch (error) {
      setProblem({ text: passkeyError(error) })
    } finally {
      setBusy(null)
    }
  }

  const fieldError = (name: Field) => (problem?.field === name ? problem.text : undefined)
  const link = (next: AccessMode, label: ReactNode) => (
    <button className="access-link" disabled={!!busy} type="button" onClick={() => change(next)}>
      {label}
    </button>
  )

  return (
    <main className="access-page">
      <div className="access-shell">
        <header className="access-intro">
          <Brand />
          <p className="access-slogan">
            Dale tiempo <span>a tus hábitos.</span>
          </p>
          <p className="access-copy">Registra tus actividades y descubre cómo avanzas, día a día.</p>
        </header>
        <section className="access-section" aria-labelledby="access-heading">
          <div className="access-body">
            {sent && (
              <div className="access-sent">
                <MailCheck size={30} />
              </div>
            )}
            <h1 id="access-heading" ref={heading} tabIndex={-1}>
              {sent ? (local ? 'Buzón de desarrollo' : 'Revisa tu correo') : titles[screen]}
            </h1>
            <p className="access-caption">
              {sent ||
                (screen === 'login' ? (
                  <>¿Es tu primera vez? {link('register', 'Crea una cuenta')}</>
                ) : screen === 'register' ? (
                  <>¿Ya tienes una cuenta? {link('login', 'Inicia sesión')}</>
                ) : screen === 'forgot' ? (
                  'Escribe el correo de tu cuenta para recibir un enlace de recuperación.'
                ) : (
                  'Al cambiar la contraseña se cerrarán tus sesiones, se eliminarán tus llaves de acceso y se desvincularán tus widgets. Podrás volver a configurarlos desde el menú de usuario.'
                ))}
            </p>
            {sent ? (
              <div className="access-followup">
                {!local && <p>Si el mensaje no aparece, revisa la carpeta de correo no deseado.</p>}
                <button type="button" className="btn btn-primary" onClick={() => change('login')}>
                  Volver a iniciar sesión
                </button>
                {link('forgot', 'Probar con otro correo')}
              </div>
            ) : (
              <>
                {notice && (
                  <div className="access-notice" role="status">
                    <Info size={18} />
                    {notice}
                  </div>
                )}
                <form
                  key={screen}
                  noValidate
                  method="post"
                  onSubmit={submit}
                  ref={form}
                  aria-busy={!!busy}
                  onInput={(e) => {
                    const input = e.target as HTMLInputElement
                    if (input.name === 'email') email.current = input.value
                    if (problem && (!problem.field || problem.field === input.name)) setProblem(null)
                  }}
                >
                  <fieldset disabled={!!busy} className="access-fields">
                    {screen === 'register' && (
                      <AccessField mode={screen} name="name" label="Nombre" error={fieldError('name')} />
                    )}
                    {screen !== 'reset' && (
                      <AccessField
                        mode={screen}
                        name="email"
                        label="Correo electrónico"
                        defaultValue={email.current}
                        error={fieldError('email')}
                      />
                    )}
                    {screen !== 'forgot' && (
                      <AccessField
                        mode={screen}
                        name="password"
                        error={fieldError('password')}
                        label={screen === 'reset' ? 'Nueva contraseña' : 'Contraseña'}
                        hint={passwordHint(screen)}
                        action={
                          screen === 'login' &&
                          !import.meta.env.RITMA_NO_MAIL &&
                          link('forgot', '¿Olvidaste tu contraseña?')
                        }
                      />
                    )}
                    {screen === 'reset' && (
                      <AccessField
                        mode={screen}
                        name="confirmation"
                        label="Confirma tu contraseña"
                        error={fieldError('confirmation')}
                      />
                    )}
                    {problem && !problem.field && (
                      <div className="access-notice access-error" role="alert">
                        <CircleAlert size={18} />
                        {problem.text}
                      </div>
                    )}
                    <button className="btn btn-primary" type="submit">
                      {busy === 'submit' ? (
                        <>
                          <Spinner />
                          {busyActions[screen]}
                        </>
                      ) : (
                        <>
                          {actions[screen]}
                          <ArrowRight size={18} />
                        </>
                      )}
                    </button>
                  </fieldset>
                </form>
                {screen === 'login' && (
                  <>
                    <div className="access-divider" aria-hidden>
                      o
                    </div>
                    {supportsPasskeys() ? (
                      <button
                        type="button"
                        className="btn btn-secondary access-passkey"
                        disabled={!!busy}
                        onClick={passkeyLogin}
                      >
                        {busy === 'passkey' ? (
                          <>
                            <Spinner />
                            Confirma en tu dispositivo…
                          </>
                        ) : (
                          <>
                            <Fingerprint size={21} />
                            Usar llave de acceso
                          </>
                        )}
                      </button>
                    ) : (
                      <p className="small-hint">
                        Para usar una llave, abre Ritma por HTTPS en un navegador compatible con llaves
                        de acceso.
                      </p>
                    )}
                    <button
                      type="button"
                      className="access-link access-demo"
                      disabled={!!busy}
                      onClick={demo}
                    >
                      {busy === 'demo' ? (
                        <>
                          <Spinner />
                          Preparando demostración…
                        </>
                      ) : (
                        <>
                          <Compass size={18} />
                          Explorar la demostración
                        </>
                      )}
                    </button>
                  </>
                )}
                {(screen === 'forgot' || screen === 'reset') && (
                  <div className="access-back">
                    {screen === 'reset' && link('forgot', 'Solicitar un enlace nuevo')}
                    {link(
                      'login',
                      <>
                        <ArrowLeft size={16} />
                        Volver a iniciar sesión
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}
