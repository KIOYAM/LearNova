import { all, fail, nowIso, one, type AppContext } from './lib';

/**
 * Dynamic platform configuration.
 *
 * Every business limit (student seats, import caps, OCR caps, generation caps, admin
 * pagination, teacher professions) is stored in `platform_settings` and read through
 * this module. Nothing in the routes hardcodes a limit any more.
 *
 * `SETTINGS_REGISTRY` doubles as:
 *   1. the seed data used by migrations/0002_platform.sql and worker/schema.ts,
 *   2. the validation schema for administrator edits,
 *   3. the documented fallback used only when the settings table cannot be read
 *      (for example a database that has not received migration 0002 yet).
 */

export type SettingKind = 'number' | 'text' | 'boolean' | 'json';

export type SettingSpec = {
  key: string;
  value: string;
  label: string;
  description: string;
  kind: SettingKind;
  min?: number;
  max?: number;
};

export const SETTINGS_REGISTRY: SettingSpec[] = [
  {
    key: 'default_student_limit', value: '10', label: 'Default student limit', kind: 'number', min: 1, max: 100000,
    description: 'Students one teacher may enrol across all of their classrooms, unless a per-teacher override is set.',
  },
  {
    key: 'max_book_sections', value: '500', label: 'Import: maximum sections', kind: 'number', min: 1, max: 5000,
    description: 'A single imported document may not exceed this many sections.',
  },
  {
    key: 'max_section_chars', value: '11000', label: 'Import: characters per section', kind: 'number', min: 500, max: 100000,
    description: 'Longer passages are split on word boundaries so no text is dropped during import.',
  },
  {
    key: 'max_import_chars', value: '12000000', label: 'Import: total extracted characters', kind: 'number', min: 100000, max: 100000000,
    description: 'Upper bound on the extracted text of one book import.',
  },
  {
    key: 'ocr_batch_images', value: '5', label: 'OCR: images per request', kind: 'number', min: 1, max: 20,
    description: 'How many page images the browser may send to the OCR endpoint at once.',
  },
  {
    key: 'ocr_batch_bytes', value: '6291456', label: 'OCR: bytes per request', kind: 'number', min: 1048576, max: 52428800,
    description: 'Maximum encoded image payload accepted by the OCR endpoint.',
  },
  {
    key: 'ocr_page_scale', value: '1.4', label: 'OCR: page render scale', kind: 'number', min: 0.5, max: 3,
    description: 'PDF.js render scale used before a page image is sent for OCR.',
  },
  {
    key: 'ocr_jpeg_quality', value: '0.78', label: 'OCR: JPEG quality', kind: 'number', min: 0.3, max: 1,
    description: 'JPEG quality of the page image sent for OCR.',
  },
  {
    key: 'ocr_scan_threshold', value: '0.2', label: 'OCR: scanned-page threshold', kind: 'number', min: 0, max: 1,
    description: 'If fewer than this share of pages yield selectable text, the PDF is treated as scanned.',
  },
  {
    key: 'generation_min_count', value: '3', label: 'Generation: minimum questions', kind: 'number', min: 1, max: 50,
    description: 'Smallest batch the question generator accepts.',
  },
  {
    key: 'generation_max_count', value: '20', label: 'Generation: maximum questions', kind: 'number', min: 1, max: 50,
    description: 'Largest batch the question generator accepts.',
  },
  {
    key: 'generation_default_count', value: '8', label: 'Generation: default batch size', kind: 'number', min: 1, max: 50,
    description: 'Batch size preselected in the authoring UI.',
  },
  {
    key: 'generation_source_sections', value: '3', label: 'Generation: source sections', kind: 'number', min: 1, max: 10,
    description: 'How many consecutive book sections are sent to the model as grounding.',
  },
  {
    key: 'generation_source_chars', value: '5000', label: 'Generation: characters per source section', kind: 'number', min: 500, max: 40000,
    description: 'Characters taken from each grounding section.',
  },
  {
    key: 'generation_max_tokens', value: '7000', label: 'Generation: response token budget', kind: 'number', min: 500, max: 32000,
    description: 'Token budget passed to the provider for one generation call.',
  },
  {
    key: 'generation_dedupe_prompts', value: '60', label: 'Generation: duplicate-check window', kind: 'number', min: 0, max: 500,
    description: 'How many recent questions are compared to reject near-duplicates.',
  },
  {
    key: 'admin_page_size', value: '25', label: 'Admin: accounts per page', kind: 'number', min: 5, max: 100,
    description: 'Rows returned per page in the administrator accounts list.',
  },
  {
    key: 'audit_page_size', value: '50', label: 'Admin: audit events per page', kind: 'number', min: 5, max: 200,
    description: 'Rows returned per page in the administrator audit log.',
  },
  {
    key: 'trial_max_classrooms', value: '1', label: 'Free plan: classrooms', kind: 'number', min: 0, max: 50,
    description: 'Active classrooms a teacher gets before subscribing. 0 blocks new classrooms entirely.',
  },
  {
    key: 'trial_max_students_per_classroom', value: '5', label: 'Free plan: students per classroom', kind: 'number', min: 0, max: 100000,
    description: 'Seat cap per classroom on the free allowance. Paid plans override it from subscription_plans.',
  },
  {
    key: 'question_similarity_threshold', value: '0.82', label: 'Generation: duplicate similarity', kind: 'number', min: 0.5, max: 1,
    description: 'Two questions whose normalised token sets overlap at or above this Jaccard score are treated as duplicates.',
  },
  {
    key: 'ai_description_max_chars', value: '900', label: 'Marketplace: AI description length', kind: 'number', min: 200, max: 4000,
    description: 'Upper bound on the AI-written book description.',
  },
  {
    key: 'ai_description_daily_cap', value: '20', label: 'Marketplace: AI descriptions per day', kind: 'number', min: 0, max: 500,
    description: 'How many AI descriptions one teacher may generate per day. 0 disables the feature.',
  },
  {
    key: 'recurrence_horizon_days', value: '56', label: 'Assessments: recurring horizon (days)', kind: 'number', min: 1, max: 365,
    description: 'How far ahead recurring assessments are materialised from the publish date.',
  },
  {
    key: 'recurrence_max_occurrences', value: '12', label: 'Assessments: maximum occurrences', kind: 'number', min: 1, max: 52,
    description: 'Hard cap on the number of sessions created from one recurring schedule.',
  },
  {
    key: 'reminder_offsets_minutes', value: '["1440","120"]', label: 'Reminders: minutes before start', kind: 'json',
    description: 'One reminder is scheduled at each offset. Defaults to one day and two hours before an assessment opens.',
  },
  {
    key: 'reminder_dispatch_interval_minutes', value: '5', label: 'Reminders: dispatch interval', kind: 'number', min: 1, max: 120,
    description: 'Minimum gap between opportunistic reminder dispatches from the app shell.',
  },
  {
    key: 'teacher_professions', value: '["School teacher","College professor","Private tutor","Exam coach","Curriculum lead","Other"]',
    label: 'Teacher profession categories', kind: 'json',
    description: 'Selectable professions during teacher onboarding. Edit as a JSON array of labels.',
  },
];

export type SettingsMap = Map<string, string>;

function specOf(key: string): SettingSpec | undefined {
  return SETTINGS_REGISTRY.find(spec => spec.key === key);
}

/**
 * Reads every setting. Registry defaults are loaded first, so a missing row (or a
 * database without the settings table) still yields safe, documented values instead of
 * throwing. The database always wins when a row exists.
 */
export async function loadPlatformSettings(c: AppContext): Promise<SettingsMap> {
  const map: SettingsMap = new Map(SETTINGS_REGISTRY.map(spec => [spec.key, spec.value]));
  try {
    const rows = await all<{ key: string; value: string }>(c, 'SELECT key, value FROM platform_settings');
    for (const row of rows) map.set(row.key, String(row.value));
  } catch {
    // Fallback only: migration 0002 has not reached this database yet.
  }
  return map;
}

function coerceNumber(raw: string | undefined, spec: SettingSpec | undefined): number {
  const fallback = Number(spec?.value ?? 0);
  const parsed = Number(raw);
  let value = Number.isFinite(parsed) ? parsed : fallback;
  if (spec?.min !== undefined) value = Math.max(spec.min, value);
  if (spec?.max !== undefined) value = Math.min(spec.max, value);
  return value;
}

/** Whole-number setting, clamped to the registry range. */
export function intSetting(settings: SettingsMap, key: string): number {
  return Math.round(coerceNumber(settings.get(key), specOf(key)));
}

/** Decimal setting (render scale, JPEG quality, thresholds), clamped to range. */
export function numberSetting(settings: SettingsMap, key: string): number {
  return coerceNumber(settings.get(key), specOf(key));
}

/** JSON-array setting, tolerance for malformed admin input. */
export function listSetting(settings: SettingsMap, key: string): string[] {
  try {
    const parsed = JSON.parse(settings.get(key) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.map(item => String(item).trim()).filter(Boolean).slice(0, 60);
  } catch {
    return [];
  }
}

/**
 * Validates and stores administrator edits. Unknown keys are rejected (the settings
 * table is not a free-form key/value store), numbers are clamped to their documented
 * range and JSON values must parse.
 */
export async function saveSettings(c: AppContext, actorId: string, values: Record<string, unknown>): Promise<void> {
  const entries = Object.entries(values);
  if (!entries.length) fail('No settings were supplied.', 400);
  for (const [key, raw] of entries) {
    const spec = specOf(key);
    if (!spec) fail('Unknown setting: ' + key, 400);
    let value: string;
    if (spec.kind === 'number') {
      // Numbers are clamped to their registry range so an administrator cannot save a
      // value the rest of the system was never designed to handle.
      value = String(Math.round(coerceNumber(String(raw ?? ''), spec)));
    } else if (spec.kind === 'json') {
      // Accept either a real array or a comma-separated string from the admin form.
      const next = Array.isArray(raw)
        ? raw.map(item => String(item).trim()).filter(Boolean)
        : String(raw ?? '').split(',').map(item => item.trim()).filter(Boolean);
      if (!next.length) fail('Add at least one option for ' + spec.label + '.', 400);
      value = JSON.stringify(next);
    } else if (spec.kind === 'boolean') {
      value = raw === true || raw === 'true' || raw === '1' || raw === 1 ? 'true' : 'false';
    } else {
      value = String(raw ?? '').slice(0, 500);
    }
    await c.env.DB.prepare(
      `INSERT INTO platform_settings (key, value, label, description, kind, min_value, max_value, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, label = excluded.label,
         description = excluded.description, kind = excluded.kind, min_value = excluded.min_value,
         max_value = excluded.max_value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    ).bind(key, value, spec.label, spec.description, spec.kind, spec.min ?? null, spec.max ?? null, actorId, nowIso()).run();
  }
}

/** Full settings list for the administrator console. */
export async function settingsForAdmin(c: AppContext) {
  const settings = await loadPlatformSettings(c);
  return SETTINGS_REGISTRY.map(spec => ({
    key: spec.key,
    label: spec.label,
    description: spec.description,
    kind: spec.kind,
    min: spec.min ?? null,
    max: spec.max ?? null,
    value: settings.get(spec.key) ?? spec.value,
    fallback: spec.value,
  }));
}

/* ------------------------------------------------------------------ */
/* Student licensing                                                   */
/* ------------------------------------------------------------------ */

export type StudentCapacity = {
  /** Effective cap: the per-teacher override when set, otherwise the platform default. */
  limit: number;
  /** The administrator override, or null when the teacher inherits the default. */
  override: number | null;
  /** Distinct students currently enrolled in any classroom this teacher owns. */
  used: number;
  /** Unexpired invitations that have not been accepted yet. */
  pending: number;
  /** Seats still available for new students. */
  remaining: number;
  /** Which value produced `limit`, so the UI can explain the number. */
  source: 'override' | 'default';
};

/**
 * Resolves and measures a teacher's student licence. Counts are DISTINCT students and
 * are aggregated across every classroom the teacher owns, so moving a student between
 * classrooms never consumes a second seat.
 */
export async function studentCapacity(c: AppContext, teacherId: string): Promise<StudentCapacity> {
  const settings = await loadPlatformSettings(c);
  const fallback = intSetting(settings, 'default_student_limit');
  const row = await one<{ student_limit: number | null }>(c, 'SELECT student_limit FROM users WHERE id = ?', teacherId);
  const override = row?.student_limit === null || row?.student_limit === undefined ? null : Number(row.student_limit);
  const limit = override && override > 0 ? override : fallback;

  const usedRow = await one<{ n: number }>(c,
    `SELECT COUNT(DISTINCT m.user_id) AS n FROM memberships m
     JOIN classrooms c ON c.id = m.classroom_id
     WHERE c.owner_id = ? AND m.role = 'student'`, teacherId);
  const pendingRow = await one<{ n: number }>(c,
    `SELECT COUNT(DISTINCT i.email) AS n FROM invitations i
     JOIN classrooms c ON c.id = i.classroom_id
     WHERE c.owner_id = ? AND i.status = 'pending' AND i.expires_at > ?`, teacherId, nowIso());
  const used = Number(usedRow?.n ?? 0);
  const pending = Number(pendingRow?.n ?? 0);
  return { limit, override, used, pending, remaining: Math.max(0, limit - used), source: override && override > 0 ? 'override' : 'default' };
}

/**
 * Enforces the licence before a seat is claimed. Called when an invitation is created
 * (counting pending invitations too, so a teacher cannot over-invite) and when one is
 * accepted (accepted memberships only).
 */
export async function assertStudentCapacity(
  c: AppContext,
  teacherId: string,
  options: { includePending?: boolean } = {},
): Promise<StudentCapacity> {
  const capacity = await studentCapacity(c, teacherId);
  const occupied = capacity.used + (options.includePending ? capacity.pending : 0);
  if (occupied >= capacity.limit) {
    fail(
      capacity.limit === 0
        ? 'This teacher account has no student seats yet. Ask the platform administrator to assign a student limit.'
        : 'Student limit reached (' + capacity.limit + ' seats' + (capacity.source === 'override' ? ', set by the platform administrator' : '') + '). Remove a student or ask the administrator to raise the limit.',
      409,
    );
  }
  return capacity;
}

/** Client-facing caps so the browser never hardcodes its own copy of a limit. */
export async function clientLimits(c: AppContext) {
  const settings = await loadPlatformSettings(c);
  return {
    import: {
      maxSections: intSetting(settings, 'max_book_sections'),
      maxSectionChars: intSetting(settings, 'max_section_chars'),
      maxChars: intSetting(settings, 'max_import_chars'),
    },
    ocr: {
      batchImages: intSetting(settings, 'ocr_batch_images'),
      pageScale: numberSetting(settings, 'ocr_page_scale'),
      jpegQuality: numberSetting(settings, 'ocr_jpeg_quality'),
      scanThreshold: numberSetting(settings, 'ocr_scan_threshold'),
    },
    generation: {
      min: intSetting(settings, 'generation_min_count'),
      max: intSetting(settings, 'generation_max_count'),
      defaultCount: intSetting(settings, 'generation_default_count'),
      sourceSections: intSetting(settings, 'generation_source_sections'),
      sourceChars: intSetting(settings, 'generation_source_chars'),
    },
    admin: { pageSize: intSetting(settings, 'admin_page_size'), auditPageSize: intSetting(settings, 'audit_page_size') },
    professions: listSetting(settings, 'teacher_professions'),
    defaultStudentLimit: intSetting(settings, 'default_student_limit'),
  };
}
