import type { Snapshot } from './types'

export const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
export class ApiError extends Error {
  status: number
  constructor(message: string, status = 0) {
    super(message)
    this.status = status
  }
}
export async function api<T = Snapshot>(
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST'
) {
  let response
  try {
    response = await fetch('/api/' + path, {
      method,
      credentials: 'same-origin',
      signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('No pudimos conectar con Ritma. Revisa tu conexión y vuelve a intentarlo.')
  }
  const json = await response.json().catch(() => null)
  if (!response.ok || !json)
    throw new ApiError(
      json?.error || 'No se pudo completar la solicitud. Vuelve a intentarlo.',
      response.status
    )
  return json as T
}
export function errorText(e: unknown) {
  return e instanceof ApiError ? e.message : 'Ocurrió un error. Inténtalo de nuevo.'
}
