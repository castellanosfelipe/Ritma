import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'
import { api, ApiError, errorText } from './api'

export interface Passkey {
  id: string
  name: string
  createdAt: string
}
export type KeyList = { passkeys: Passkey[] }

export function supportsPasskeys() {
  return window.isSecureContext && browserSupportsWebAuthn() && !!navigator.credentials
}

export async function loginWithPasskey() {
  const optionsJSON = await api<PublicKeyCredentialRequestOptionsJSON>('passkeys/login/options', {})
  const response = await startAuthentication({ optionsJSON })
  return api('passkeys/login/verify', { response })
}

export async function addPasskey(name: string, password: string) {
  const optionsJSON = await api<PublicKeyCredentialCreationOptionsJSON>('passkeys/register/options', {
    name,
    password,
  })
  const response = await startRegistration({ optionsJSON })
  return api<KeyList>('passkeys/register/verify', { response })
}

export function passkeyError(error: unknown, registering = false) {
  if (error instanceof ApiError) return errorText(error)
  if (error instanceof Error) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'AbortError':
        return registering
          ? 'No se completó la creación de la llave. Puedes intentarlo de nuevo.'
          : 'No se completó la verificación. Vuelve a intentarlo o usa tu contraseña.'
      case 'InvalidStateError':
        return 'Ya tienes una llave en este dispositivo. Prueba con otro dispositivo o gestor de contraseñas.'
      case 'SecurityError':
        return 'Abre Ritma directamente en su sitio web para usar una llave de acceso.'
      case 'NotSupportedError':
      case 'ConstraintError':
        return 'Este dispositivo no admite la verificación necesaria. Prueba con otro dispositivo.'
    }
  }
  return 'No pudimos usar la llave de acceso. Revisa el bloqueo de tu dispositivo e inténtalo de nuevo.'
}
