import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import session from 'express-session'

export const digest = (token) => createHash('sha256').update(token).digest('hex')

export function openDatabase(filename) {
  const db = new DatabaseSync(filename)
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, hash TEXT,
      timezone TEXT NOT NULL, demo INTEGER NOT NULL DEFAULT 0,
      theme TEXT NOT NULL DEFAULT 'light', epoch INTEGER NOT NULL DEFAULT 0,
      CHECK(demo = 1 OR hash IS NOT NULL)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      key TEXT PRIMARY KEY, owner TEXT REFERENCES users(id) ON DELETE CASCADE,
      payload TEXT NOT NULL, expires INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner);
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
    CREATE TABLE IF NOT EXISTS resets (
      key TEXT PRIMARY KEY, owner TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      expires INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS passkeys (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      credential_id TEXT UNIQUE NOT NULL, public_key TEXT NOT NULL, counter INTEGER NOT NULL,
      device_type TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS passkeys_owner ON passkeys(owner);
    CREATE TABLE IF NOT EXISTS passkey_challenges (
      session_key TEXT NOT NULL REFERENCES sessions(key) ON DELETE CASCADE,
      purpose TEXT NOT NULL, origin TEXT NOT NULL, challenge TEXT NOT NULL, expires INTEGER NOT NULL,
      owner TEXT REFERENCES users(id) ON DELETE CASCADE, epoch INTEGER, name TEXT,
      PRIMARY KEY(session_key, purpose)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS passkey_challenges_expiry ON passkey_challenges(expires);

    CREATE TABLE IF NOT EXISTS widgets (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, key TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL, linked_at TEXT
    ) STRICT;
    CREATE INDEX IF NOT EXISTS widgets_owner ON widgets(owner);

    -- The schedule versions live together with the habit they belong to.
    CREATE TABLE IF NOT EXISTS habits (
      owner TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL, id TEXT NOT NULL,
      body TEXT NOT NULL CHECK(json_valid(body)), PRIMARY KEY(owner, id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS entries (
      owner TEXT NOT NULL, id TEXT NOT NULL, habitId TEXT NOT NULL, date TEXT NOT NULL,
      value REAL NOT NULL CHECK(value > 0), note TEXT NOT NULL, createdAt TEXT NOT NULL,
      PRIMARY KEY(owner, id), FOREIGN KEY(owner, habitId) REFERENCES habits(owner, id) ON DELETE CASCADE
    ) STRICT;
    CREATE INDEX IF NOT EXISTS habit_entries ON entries(owner, habitId, date);
    CREATE TABLE IF NOT EXISTS timers (
      owner TEXT PRIMARY KEY, id TEXT NOT NULL, habitId TEXT NOT NULL,
      startedAt INTEGER, elapsed INTEGER NOT NULL, date TEXT NOT NULL,
      FOREIGN KEY(owner, habitId) REFERENCES habits(owner, id) ON DELETE CASCADE
    ) STRICT;
  `)
  // Una transacción puede ceder el control al hacer await. Nadie más debe usar
  // la conexión SQLite hasta que esa transacción termine, incluso si falla.
  let pending
  function schedule(operation) {
    const result = pending ? pending.then(operation) : operation()
    if (result instanceof Promise) {
      const release = () => {
        if (pending === tail) pending = undefined
      }
      const tail = result.then(release, release)
      pending = tail
    }
    return result
  }
  return {
    prepare(sql) {
      const stmt = db.prepare(sql)
      return {
        get: (...args) => schedule(() => stmt.get(...args)),
        all: (...args) => schedule(() => stmt.all(...args)),
        run: (...args) => schedule(() => stmt.run(...args)),
      }
    },
    transaction(operation) {
      return schedule(async () => {
        db.exec('BEGIN IMMEDIATE')
        try {
          const result = await operation(db)
          db.exec('COMMIT')
          return result
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
      })
    },
    close: () => schedule(() => db.close()),
  }
}

export function transaction(db, operation, owner) {
  return db.transaction(operation, owner)
}

export async function findUser(db, id) {
  const row = await db
    .prepare('SELECT id, name, email, theme, timezone, demo, epoch FROM users WHERE id = ?')
    .get(id)
  if (row) row.demo = Boolean(row.demo)
  return row
}

export async function getTimer(db, owner) {
  const timer = await db
    .prepare(
      'SELECT id, habitId AS "habitId", startedAt AS "startedAt", elapsed, date FROM timers WHERE owner = ?'
    )
    .get(owner)
  if (!timer) return null
  // PostgreSQL devuelve sus enteros de 64 bits como cadenas.
  if (timer.startedAt != null) timer.startedAt = Number(timer.startedAt)
  timer.elapsed = Number(timer.elapsed)
  return timer
}

export async function snapshot(db, owner) {
  // PostgreSQL usa una sola consulta. En SQLite las lecturas comparten
  // la transacción de la escritura, o abren una si solo se solicita el estado.
  if (db.snapshot) return db.snapshot(owner)
  if (db.transaction) return transaction(db, (tx) => snapshot(tx, owner))
  const { epoch, ...user } = await findUser(db, owner)
  const rows = await db.prepare('SELECT body FROM habits WHERE owner = ? ORDER BY rowid').all(owner)
  const habits = rows.map((row) => JSON.parse(row.body))
  const entries = await db
    .prepare(
      `SELECT id, habitId, date, value, note, createdAt
    FROM entries WHERE owner = ? ORDER BY date DESC, createdAt DESC, rowid DESC`
    )
    .all(owner)
  return { user, habits, entries, timer: await getTimer(db, owner) }
}

export const sessionDuration = 30 * 24 * 60 * 60 * 1000

// express-session stores only the Passport identifier and cookie settings.
export class SessionStore extends session.Store {
  constructor(db) {
    super()
    this.db = db
  }
  async get(sid, done) {
    let result
    try {
      const row = await this.db
        .prepare('SELECT payload FROM sessions WHERE key = ? AND expires > ?')
        .get(digest(sid), Date.now())
      result = row ? JSON.parse(row.payload) : null
    } catch (error) {
      return done(error)
    }
    done(null, result)
  }
  async set(sid, data, done) {
    try {
      await this.db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now())
      await this.db
        .prepare(
          `INSERT INTO sessions (key, owner, payload, expires) VALUES (?, ?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET owner = excluded.owner, payload = excluded.payload,
          expires = excluded.expires`
        )
        .run(digest(sid), data.passport?.user?.id ?? null, JSON.stringify(data), +data.cookie.expires)
    } catch (error) {
      return done(error)
    }
    done()
  }
  async destroy(sid, done) {
    try {
      await this.db.prepare('DELETE FROM sessions WHERE key = ?').run(digest(sid))
    } catch (error) {
      return done(error)
    }
    done()
  }
}
