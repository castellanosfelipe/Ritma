import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import nodemailer from 'nodemailer'

const subject = 'Cambia tu contraseña de Ritma'
const expiry = 'El enlace funciona una sola vez y caduca en 30 minutos.'
const warning =
  'Al cambiar tu contraseña se cerrarán tus sesiones, se anularán tus llaves de acceso y se desvincularán tus widgets. Podrás volver a configurarlos al iniciar sesión.'
const ignore = 'Si no solicitaste este cambio, ignora el mensaje. Tu contraseña seguirá igual.'

const message = (url) =>
  [
    'Hola,',
    '',
    'Para elegir una nueva contraseña de Ritma, abre este enlace.',
    url,
    '',
    expiry,
    warning,
    '',
    ignore,
    '',
    'Ritma',
  ].join('\n')

function htmlMessage(url) {
  const href = new URL(url).href.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
  return `<!doctype html>
<html lang="es"><body style="margin:0;padding:28px 14px;background:#f6f5fb;color:#292439;font:16px/1.55 Arial,sans-serif">
  <div style="max-width:480px;margin:auto;padding:32px;background:#fff;border:1px solid #e8e4ef;border-radius:18px">
    <strong style="color:#6941d7;font-size:21px">Ritma</strong>
    <h1 style="font-size:24px;line-height:1.25;margin:24px 0 12px">Cambia tu contraseña</h1>
    <p style="margin:0 0 22px">Recibimos una solicitud para recuperar el acceso a tu cuenta. ${expiry}</p>
    <a href="${href}" style="display:inline-block;background:#6641cf;border-radius:10px;color:white;padding:12px 20px;font-weight:bold;text-decoration:none">Elegir nueva contraseña</a>
    <p style="margin:24px 0 12px">${warning}</p>
    <p style="margin:0;color:#615c70;font-size:14px">${ignore}</p>
    <div style="border-top:1px solid #ede9f4;margin-top:24px;padding-top:16px;font-size:13px;color:#615c70">
      Si el botón no funciona, copia este enlace en tu navegador.<br>
      <a style="color:#5939b5;word-break:break-all" href="${href}">${href}</a>
    </div>
  </div>
</body></html>`
}

export function resetMailer(config, directory) {
  if (config.SMTP_HOST) {
    const port = Number(config.SMTP_PORT || 587)
    const transport = nodemailer.createTransport({
      host: config.SMTP_HOST,
      port,
      secure: port === 465 || port === 2465,
      requireTLS: port !== 465 && port !== 2465,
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
          html: htmlMessage(url),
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
