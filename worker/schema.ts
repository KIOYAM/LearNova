import { all, exec, type AppContext } from './lib';
import { ensurePlans } from './plans';
import { SETTINGS_REGISTRY } from './settings';

/**
 * Runtime schema guard.
 *
 * migrations/0001–0003 are applied locally with `wrangler d1 execute`, but the preview and
 * production databases are provisioned separately from this repository. Running the same
 * additive DDL once per isolate keeps those environments from breaking when new columns
 * are referenced, without dropping or rewriting any existing data.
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

/** Monetization tables. Kept in one place so migration 0003 and runtime DDL match. */
const MONETIZATION_TABLES = [
  `CREATE TABLE IF NOT EXISTS subscription_plans (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    tagline TEXT NOT NULL DEFAULT '',
    price_amount REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'INR',
    billing_period TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_period IN ('monthly', 'quarterly', 'yearly')),
    max_classrooms INTEGER NOT NULL DEFAULT 3,
    max_students_per_classroom INTEGER NOT NULL DEFAULT 10,
    max_books INTEGER NOT NULL DEFAULT 0,
    ai_credits_per_month INTEGER NOT NULL DEFAULT 0,
    features TEXT NOT NULL DEFAULT '[]',
    highlight INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
    status TEXT NOT NULL DEFAULT 'pending_payment'
      CHECK (status IN ('pending_payment', 'active', 'past_due', 'cancelled', 'expired')),
    provider TEXT NOT NULL DEFAULT 'manual',
    provider_ref TEXT,
    starts_at TEXT,
    ends_at TEXT,
    cancelled_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id, status)',
  'CREATE INDEX IF NOT EXISTS idx_subscriptions_plan ON subscriptions(plan_id)',
  `CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'subscription' CHECK (kind IN ('subscription', 'book')),
    plan_id TEXT,
    book_id TEXT,
    subscription_id TEXT,
    amount REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'INR',
    provider TEXT NOT NULL DEFAULT 'manual',
    provider_ref TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    paid_at TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status, created_at)',
  `CREATE TABLE IF NOT EXISTS book_entitlements (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    source TEXT NOT NULL DEFAULT 'purchase' CHECK (source IN ('purchase', 'grant', 'free')),
    payment_id TEXT,
    granted_by TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (user_id, book_id)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_book_entitlements_book ON book_entitlements(book_id)',
  'CREATE INDEX IF NOT EXISTS idx_books_pricing ON books(pricing_type, publish_status)',
  `CREATE TABLE IF NOT EXISTS library_folders (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_library_folders_owner ON library_folders(owner_id)',
  `CREATE TABLE IF NOT EXISTS library_items (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    folder_id TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (owner_id, book_id)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_library_items_owner ON library_items(owner_id, folder_id)',
  `CREATE TABLE IF NOT EXISTS attempt_orders (
    attempt_id TEXT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE,
    question_ids TEXT NOT NULL DEFAULT '[]',
    option_orders TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS outbound_messages (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    channel TEXT NOT NULL CHECK (channel IN ('email', 'sms')),
    address TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed', 'skipped')),
    provider TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    sent_at TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS idx_outbound_created ON outbound_messages(created_at)',
  `CREATE TABLE IF NOT EXISTS scheduled_reminders (
    id TEXT PRIMARY KEY,
    test_id TEXT NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'test_reminder',
    due_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'cancelled', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0,
    sent_at TEXT,
    last_error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE (test_id, user_id, kind, due_at)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_scheduled_due ON scheduled_reminders(status, due_at)',
  `CREATE TABLE IF NOT EXISTS runtime_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  )`,
];

async function columnsOf(c: AppContext, table: string): Promise<Set<string>> {
  const rows = await all<{ name: string }>(c, 'PRAGMA table_info(' + table + ')');
  return new Set(rows.map(row => String(row.name)));
}

/** Adds a column only when an older database does not have it yet. */
async function ensureColumn(c: AppContext, table: string, column: string, ddl: string, known?: Set<string>): Promise<void> {
  const columns = known ?? await columnsOf(c, table);
  if (!columns.has(column)) await exec(c, 'ALTER TABLE ' + table + ' ADD COLUMN ' + ddl);
  columns.add(column);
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
  await ensureColumn(c, 'users', 'email_opt_in', 'email_opt_in INTEGER NOT NULL DEFAULT 1', users);
  await ensureColumn(c, 'users', 'sms_opt_in', 'sms_opt_in INTEGER NOT NULL DEFAULT 0', users);
  await exec(c, 'CREATE INDEX IF NOT EXISTS idx_users_last_login ON users(last_login_at)');

  // 3. Publish queue + marketplace columns on books.
  const books = await columnsOf(c, 'books');
  if (!books.has('publish_status')) await exec(c, "ALTER TABLE books ADD COLUMN publish_status TEXT NOT NULL DEFAULT 'draft'");
  if (!books.has('visibility')) await exec(c, "ALTER TABLE books ADD COLUMN visibility TEXT NOT NULL DEFAULT 'private'");
  if (!books.has('published_at')) await exec(c, 'ALTER TABLE books ADD COLUMN published_at TEXT');
  if (!books.has('published_by')) await exec(c, 'ALTER TABLE books ADD COLUMN published_by TEXT');
  await ensureColumn(c, 'books', 'description', "description TEXT NOT NULL DEFAULT ''", books);
  await ensureColumn(c, 'books', 'pricing_type', "pricing_type TEXT NOT NULL DEFAULT 'free'", books);
  await ensureColumn(c, 'books', 'price_amount', 'price_amount REAL NOT NULL DEFAULT 0', books);
  await ensureColumn(c, 'books', 'currency', "currency TEXT NOT NULL DEFAULT 'INR'", books);
  await ensureColumn(c, 'books', 'ai_description_at', 'ai_description_at TEXT', books);

  // 4. Monetization, library, scheduling and delivery tables.
  for (const statement of MONETIZATION_TABLES) await exec(c, statement);

  // 5. Assessment scheduling/randomization columns.
  const tests = await columnsOf(c, 'tests');
  await ensureColumn(c, 'tests', 'recurrence', "recurrence TEXT NOT NULL DEFAULT 'none'", tests);
  await ensureColumn(c, 'tests', 'recurrence_until', 'recurrence_until TEXT', tests);
  await ensureColumn(c, 'tests', 'difficulty_mix', "difficulty_mix TEXT NOT NULL DEFAULT '{}'", tests);
  await ensureColumn(c, 'tests', 'randomize_options', 'randomize_options INTEGER NOT NULL DEFAULT 0', tests);
  await ensureColumn(c, 'tests', 'series_id', 'series_id TEXT', tests);
  await exec(c, 'CREATE INDEX IF NOT EXISTS idx_tests_series ON tests(series_id)');

  // 6. Notification/contact columns and seeded plans (never overwrites admin edits).
  const notifications = await columnsOf(c, 'notifications');
  await ensureColumn(c, 'notifications', 'link', "link TEXT NOT NULL DEFAULT ''", notifications);
  await ensureColumn(c, 'notifications', 'channel', "channel TEXT NOT NULL DEFAULT 'in_app'", notifications);
  const profiles = await columnsOf(c, 'profiles');
  await ensureColumn(c, 'profiles', 'phone', "phone TEXT NOT NULL DEFAULT ''", profiles);

  await ensurePlans(c);

  // 7. Grandfather existing teachers onto Starter once. New teachers start on the trial
  // allowance, which is what the paywall is for.
  await exec(c,
    `INSERT OR IGNORE INTO subscriptions (id, user_id, plan_id, status, provider, starts_at, ends_at, created_at, updated_at)
     SELECT 'sub_legacy_' || u.id, u.id, 'plan_starter', 'active', 'migration',
       ?, ?, ?, ?
     FROM users u
     WHERE u.role = 'teacher' AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id)`,
    new Date().toISOString(),
    new Date(Date.now() + 365 * 86400000).toISOString(),
    new Date().toISOString(), new Date().toISOString(),
  );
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
