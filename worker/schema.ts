import { all, exec, type AppContext } from './lib';
import { SETTINGS_REGISTRY } from './settings';

/**
 * Runtime schema guard.
 *
 * migrations/0001 and 0002 are applied locally with `npm run db:migrate`, but the
 * preview and production databases are provisioned separately from this repository.
 * Running the same additive DDL once per isolate keeps those environments from breaking
 * when new columns are referenced, without dropping or rewriting any existing data.
 *
 * Everything here is idempotent: CREATE ... IF NOT EXISTS, INSERT OR IGNORE, and an
 * explicit column check before each ALTER TABLE (SQLite has no ADD COLUMN IF NOT EXISTS).
 */

const PLATFORM_TABLE = `CREATE TABLE IF NOT EXISTS platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'number' CHECK (kind IN ('number', 'text', 'boolean', 'json')),
  min_value REAL,
  max_value REAL,
  updated_by TEXT,
  updated_at TEXT NOT NULL
)`;

async function columnsOf(c: AppContext, table: string): Promise<Set<string>> {
  const rows = await all<{ name: string }>(c, 'PRAGMA table_info(' + table + ')');
  return new Set(rows.map(row => String(row.name)));
}

async function migrate(c: AppContext): Promise<void> {
  // 1. Settings table plus its seeded defaults (existing values are never overwritten).
  await exec(c, PLATFORM_TABLE);
  await c.env.DB.batch(SETTINGS_REGISTRY.map(spec => c.env.DB.prepare(
    `INSERT OR IGNORE INTO platform_settings (key, value, label, description, kind, min_value, max_value, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(spec.key, spec.value, spec.label, spec.description, spec.kind, spec.min ?? null, spec.max ?? null, new Date().toISOString())));

  // 2. Licensing and professional profile columns on users.
  const users = await columnsOf(c, 'users');
  if (!users.has('student_limit')) await exec(c, 'ALTER TABLE users ADD COLUMN student_limit INTEGER');
  if (!users.has('profession')) await exec(c, "ALTER TABLE users ADD COLUMN profession TEXT NOT NULL DEFAULT ''");
  if (!users.has('organization')) await exec(c, "ALTER TABLE users ADD COLUMN organization TEXT NOT NULL DEFAULT ''");
  if (!users.has('last_login_at')) await exec(c, 'ALTER TABLE users ADD COLUMN last_login_at TEXT');
  await exec(c, 'CREATE INDEX IF NOT EXISTS idx_users_last_login ON users(last_login_at)');

  // 3. Publish queue columns on books.
  const books = await columnsOf(c, 'books');
  if (!books.has('publish_status')) await exec(c, "ALTER TABLE books ADD COLUMN publish_status TEXT NOT NULL DEFAULT 'draft'");
  if (!books.has('visibility')) await exec(c, "ALTER TABLE books ADD COLUMN visibility TEXT NOT NULL DEFAULT 'private'");
  if (!books.has('published_at')) await exec(c, 'ALTER TABLE books ADD COLUMN published_at TEXT');
  if (!books.has('published_by')) await exec(c, 'ALTER TABLE books ADD COLUMN published_by TEXT');
  await exec(c, 'CREATE INDEX IF NOT EXISTS idx_books_queue ON books(publish_status, visibility)');
}

// Memoised per isolate: the check runs once, concurrent requests share the same promise.
let ready: Promise<void> | null = null;

export function ensureSchema(c: AppContext): Promise<void> {
  if (!ready) {
    ready = migrate(c).catch(error => {
      // Never take the API down because of a schema check; restore the memo so a later
      // request can retry, and log for the operator.
      ready = null;
      console.error('Platform schema check failed', error);
    });
  }
  return ready;
}
