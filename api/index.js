import { attachDatabasePool, waitUntil } from '@vercel/functions'
import { createApp } from '../server/app.mjs'
import { resetMailer } from '../server/mail.mjs'
import { openPostgres } from '../server/postgres.mjs'

async function start() {
  const env = process.env
  const connection = env.DATABASE_URL || env.POSTGRES_URL
  const secret = env.SESSION_SECRET?.trim()
  const host = env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL
  if (!connection || !secret || secret.length < 32 || (!env.APP_URL && !host)) {
    throw new Error('Configuración incompleta del servidor')
  }
  const url = new URL(env.APP_URL || 'https://' + host)
  if (url.protocol !== 'https:') throw new Error('Se requiere HTTPS')
  const mailer = resetMailer({ ...env, NODE_ENV: 'production' })
  const db = await openPostgres(connection)
  attachDatabasePool(db.pool)
  return createApp({
    db,
    secret,
    baseUrl: url.origin,
    mailer,
    defer: waitUntil,
    trustProxy: 1,
    webRoot: false,
  })
}

// Las solicitudes simultáneas comparten el arranque y el grupo de conexiones.
let startup
export default async function handler(req, res) {
  startup ??= start().catch((error) => {
    startup = undefined
    console.error('No se pudo iniciar Ritma', error.code ?? error.name)
    return null
  })
  const app = await startup
  if (app) return app(req, res)
  res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify({ error: 'Ritma no está disponible en este momento. Inténtalo de nuevo.' }))
}
