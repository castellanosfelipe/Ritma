import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { openDatabase } from './database.mjs'
import { createApp } from './app.mjs'
import { resetMailer } from './mail.mjs'

const envPath = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(envPath)) process.loadEnvFile(envPath)
const env = process.env
const host = '127.0.0.1'
const port = Number(env.PORT || 4173)
const baseUrl = new URL(env.APP_URL || 'http://' + host + ':' + port).origin
const directory = resolve(
  env.RITMA_DATA_DIR || (env.LOCALAPPDATA ? join(env.LOCALAPPDATA, 'Ritma') : join(homedir(), '.ritma'))
)
mkdirSync(directory, { recursive: true, mode: 0o700 })

const keyFile = join(directory, 'session.key')
if (!existsSync(keyFile)) {
  writeFileSync(keyFile, randomBytes(48).toString('hex'), { flag: 'wx', mode: 0o600 })
}
const secret = readFileSync(keyFile, 'utf8').trim()
if (secret.length < 32) throw new Error('No se pudo leer la clave de sesión de Ritma.')
const db = openDatabase(join(directory, 'ritma.sqlite'))
const mailer = resetMailer(env, directory)
const app = createApp({
  db,
  secret,
  baseUrl,
  mailer,
  trustProxy: env.TRUST_PROXY === '1',
  development: env.NODE_ENV !== 'production',
})
const server = app.listen(port, host, () => {
  console.log('Ritma disponible en ' + baseUrl)
  if (!env.SMTP_HOST) {
    console.warn(
      mailer
        ? 'Correo de desarrollo en ' + join(directory, 'correos')
        : 'Configura SMTP para activar la recuperación de contraseña.'
    )
  }
})
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => server.close(() => db.close()))
}
