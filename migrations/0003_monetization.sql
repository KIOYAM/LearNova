-- Learnova monetization, marketplace, library, scheduling and notification upgrade.
--
-- Design rules:
--   * every price, classroom cap, seat cap and reminder offset is data (subscription_plans
--     / platform_settings), never a constant in application code;
--   * existing rows are preserved: new book/test columns are additive with safe defaults;
--   * teachers who already used the platform are grandfathered onto the Starter plan so
--     nothing they built stops working when the paywall is switched on.
--
-- worker/schema.ts applies the same DDL idempotently to preview/production databases.

PRAGMA foreign_keys = ON;

/* ------------------------------------------------------------------ */
/* Subscription plans and entitlements                                */
/* ------------------------------------------------------------------ */

CREATE TABLE IF NOT EXISTS subscription_plans (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL DEFAULT '',
  price_amount REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  billing_period TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_period IN ('monthly', 'quarterly', 'yearly')),
  max_classrooms INTEGER NOT NULL DEFAULT 3,             -- 0 = unlimited
  max_students_per_classroom INTEGER NOT NULL DEFAULT 10, -- 0 = unlimited
  max_books INTEGER NOT NULL DEFAULT 0,                   -- 0 = unlimited
  ai_credits_per_month INTEGER NOT NULL DEFAULT 0,        -- 0 = unlimited
  features TEXT NOT NULL DEFAULT '[]',                    -- JSON array of marketing bullets
  highlight INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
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
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_plan ON subscriptions(plan_id);

-- One row per checkout attempt. `kind` separates plan billing from marketplace book
-- purchases so a single reconciliation screen can list every rupee.
CREATE TABLE IF NOT EXISTS payments (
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
);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status, created_at);

/* A paid (or comped) book unlock. Free books do not need a row. */
CREATE TABLE IF NOT EXISTS book_entitlements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'purchase' CHECK (source IN ('purchase', 'grant', 'free')),
  payment_id TEXT,
  granted_by TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, book_id)
);
CREATE INDEX IF NOT EXISTS idx_book_entitlements_book ON book_entitlements(book_id);

/* ------------------------------------------------------------------ */
/* Book marketplace metadata                                          */
/* ------------------------------------------------------------------ */

-- SQLite has no ADD COLUMN IF NOT EXISTS; this file runs exactly once per database and
-- worker/schema.ts guards the same statements for live databases.
ALTER TABLE books ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE books ADD COLUMN pricing_type TEXT NOT NULL DEFAULT 'free';
ALTER TABLE books ADD COLUMN price_amount REAL NOT NULL DEFAULT 0;
ALTER TABLE books ADD COLUMN currency TEXT NOT NULL DEFAULT 'INR';
ALTER TABLE books ADD COLUMN ai_description_at TEXT;
CREATE INDEX IF NOT EXISTS idx_books_pricing ON books(pricing_type, publish_status);

/* ------------------------------------------------------------------ */
/* Teacher personal library                                           */
/* ------------------------------------------------------------------ */

-- Separate from `folders` (materials) and from book ownership: collecting a catalogue
-- book must never transfer or duplicate the book itself.
CREATE TABLE IF NOT EXISTS library_folders (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_library_folders_owner ON library_folders(owner_id);

CREATE TABLE IF NOT EXISTS library_items (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  folder_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (owner_id, book_id)
);
CREATE INDEX IF NOT EXISTS idx_library_items_owner ON library_items(owner_id, folder_id);

/* ------------------------------------------------------------------ */
/* Advanced assessment configuration                                  */
/* ------------------------------------------------------------------ */

ALTER TABLE tests ADD COLUMN recurrence TEXT NOT NULL DEFAULT 'none';
ALTER TABLE tests ADD COLUMN recurrence_until TEXT;
ALTER TABLE tests ADD COLUMN difficulty_mix TEXT NOT NULL DEFAULT '{}';
ALTER TABLE tests ADD COLUMN randomize_options INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tests ADD COLUMN series_id TEXT;
CREATE INDEX IF NOT EXISTS idx_tests_series ON tests(series_id);

-- The presented question order and per-question option permutation for one attempt.
-- Stored server-side so a shuffled paper survives a refresh and grading uses the
-- original answer key.
CREATE TABLE IF NOT EXISTS attempt_orders (
  attempt_id TEXT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE,
  question_ids TEXT NOT NULL DEFAULT '[]',
  option_orders TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

/* ------------------------------------------------------------------ */
/* Notifications, email/SMS and scheduled reminders                   */
/* ------------------------------------------------------------------ */

ALTER TABLE notifications ADD COLUMN link TEXT NOT NULL DEFAULT '';
ALTER TABLE notifications ADD COLUMN channel TEXT NOT NULL DEFAULT 'in_app';
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(user_id, is_read);

ALTER TABLE profiles ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN email_opt_in INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN sms_opt_in INTEGER NOT NULL DEFAULT 0;

-- Outbound email/SMS is recorded first, then handed to the configured provider.
-- With no provider keys the row stays `queued`, which is what the demo workspace shows.
CREATE TABLE IF NOT EXISTS outbound_messages (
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
);
CREATE INDEX IF NOT EXISTS idx_outbound_created ON outbound_messages(created_at);

-- One reminder per learner, assessment occurrence and offset. The UNIQUE key makes the
-- dispatcher idempotent: a retry can never send the same reminder twice.
CREATE TABLE IF NOT EXISTS scheduled_reminders (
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
);
CREATE INDEX IF NOT EXISTS idx_scheduled_due ON scheduled_reminders(status, due_at);

-- Small key/value table for throttles that must survive isolate restarts (reminder
-- dispatch, recurrence materialisation).
CREATE TABLE IF NOT EXISTS runtime_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

/* ------------------------------------------------------------------ */
/* Seed data                                                          */
/* ------------------------------------------------------------------ */

-- Three launch tiers. Prices, caps and copy are editable from the admin console;
-- these rows are the initial values, not constants the server reads at runtime.
INSERT OR IGNORE INTO subscription_plans
  (id, code, name, tagline, price_amount, currency, billing_period, max_classrooms,
   max_students_per_classroom, max_books, ai_credits_per_month, features, highlight, sort_order, is_active, created_at, updated_at)
VALUES
  ('plan_starter', 'starter', 'Starter', 'For a teacher running a few live batches', 500, 'INR', 'monthly', 3, 10, 0, 0,
   '["3 classrooms","10 students per classroom","AI question generation","Unlimited assessments"]', 0, 1, 1, datetime('now'), datetime('now')),
  ('plan_growth', 'growth', 'Growth', 'For a teacher scaling across sections', 1200, 'INR', 'monthly', 10, 25, 0, 0,
   '["10 classrooms","25 students per classroom","Book marketplace listings","Priority AI generation"]', 1, 2, 1, datetime('now'), datetime('now')),
  ('plan_institute', 'institute', 'Institute', 'For schools and coaching institutes', 3500, 'INR', 'monthly', 0, 0, 0, 0,
   '["Unlimited classrooms","Unlimited students","Institution analytics","Dedicated support"]', 0, 3, 1, datetime('now'), datetime('now'));

-- Grandfather every existing teacher onto Starter for a year. This is a data migration,
-- not a hardcoded allowance: without it the new paywall would immediately lock teachers
-- out of classrooms they have already been running.
INSERT OR IGNORE INTO subscriptions (id, user_id, plan_id, status, provider, starts_at, ends_at, created_at, updated_at)
SELECT 'sub_legacy_' || u.id, u.id, 'plan_starter', 'active', 'migration',
       datetime('now'), datetime('now', '+365 days'), datetime('now'), datetime('now')
FROM users u
WHERE u.role = 'teacher'
  AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id);

