-- Migration 0002 — platform settings, dynamic student licensing, teacher profession
-- and the book publish/unpublish queue.
--
-- Additive only: every statement either creates a new table or adds a column, so an
-- existing 0001 database keeps all of its rows. `PRAGMA foreign_keys` stays ON because
-- the new tables reference nothing else; the ALTERs do not rebuild any table.
--
-- NOTE: the worker also applies this DDL at runtime (worker/schema.ts) so preview and
-- production databases created before this migration keep working. This file remains
-- the canonical, reviewable schema change.

PRAGMA foreign_keys = ON;

/* ------------------------------------------------------------------ */
/* Platform settings                                                  */
/* ------------------------------------------------------------------ */

-- One row per configurable business rule. Values are stored as text and coerced by
-- `worker/settings.ts`; keeping them in the database is what makes limits editable by
-- the Platform Admin without a redeploy (and keeps them out of the source code).
CREATE TABLE IF NOT EXISTS platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'number' CHECK (kind IN ('number', 'text', 'boolean', 'json')),
  min_value REAL,
  max_value REAL,
  updated_by TEXT,
  updated_at TEXT NOT NULL
);

-- Seeded defaults. `INSERT OR IGNORE` keeps any value an administrator has already
-- changed, so re-running the migration never resets live configuration.
INSERT OR IGNORE INTO platform_settings (key, value, label, description, kind, min_value, max_value, updated_at) VALUES
  ('default_student_limit', '10', 'Default student limit',
   'Students one teacher may enrol across all of their classrooms, unless a per-teacher override is set below.',
   'number', 1, 100000, datetime('now')),
  ('max_book_sections', '500', 'Import: maximum sections',
   'A single imported document may not exceed this many sections.',
   'number', 1, 5000, datetime('now')),
  ('max_section_chars', '11000', 'Import: characters per section',
   'Longer passages are split on word boundaries so no text is dropped during import.',
   'number', 500, 100000, datetime('now')),
  ('max_import_chars', '12000000', 'Import: total extracted characters',
   'Upper bound on the extracted text of one book import.',
   'number', 100000, 100000000, datetime('now')),
  ('ocr_batch_images', '5', 'OCR: images per request',
   'How many page images the browser may send to the OCR endpoint at once.',
   'number', 1, 20, datetime('now')),
  ('ocr_batch_bytes', '6291456', 'OCR: bytes per request',
   'Maximum encoded image payload accepted by the OCR endpoint.',
   'number', 1048576, 52428800, datetime('now')),
  ('ocr_page_scale', '1.4', 'OCR: page render scale',
   'PDF.js render scale used before a page image is sent for OCR.',
   'number', 0.5, 3, datetime('now')),
  ('ocr_jpeg_quality', '0.78', 'OCR: JPEG quality',
   'JPEG quality of the page image sent for OCR.',
   'number', 0.3, 1, datetime('now')),
  ('ocr_scan_threshold', '0.2', 'OCR: scanned-page threshold',
   'If fewer than this share of pages yield selectable text, the PDF is treated as scanned.',
   'number', 0, 1, datetime('now')),
  ('generation_min_count', '3', 'Generation: minimum questions',
   'Smallest batch the question generator accepts.',
   'number', 1, 50, datetime('now')),
  ('generation_max_count', '20', 'Generation: maximum questions',
   'Largest batch the question generator accepts.',
   'number', 1, 50, datetime('now')),
  ('generation_default_count', '8', 'Generation: default batch size',
   'Batch size preselected in the authoring UI.',
   'number', 1, 50, datetime('now')),
  ('generation_source_sections', '3', 'Generation: source sections',
   'How many consecutive book sections are sent to the model as grounding.',
   'number', 1, 10, datetime('now')),
  ('generation_source_chars', '5000', 'Generation: characters per source section',
   'Characters taken from each grounding section.',
   'number', 500, 40000, datetime('now')),
  ('generation_max_tokens', '7000', 'Generation: response token budget',
   'Token budget passed to the provider for one generation call.',
   'number', 500, 32000, datetime('now')),
  ('generation_dedupe_prompts', '60', 'Generation: duplicate-check window',
   'How many recent questions are compared to reject near-duplicates.',
   'number', 0, 500, datetime('now')),
  ('admin_page_size', '25', 'Admin: accounts per page',
   'Rows returned per page in the administrator accounts list.',
   'number', 5, 100, datetime('now')),
  ('audit_page_size', '50', 'Admin: audit events per page',
   'Rows returned per page in the administrator audit log.',
   'number', 5, 200, datetime('now')),
  ('teacher_professions', '["School teacher","College professor","Private tutor","Exam coach","Curriculum lead","Other"]',
   'Teacher profession categories',
   'Selectable professions during teacher onboarding. Edit as a JSON array of labels.',
   'json', NULL, NULL, datetime('now'));

/* ------------------------------------------------------------------ */
/* User licensing and professional profile                            */
/* ------------------------------------------------------------------ */

-- NULL means "inherit the platform default"; a positive integer overrides it for this
-- teacher only, which is how the administrator grants extra student seats.
ALTER TABLE users ADD COLUMN student_limit INTEGER;

-- Captured during teacher/professional onboarding.
ALTER TABLE users ADD COLUMN profession TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN organization TEXT NOT NULL DEFAULT '';

-- Lets the admin console show real recent activity instead of only account creation.
ALTER TABLE users ADD COLUMN last_login_at TEXT;

CREATE INDEX IF NOT EXISTS idx_users_last_login ON users(last_login_at);

/* ------------------------------------------------------------------ */
/* Book publish / unpublish queue                                     */
/* ------------------------------------------------------------------ */

-- 'draft' means the book is private to its owner. 'published' means the audience in
-- `visibility` may read it: 'teachers' (platform/admin catalog) or 'students'
-- (learners enrolled in the owning teacher's classrooms).
ALTER TABLE books ADD COLUMN publish_status TEXT NOT NULL DEFAULT 'draft';
ALTER TABLE books ADD COLUMN visibility TEXT NOT NULL DEFAULT 'private';
ALTER TABLE books ADD COLUMN published_at TEXT;
ALTER TABLE books ADD COLUMN published_by TEXT;

CREATE INDEX IF NOT EXISTS idx_books_queue ON books(publish_status, visibility);
