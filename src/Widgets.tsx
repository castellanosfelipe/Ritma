import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2Off,
  MonitorSmartphone,
  Plus,
  RefreshCw,
} from 'lucide-react'
import { api, ApiError } from './api'
import { Actions, Confirm, Feedback, useSaving } from './Forms'
import type { User } from './types'
import { Modal, Spinner } from './ui'
import './widgets.css'

interface Device {
  id: string
  name: string
  createdAt: string
  expiresAt: string
}

type Devices = { devices: Device[] }
type Pairing = { code: string; expiresAt: string }
type View =
  | { type: 'list' }
  | { type: 'add'; name?: string }
  | ({ type: 'code'; name: string } & Pairing)
  | { type: 'remove'; device: Device }

interface Props {
  user: User
  close: () => void
  expired: () => void
}

export function WidgetManager({ user, close, expired }: Props) {
  const [devices, setDevices] = useState<Device[] | null>(null)
  const [view, setView] = useState<View>({ type: 'list' })
  const [notice, setNotice] = useState('')
  const { busy, error, setError, run } = useSaving()
  const mounted = useRef(true)

  function show(next: View, message = '') {
    setError('')
    setNotice(message)
    setView(next)
  }

  async function request<T>(...args: Parameters<typeof api>) {
    try {
      return await api<T>(...args)
    } catch (e) {
      if (mounted.current && e instanceof ApiError && e.status === 401) expired()
      throw e
    }
  }

  function refresh() {
    run(async () => {
      const next = await request<Devices>('widgets')
      setDevices(next.devices)
      if (view.type !== 'code') return
      const linked = next.devices.some(
        (d) => d.name === view.name && !devices?.some((previous) => previous.id === d.id)
      )
      if (linked) show({ type: 'list' }, 'Dispositivo vinculado. Ya puedes añadir los widgets.')
      else if (Date.now() < Date.parse(view.expiresAt))
        setError('Aún no aparece el dispositivo. Ingresa el código en la app y comprueba de nuevo.')
    })
  }

  useEffect(() => {
    mounted.current = true
    refresh()
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (view.type !== 'code') return
    const timeout = window.setTimeout(
      () => {
        show({ type: 'list' }, 'El código caducó. Si aún no vinculaste el dispositivo, genera otro.')
        refresh()
      },
      Date.parse(view.expiresAt) - Date.now()
    )
    return () => window.clearTimeout(timeout)
  }, [view])

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim()
    if (!name) return setError('Escribe un nombre para identificar tu dispositivo.')
    run(async () => {
      const pairing = await request<Pairing>('widgets', { name })
      show({ type: 'code', name, ...pairing })
    })
  }

  if (view.type === 'remove') {
    const device = view.device
    return (
      <Confirm
        title="¿Desvincular dispositivo?"
        label="Desvincular"
        danger
        close={() => show({ type: 'list' })}
        action={async () => {
          const next = await request<Devices>('widgets/' + encodeURIComponent(device.id), {}, 'DELETE')
          setDevices(next.devices)
          show({ type: 'list' }, 'Dispositivo desvinculado.')
        }}
      >
        <strong>{device.name}</strong> dejará de recibir tu progreso. Es posible que los widgets muestren
        los últimos datos hasta su próxima actualización.
      </Confirm>
    )
  }

  if (view.type === 'add')
    return (
      <Modal key="add" title="Vincular dispositivo" onClose={close} busy={busy}>
        <form className="form-stack widget-manager" onSubmit={generate} method="post" aria-busy={busy}>
          <p>
            El dispositivo podrá consultar tus hábitos de hoy y el progreso de los últimos siete días
            durante 90 días. Puedes desvincularlo en cualquier momento.
          </p>
          <label>
            Nombre del dispositivo
            <input
              name="name"
              autoComplete="off"
              placeholder="Mi iPhone"
              defaultValue={view.name}
              required
              maxLength={60}
              disabled={busy}
            />
          </label>
          <p className="small-hint">
            El código es de un solo uso, dura 10 minutos y reemplaza cualquier código pendiente.
          </p>
          <Feedback text={error} />
          <Actions label="Generar código" busy={busy} cancel={() => show({ type: 'list' })} />
        </form>
      </Modal>
    )

  if (view.type === 'code')
    return (
      <Modal key="code" title="Código de vinculación" onClose={close} busy={busy}>
        <div className="form-stack widget-manager">
          <p>
            En la app de Ritma de <strong>{view.name}</strong>, ingresa este código y pulsa{' '}
            <strong>Vincular dispositivo</strong>. No lo compartas.
          </p>
          <div className="widget-code">
            <code dir="ltr">{view.code.match(/.{4}/g)?.join(' ')}</code>
            <button
              className="btn btn-secondary"
              onClick={async () => {
                setError('')
                try {
                  await navigator.clipboard.writeText(view.code)
                  setNotice('Código copiado.')
                } catch {
                  setError('Selecciona el código para copiarlo o escríbelo en la app.')
                }
              }}
            >
              <Copy size={17} aria-hidden /> Copiar código
            </button>
          </div>
          <p className="small-hint">
            Válido una sola vez hasta las{' '}
            <time dateTime={view.expiresAt}>
              {new Date(view.expiresAt).toLocaleTimeString('es-CO', { hourCycle: 'h23' })}
            </time>{' '}
            (hora local).
          </p>
          <span role="status" className="widget-notice">
            {notice}
          </span>
          <Feedback text={error} />
          <button className="btn btn-primary" disabled={busy} onClick={refresh}>
            {busy && <Spinner />} Ya lo vinculé
          </button>
          <button
            className="text-action"
            disabled={busy}
            onClick={() => show({ type: 'add', name: view.name })}
          >
            Generar otro código
          </button>
        </div>
      </Modal>
    )

  return (
    <Modal key="list" title="Widgets" onClose={close}>
      <div className="form-stack widget-manager">
        <div className="widget-intro">
          <MonitorSmartphone size={28} aria-hidden />
          <div>
            <strong>Tu progreso en iPhone y Mac</strong>
            <p>Los widgets «Hoy» y «Últimos 7 días» muestran tu progreso en modo de solo lectura.</p>
          </div>
        </div>
        <div>
          <p>Necesitas la app de Ritma en el dispositivo que vas a vincular.</p>
          <a
            className="text-action"
            href="https://github.com/castellanosfelipe/Ritma/tree/main/apple"
            target="_blank"
            rel="noopener noreferrer"
          >
            Cómo instalar la app <ExternalLink size={15} aria-hidden />
          </a>
        </div>
        {notice && (
          <p className="widget-notice" role="status">
            <CheckCircle2 size={18} aria-hidden />
            {notice}
          </p>
        )}
        <Feedback text={error} />
        {devices === null ? (
          error ? (
            <button className="btn btn-secondary" onClick={refresh}>
              Reintentar
            </button>
          ) : (
            <p className="loading" role="status">
              <Spinner /> Cargando dispositivos…
            </p>
          )
        ) : (
          <>
            <div>
              <div className="widget-devices">
                <strong>Dispositivos vinculados ({devices.length})</strong>
                <button
                  className="icon-btn"
                  title="Actualizar dispositivos"
                  aria-label="Actualizar dispositivos"
                  onClick={() => {
                    setNotice('')
                    refresh()
                  }}
                  disabled={busy}
                >
                  <RefreshCw size={17} className={busy ? 'spin' : ''} />
                </button>
              </div>
              <ul className="widget-list">
                {devices.map((device) => (
                  <li key={device.id}>
                    <div>
                      <strong>{device.name}</strong>
                      <time dateTime={device.expiresAt} className="small-hint">
                        Vence el{' '}
                        {new Date(device.expiresAt).toLocaleDateString('es-CO', {
                          dateStyle: 'long',
                          timeZone: user.timezone,
                        })}
                      </time>
                    </div>
                    <button
                      className="icon-btn"
                      title="Desvincular"
                      aria-label={'Desvincular ' + device.name}
                      onClick={() => show({ type: 'remove', device })}
                      disabled={busy}
                    >
                      <Link2Off size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            {devices.length >= 10 ? (
              <p className="small-hint">Desvincula un dispositivo antes de añadir otro.</p>
            ) : (
              <button className="btn btn-primary" onClick={() => show({ type: 'add' })} disabled={busy}>
                <Plus size={18} aria-hidden /> Vincular dispositivo
              </button>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
