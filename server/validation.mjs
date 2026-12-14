export class PublicError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

export function requireValue(valid, message, status) {
  if (!valid) throw new PublicError(message, status)
}

export function text(value, field, max, optional = false) {
  if (optional && value == null) return ''
  requireValue(typeof value === 'string' && !value.includes('\u0000'), 'Revisa ' + field + '.')
  const result = value.trim()
  requireValue(optional || result, 'Completa ' + field + '.')
  requireValue(result.length <= max, 'Usa hasta ' + max + ' caracteres en ' + field + '.')
  return result
}

export function choice(value, options, field) {
  requireValue(options.includes(value), 'Elige una opción válida para ' + field + '.')
  return value
}

export function positive(value) {
  requireValue(
    Number.isFinite(value) && value > 0 && value <= 1_000_000,
    'Escribe un número mayor que cero y de hasta 1.000.000.'
  )
  return value
}

export function validateDate(value) {
  const message = 'Selecciona una fecha válida a partir de 1900.'
  requireValue(
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '1900-01-01',
    message
  )
  const date = new Date(value + 'T00:00:00Z')
  requireValue(Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value, message)
  return value
}

export function today(timeZone, now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function timezone(value = 'UTC') {
  const zone = text(value, 'la zona horaria', 80)
  try {
    today(zone)
  } catch {
    throw new PublicError('Elige una zona horaria válida.')
  }
  return zone
}

export function email(value) {
  const address = text(value, 'el correo electrónico', 254).toLowerCase()
  requireValue(
    /^[^\s<>@,;:"\\]+@[^\s<>@,;:"\\]+\.[^\s<>@,;:"\\]+$/u.test(address) &&
      !/[\u0000-\u001f\u007f]/.test(address),
    'Escribe un correo electrónico válido.'
  )
  return address
}

export function password(value) {
  requireValue(
    typeof value === 'string' && value.length >= 8 && value.length <= 128 && value.trim(),
    'Usa entre 8 y 128 caracteres para la contraseña.'
  )
  return value
}
