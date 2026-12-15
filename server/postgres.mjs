import { Pool } from 'pg'

// Una única consulta por arranque. El bloqueo impide que dos instancias
// creen las mismas tablas a la vez. No depende del estado de la conexión.
const schema = `
  BEGIN;
  SELECT pg_advisory_xact_lock(hashtext('ritma'), 1);
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, hash TEXT,
    timezone TEXT NOT NULL, demo INTEGER NOT NULL DEFAULT 0,
    theme TEXT NOT NULL DEFAULT 'light', epoch INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK(demo = 1 OR hash IS NOT NULL)
  );
  CREATE INDEX IF NOT EXISTS demo_age ON users(created_at) WHERE demo = 1;
  CREATE TABLE IF NOT EXISTS sessions (
    key TEXT PRIMARY KEY, owner TEXT REFERENCES users(id) ON DELETE CASCADE,
    payload TEXT NOT NULL, expires BIGINT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner);
  CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
  CREATE TABLE IF NOT EXISTS resets (
    key TEXT PRIMARY KEY, owner TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    expires BIGINT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS passkeys (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    credential_id TEXT UNIQUE NOT NULL, public_key TEXT NOT NULL, counter BIGINT NOT NULL,
    device_type TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS passkeys_owner ON passkeys(owner);
  CREATE TABLE IF NOT EXISTS passkey_challenges (
    session_key TEXT NOT NULL REFERENCES sessions(key) ON DELETE CASCADE,
    purpose TEXT NOT NULL, origin TEXT NOT NULL, challenge TEXT NOT NULL, expires BIGINT NOT NULL,
    owner TEXT REFERENCES users(id) ON DELETE CASCADE, epoch INTEGER, name TEXT,
    PRIMARY KEY(session_key, purpose)
  );
  CREATE INDEX IF NOT EXISTS passkey_challenges_expiry ON passkey_challenges(expires);
  CREATE TABLE IF NOT EXISTS widgets (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL, key TEXT UNIQUE NOT NULL, expires BIGINT NOT NULL, linked_at TEXT
  );
  CREATE INDEX IF NOT EXISTS widgets_owner ON widgets(owner);
  CREATE TABLE IF NOT EXISTS habits (
    owner TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL, id TEXT NOT NULL,
    body TEXT NOT NULL CHECK(json_typeof(body::json) = 'object'), PRIMARY KEY(owner, id),
    rowid BIGINT GENERATED ALWAYS AS IDENTITY
  );
  CREATE TABLE IF NOT EXISTS entries (
    owner TEXT NOT NULL, id TEXT NOT NULL, habitId TEXT NOT NULL, date TEXT NOT NULL,
    value DOUBLE PRECISION NOT NULL CHECK(value > 0), note TEXT NOT NULL, createdAt TEXT NOT NULL,
    rowid BIGINT GENERATED ALWAYS AS IDENTITY,
    PRIMARY KEY(owner, id), FOREIGN KEY(owner, habitId) REFERENCES habits(owner, id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS habit_entries ON entries(owner, habitId, date);
  CREATE TABLE IF NOT EXISTS timers (
    owner TEXT PRIMARY KEY, id TEXT NOT NULL, habitId TEXT NOT NULL,
    startedAt BIGINT, elapsed BIGINT NOT NULL, date TEXT NOT NULL,
    FOREIGN KEY(owner, habitId) REFERENCES habits(owner, id) ON DELETE CASCADE
  );
  -- Solo la API con el rol propietario accede a las tablas. No se conceden
  -- políticas a clientes directos, incluidos los de la API de datos de Neon.
  DO $$
  DECLARE target regclass;
  BEGIN
    FOR target IN
      SELECT oid FROM pg_class WHERE relnamespace = current_schema()::regnamespace
        AND relname IN ('users', 'sessions', 'resets', 'passkeys', 'passkey_challenges',
          'widgets', 'habits', 'entries', 'timers')
        AND NOT relrowsecurity
    LOOP
      EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', target);
    END LOOP;
  END $$;
  DELETE FROM users WHERE id IN (
    SELECT id FROM users WHERE demo = 1 AND created_at < CURRENT_TIMESTAMP - INTERVAL '30 days'
      AND NOT EXISTS (SELECT 1 FROM sessions WHERE owner = users.id
        AND expires > EXTRACT(EPOCH FROM CURRENT_TIMESTAMP) * 1000)
    ORDER BY created_at LIMIT 50 FOR UPDATE SKIP LOCKED
  );
  COMMIT;
`

// Una sola lectura coherente, incluso si otro dispositivo guarda un registro.
const state = `
  SELECT
    json_build_object('id', id, 'name', name, 'email', email, 'theme', theme,
      'timezone', timezone, 'demo', demo = 1) AS "user",
    COALESCE((SELECT json_agg(body::json ORDER BY rowid) FROM habits WHERE owner = $1), '[]') AS habits,
    COALESCE((SELECT json_agg(json_build_object('id', id, 'habitId', habitId, 'date', date,
      'value', value, 'note', note, 'createdAt', createdAt) ORDER BY date DESC, createdAt DESC, rowid DESC)
      FROM entries WHERE owner = $1), '[]') AS entries,
    (SELECT json_build_object('id', id, 'habitId', habitId, 'startedAt', startedAt,
      'elapsed', elapsed, 'date', date) FROM timers WHERE owner = $1) AS timer
  FROM users WHERE id = $1
`

function queries(client) {
  return {
    prepare(sql) {
      // Solo se traducen los marcadores de las consultas internas de Ritma.
      // Los valores viajan por separado como parámetros de PostgreSQL.
      let index = 0
      const statement = sql.replaceAll('?', () => '$' + ++index)
      const execute = (values) => client.query(statement, values)
      return {
        get: async (...args) => (await execute(args)).rows[0],
        all: async (...args) => (await execute(args)).rows,
        run: async (...args) => ({ changes: (await execute(args)).rowCount }),
      }
    },
    snapshot: async (owner) => (await client.query(state, [owner])).rows[0],
  }
}

export async function openPostgres(connectionString) {
  const url = new URL(connectionString)
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    url.searchParams.set('sslmode', 'verify-full')
  }
  const pool = new Pool({
    connectionString: url.href,
    max: 5,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 10000,
    allowExitOnIdle: true,
  })
  pool.on('error', (error) => console.error('Conexión PostgreSQL inactiva', error.code ?? error.name))
  try {
    await pool.query(schema)
  } catch (error) {
    await pool.end()
    throw error
  }
  return {
    ...queries(pool),
    pool,
    close: () => pool.end(),
    async transaction(operation, owner) {
      const client = await pool.connect()
      let discard = false
      try {
        await client.query('BEGIN')
        // Dos dispositivos de una cuenta se serializan sin bloquear a las demás.
        if (owner) await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [owner])
        const result = await operation(queries(client))
        await client.query('COMMIT')
        return result
      } catch (error) {
        try {
          await client.query('ROLLBACK')
        } catch {
          discard = true
        }
        throw error
      } finally {
        client.release(discard)
      }
    },
  }
}
