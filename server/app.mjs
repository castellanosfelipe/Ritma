import express from 'express'
import helmet from 'helmet'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { authRoutes } from './auth.mjs'
import { dataRoutes } from './data.mjs'
import { PublicError, requireValue } from './validation.mjs'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))

export function createApp({
  db,
  secret,
  baseUrl,
  mailer,
  defer,
  trustProxy = false,
  development = false,
  webRoot = dist,
}) {
  const app = express()
  if (trustProxy) app.set('trust proxy', trustProxy === true ? 'loopback' : trustProxy)
  const secure = baseUrl.startsWith('https://')
  const origins = new Set([baseUrl])
  if (development && !secure) {
    origins.add('http://127.0.0.1:5173')
    origins.add('http://localhost:5173')
  }
  app.use(
    helmet({
      referrerPolicy: { policy: 'no-referrer' },
      strictTransportSecurity: secure,
      contentSecurityPolicy: {
        directives: { 'upgrade-insecure-requests': secure ? [] : null, 'frame-ancestors': ["'none'"] },
      },
    })
  )

  const api = express.Router()
  api.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    const origin = req.get('Origin')
    const sameHost = req.protocol + '://' + req.get('Host')
    requireValue(
      req.get('Sec-Fetch-Site') !== 'cross-site' &&
        (!origin || origins.has(origin) || origin === sameHost),
      'Origen de solicitud no permitido.',
      403
    )
    if (req.headers['transfer-encoding'] || Number(req.headers['content-length']) > 0) {
      requireValue(req.is('application/json'), 'Se esperaba una solicitud JSON.', 415)
    }
    next()
  })
  api.use(express.json({ limit: '24kb' }))
  api.use((req, res, next) => {
    req.body ??= {}
    requireValue(!Array.isArray(req.body), 'Revisa los campos enviados.')
    next()
  })
  authRoutes(api, db, { secret, secure, mailer, baseUrl, development, defer })
  dataRoutes(api, db)
  api.use((req, res) => res.status(404).json({ error: 'No encontramos esta acción.' }))
  app.use('/api', api)
  if (webRoot) {
    app.use(express.static(webRoot, { index: false, redirect: false }))
    app.get('/{*path}', (req, res) => {
      res.set('Cache-Control', 'no-cache')
      res.sendFile(join(webRoot, 'index.html'))
    })
  }

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    if (error instanceof PublicError) return res.status(error.status).json({ error: error.message })
    if (error.status >= 400 && error.status < 500) {
      return res
        .status(error.status)
        .json({ error: 'No pudimos leer la solicitud. Revisa los datos enviados.' })
    }
    // Never include request bodies, headers or reset URLs in diagnostics.
    console.error('Error en Ritma', error.code ?? error.name)
    res.status(500).json({ error: 'No pudimos completar la operación. Vuelve a intentarlo.' })
  })
  return app
}
