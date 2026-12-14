import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import nodemailer from 'nodemailer'

const subject = 'Cambia tu contraseña de Ritma'

const message = (url) =>
  [
    'Hola,',
    '',
    'Usa este enlace para cambiar tu contraseña de Ritma durante los próximos 30 minutos.',
    url,
    '',
    'Si tú no solicitaste este cambio, puedes ignorar el mensaje. Tu contraseña seguirá igual.',
    '',
    'Ritma',
  ].join('\n')

export function resetMailer(config, directory) {
  if (config.SMTP_HOST) {
    const port = Number(config.SMTP_PORT || 587)
    const transport = nodemailer.createTransport({
      host: config.SMTP_HOST,
      port,
      secure: port === 465,
      requireTLS: port !== 465,
      auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASS } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    })
    return {
      local: false,
      send: (to, url) =>
        transport.sendMail({
          from: config.SMTP_FROM || config.SMTP_USER,
          to: { address: to },
          subject,
          text: message(url),
        }),
    }
  }
  if (config.NODE_ENV === 'production') return null
  // Local development only. The directory is private to this OS user and outside the website.
  const inbox = join(directory, 'correos')
  return {
    local: true,
    async send(to, url) {
      await mkdir(inbox, { recursive: true, mode: 0o700 })
      const body = ['Para ' + to, subject, '', message(url)].join('\n')
      await writeFile(join(inbox, Date.now() + '-' + randomUUID() + '.txt'), body, {
        flag: 'wx',
        mode: 0o600,
      })
    },
  }
}
