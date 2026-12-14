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
  return db
}

// All operations passed here are synchronous, so transactions never straddle a request.
export function transaction(db, operation) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = operation()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function findUser(db, id) {
  const row = db
    .prepare('SELECT id, name, email, theme, timezone, demo, epoch FROM users WHERE id = ?')
    .get(id)
  if (row) row.demo = Boolean(row.demo)
  return row
}

export const getTimer = (db, owner) =>
  db.prepare('SELECT id, habitId, startedAt, elapsed, date FROM timers WHERE owner = ?').get(owner) ??
  null

export function snapshot(db, owner) {
  const { epoch, ...user } = findUser(db, owner)
  const habits = db
    .prepare('SELECT body FROM habits WHERE owner = ? ORDER BY rowid')
    .all(owner)
    .map((row) => JSON.parse(row.body))
  const entries = db
    .prepare(
      `SELECT id, habitId, date, value, note, createdAt
    FROM entries WHERE owner = ? ORDER BY date DESC, createdAt DESC, rowid DESC`
    )
    .all(owner)
  return { user, habits, entries, timer: getTimer(db, owner) }
}

export const sessionDuration = 30 * 24 * 60 * 60 * 1000

// express-session stores only the Passport identifier and cookie settings.
export class SessionStore extends session.Store {
  constructor(db) {
    super()
    this.db = db
  }
  get(sid, done) {
    let result
    try {
      const row = this.db
        .prepare('SELECT payload FROM sessions WHERE key = ? AND expires > ?')
        .get(digest(sid), Date.now())
      result = row ? JSON.parse(row.payload) : null
    } catch (error) {
      return done(error)
    }
    done(null, result)
  }
  set(sid, data, done) {
    try {
      this.db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now())
      this.db
        .prepare('INSERT OR REPLACE INTO sessions (key, owner, payload, expires) VALUES (?, ?, ?, ?)')
        .run(digest(sid), data.passport?.user?.id ?? null, JSON.stringify(data), +data.cookie.expires)
    } catch (error) {
      return done(error)
    }
    done()
  }
  destroy(sid, done) {
    try {
      this.db.prepare('DELETE FROM sessions WHERE key = ?').run(digest(sid))
    } catch (error) {
      return done(error)
    }
    done()
  }
}
