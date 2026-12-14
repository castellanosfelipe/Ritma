import { useEffect, useState, type FormEvent } from 'react'
import { CheckCircle2, Fingerprint, KeyRound, Plus, Trash2 } from 'lucide-react'
import { api, ApiError, errorText } from './api'
import { Actions, Feedback } from './Forms'
import { addPasskey, passkeyError, supportsPasskeys, type KeyList, type Passkey } from './passkey'
import type { User } from './types'
import { Modal, Spinner } from './ui'
import './passkeys.css'

interface Props {
  user: User
  close: () => void
  expired: () => void
}

export function PasskeyManager({ user, close, expired }: Props) {
  const [keys, setKeys] = useState<Passkey[] | null>(null)
  const [retry, setRetry] = useState(0)
  const [view, setView] = useState<'list' | 'add' | Passkey>('list')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    api<KeyList>('passkeys').then(
      (data) => {
        if (active) setKeys(data.passkeys)
      },
      (e) => {
        if (!active) return
        if (e instanceof ApiError && e.status === 401) expired()
        else setError(errorText(e))
      }
    )
    return () => {
      active = false
    }
  }, [retry])

  function show(next: typeof view, message = '') {
    setError('')
    setNotice(message)
    setView(next)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || view === 'list') return
    const fields = new FormData(event.currentTarget)
    const name = String(fields.get('name') ?? '').trim()
    const password = String(fields.get('password') ?? '')
    if (view === 'add' && !name) return setError('Dale un nombre a tu llave de acceso.')
    setBusy(true)
    setError('')
    try {
      const result =
        view === 'add'
          ? await addPasskey(name, password)
          : await api<KeyList>('passkeys/' + encodeURIComponent(view.id), { password }, 'DELETE')
      setKeys(result.passkeys)
      show(
        'list',
        view === 'add' ? 'Ya puedes iniciar sesión con tu llave.' : 'Se eliminó la llave de tu cuenta.'
      )
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) expired()
      else setError(view === 'add' ? passkeyError(e, true) : errorText(e))
    } finally {
      setBusy(false)
    }
  }

  if (view !== 'list') {
    const adding = view === 'add'
    return (
      <Modal key="edit" title={adding ? 'Añadir llave' : 'Eliminar llave'} onClose={close} busy={busy}>
        <form className="form-stack passkey-form" method="post" onSubmit={submit} aria-busy={busy}>
          {adding ? (
            <>
              <p className="muted">
                Confirma tu contraseña de Ritma y sigue los pasos que te muestre tu dispositivo.
              </p>
              <label>
                Nombre de la llave
                <input
                  name="name"
                  autoComplete="off"
                  maxLength={60}
                  required
                  placeholder="Mi portátil"
                  disabled={busy}
                />
              </label>
            </>
          ) : (
            <p className="confirm-info">
              ¿Quieres eliminar <strong>«{view.name}»</strong>? Dejará de funcionar en Ritma en todos los
              dispositivos donde esté sincronizada. Podrás seguir usando tu contraseña.
            </p>
          )}
          <input type="hidden" name="username" autoComplete="username" value={user.email} />
          <label>
            Contraseña de Ritma
            <input
              type="password"
              name="password"
              required
              maxLength={128}
              autoComplete="current-password"
              disabled={busy}
            />
          </label>
          <Feedback text={error} />
          <Actions
            label={adding ? 'Crear llave' : 'Eliminar llave'}
            busy={busy}
            cancel={() => show('list')}
            danger={!adding}
          />
        </form>
      </Modal>
    )
  }

  return (
    <Modal key="list" title="Llaves de acceso" onClose={close}>
      <div className="form-stack passkey-manager">
        <div className="passkey-info">
          <Fingerprint size={27} aria-hidden />
          <p>
            Una llave de acceso (passkey) te permite entrar con tu huella, rostro o PIN. Ritma no recibe
            tus datos biométricos.
          </p>
        </div>
        {notice && (
          <p className="passkey-notice" role="status">
            <CheckCircle2 size={18} aria-hidden />
            {notice}
          </p>
        )}
        {keys === null ? (
          error ? (
            <>
              <Feedback text={error} />
              <button
                className="btn btn-secondary"
                onClick={() => {
                  setError('')
                  setRetry((n) => n + 1)
                }}
              >
                Reintentar
              </button>
            </>
          ) : (
            <p className="loading" role="status">
              <Spinner /> Cargando llaves…
            </p>
          )
        ) : (
          <>
            {keys.length ? (
              <ul className="passkey-list" aria-label="Llaves registradas">
                {keys.map((key) => (
                  <li key={key.id}>
                    <KeyRound size={18} aria-hidden />
                    <div>
                      <strong>{key.name}</strong>
                      <time dateTime={key.createdAt} className="small-hint">
                        Creada el{' '}
                        {new Date(key.createdAt).toLocaleDateString('es-CO', {
                          dateStyle: 'long',
                          timeZone: user.timezone,
                        })}
                      </time>
                    </div>
                    <button
                      className="icon-btn"
                      aria-label={'Eliminar llave ' + key.name}
                      title="Eliminar llave"
                      onClick={() => show(key)}
                    >
                      <Trash2 size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">Todavía no tienes llaves de acceso.</p>
            )}
            {!supportsPasskeys() ? (
              <p className="small-hint">
                Para crear una llave, abre Ritma por HTTPS en un navegador compatible con llaves de
                acceso.
              </p>
            ) : keys.length >= 10 ? (
              <p className="small-hint">Tienes 10 llaves. Elimina una para añadir otra.</p>
            ) : (
              <button className="btn btn-primary" onClick={() => show('add')}>
                <Plus size={18} />
                Añadir llave de acceso
              </button>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
