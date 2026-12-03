import type { Context } from 'hono';

export type Env = {
  DB: D1Database;
  FILES: R2Bucket;
  ASSETS: Fetcher;
  AI_KEY_SECRET?: string;
  ALLOW_SEED?: string;
  SEED_TOKEN?: string;
  APP_ORIGIN?: string;
  // Public Android build, served to the landing page so a new APK can go live without a
  // front-end rebuild. All three are optional: unset means "no build published yet".
  ANDROID_APK_URL?: string;
  ANDROID_APK_VERSION?: string;
  ANDROID_APK_BYTES?: string;
  // Optional monetization + delivery providers. Unset means the workspace runs in
  // manual/demo mode: checkouts become "pay offline, admin confirms" and email/SMS are
  // recorded in outbound_messages instead of being sent.
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  SMS_WEBHOOK_URL?: string;
  SMS_WEBHOOK_TOKEN?: string;
  // Shared secret that lets an external scheduler call POST /api/reminders/dispatch.
  REMINDER_DISPATCH_TOKEN?: string;
};

export type Role = 'admin' | 'teacher' | 'student';

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: 'active' | 'suspended';
};

export type AppEnv = { Bindings: Env; Variables: { user: SessionUser | null } };
export type AppContext = Context<AppEnv>;

export const SESSION_COOKIE = 'ln_session';
export const SESSION_DAYS = 30;

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function fail(message: string, status = 400): never {
  throw new HttpError(status, message);
}

export function uid(prefix = ''): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return (prefix ? prefix + '_' : '') + hex;
}

export function token(bytes = 24): string {
  const raw = new Uint8Array(bytes);
  crypto.getRandomValues(raw);
  return Array.from(raw, b => b.toString(16).padStart(2, '0')).join('');
}

export const nowIso = () => new Date().toISOString();

function bindable(value: unknown): string | number | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number' || typeof value === 'string') return value;
  return JSON.stringify(value);
}

export async function all<T = Record<string, unknown>>(c: AppContext, sql: string, ...binds: unknown[]): Promise<T[]> {
  const { results } = await c.env.DB.prepare(sql).bind(...binds.map(bindable)).all<T>();
  return (results ?? []) as T[];
}

export async function one<T = Record<string, unknown>>(c: AppContext, sql: string, ...binds: unknown[]): Promise<T | undefined> {
  const row = await c.env.DB.prepare(sql).bind(...binds.map(bindable)).first<T>();
  return (row ?? undefined) as T | undefined;
}

export async function exec(c: AppContext, sql: string, ...binds: unknown[]): Promise<void> {
  await c.env.DB.prepare(sql).bind(...binds.map(bindable)).run();
}

export async function batch(c: AppContext, statements: D1PreparedStatement[]): Promise<void> {
  for (let i = 0; i < statements.length; i += 40) {
    const slice = statements.slice(i, i + 40);
    if (slice.length) await c.env.DB.batch(slice);
  }
}

/* ------------------------------------------------------------------ */
/* Passwords and sessions                                             */
/* ------------------------------------------------------------------ */

const PBKDF2_ITERATIONS = 100_000;

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}
function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), ch => ch.charCodeAt(0));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' }, key, 256);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(new Uint8Array(bits))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1000) return false;
  const salt = fromBase64(parts[2]);
  const expected = parts[3];
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256);
  const actual = toBase64(new Uint8Array(bits));
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i += 1) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return undefined;
}

export async function createSession(c: AppContext, userId: string): Promise<{ id: string; expiresAt: string }> {
  const id = token(32);
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await exec(c, 'INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', id, userId, createdAt, expiresAt);
  return { id, expiresAt };
}

export async function resolveUser(c: AppContext): Promise<SessionUser | null> {
  let sid = readCookie(c.req.header('cookie'), SESSION_COOKIE);
  const authHeader = c.req.header('authorization');
  if (!sid && authHeader?.startsWith('Bearer ')) sid = authHeader.slice(7).trim();
  if (!sid) return null;
  const row = await one<SessionUser & { expires_at: string }>(
    c,
    `SELECT u.id, u.email, u.name, u.role, u.status, s.expires_at AS expires_at
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
    sid,
  );
  if (!row) return null;
  if (Date.parse(row.expires_at) < Date.now() || row.status !== 'active') {
    await exec(c, 'DELETE FROM sessions WHERE id = ?', sid);
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, role: row.role, status: row.status };
}

export function setSessionCookie(c: AppContext, sessionId: string): void {
  const secure = new URL(c.req.url).protocol === 'https:' ? '; Secure' : '';
  c.header('Set-Cookie', `${SESSION_COOKIE}=${sessionId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`);
}

export function clearSessionCookie(c: AppContext): void {
  c.header('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export function currentUser(c: AppContext): SessionUser {
  const user = c.get('user');
  if (!user) fail('Sign in to continue.', 401);
  return user;
}

export function requireRole(c: AppContext, ...roles: Role[]): SessionUser {
  const user = currentUser(c);
  if (!roles.includes(user.role)) fail('You do not have permission to perform this action.', 403);
  return user;
}

/* ------------------------------------------------------------------ */
/* Audit + notifications                                              */
/* ------------------------------------------------------------------ */

export async function audit(c: AppContext, actorId: string | null, action: string, entityType: string, entityId: string | null, detail = ''): Promise<void> {
  try {
    await exec(c, 'INSERT INTO audit_log (id, actor_id, action, entity_type, entity_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      uid('log'), actorId, action, entityType, entityId, detail.slice(0, 400), nowIso());
  } catch {
    /* audit is best-effort, never blocks the request */
  }
}

/**
 * In-app notification. `link` is an optional in-app route so the bell can deep-link
 * (for example straight to an assessment), and `channel` records how it was produced.
 */
export async function notify(c: AppContext, userId: string, kind: string, title: string, body = '', link = '', channel = 'in_app'): Promise<void> {
  try {
    await exec(c, 'INSERT INTO notifications (id, user_id, kind, title, body, link, channel, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      uid('ntf'), userId, kind, title.slice(0, 160), body.slice(0, 400), link.slice(0, 200), channel, nowIso());
  } catch {
    /* notifications are best-effort */
  }
}

/* ------------------------------------------------------------------ */
/* Access control                                                     */
/* ------------------------------------------------------------------ */

export type ClassroomRow = {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  subject: string;
  archived: number;
  created_at: string;
  updated_at: string;
};

export async function getClassroom(c: AppContext, id: string): Promise<ClassroomRow> {
  const row = await one<ClassroomRow>(c, 'SELECT * FROM classrooms WHERE id = ?', id);
  if (!row) fail('Classroom not found.', 404);
  return row;
}

export async function membership(c: AppContext, classroomId: string, userId: string) {
  return one<{ id: string; role: string; room_id: string | null }>(
    c, 'SELECT id, role, room_id FROM memberships WHERE classroom_id = ? AND user_id = ?', classroomId, userId,
  );
}

export async function assertClassroomTeacher(c: AppContext, classroomId: string): Promise<ClassroomRow> {
  const user = currentUser(c);
  const classroom = await getClassroom(c, classroomId);
  if (classroom.owner_id !== user.id) fail('Only the classroom owner can manage it.', 403);
  return classroom;
}

/** Owner, co-teacher or enrolled student. */
export async function assertClassroomAccess(c: AppContext, classroomId: string): Promise<{ classroom: ClassroomRow; member: { role: string; room_id: string | null } | null }> {
  const user = currentUser(c);
  const classroom = await getClassroom(c, classroomId);
  if (classroom.owner_id === user.id) return { classroom, member: { role: 'teacher', room_id: null } };
  const row = await membership(c, classroomId, user.id);
  if (!row) fail('You are not a member of this classroom.', 403);
  return { classroom, member: { role: row.role, room_id: row.room_id } };
}

export function isTeacherOf(member: { role: string } | null): boolean {
  return member?.role === 'teacher';
}

/* ------------------------------------------------------------------ */
/* Assessment state helpers                                           */
/* ------------------------------------------------------------------ */

export type TestRow = {
  id: string;
  owner_id: string;
  classroom_id: string;
  title: string;
  description: string;
  mode: 'learning' | 'test';
  start_at: string | null;
  end_at: string | null;
  duration_minutes: number;
  attempt_limit: number;
  pass_mark: number;
  reveal_policy: 'immediate' | 'after_end' | 'manual' | 'never';
  show_review: number;
  shuffle: number;
  late_entry: number;
  // Added by migration 0003. Optional so older rows/objects still typecheck.
  recurrence?: 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly';
  recurrence_until?: string | null;
  difficulty_mix?: string;
  randomize_options?: number;
  series_id?: string | null;
  published_at: string | null;
  closed_at: string | null;
  answers_released_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TestPhase = 'draft' | 'scheduled' | 'live' | 'closed';

/** Server-trusted phase; never derived from a client clock. */
export function testPhase(test: TestRow, now = Date.now()): TestPhase {
  if (test.closed_at) return 'closed';
  if (!test.published_at) return 'draft';
  if (test.start_at && now < Date.parse(test.start_at)) return 'scheduled';
  if (test.end_at && now > Date.parse(test.end_at)) return 'closed';
  return 'live';
}

export function answersReleasable(test: TestRow, now = Date.now()): boolean {
  if (test.answers_released_at) return true;
  if (test.reveal_policy === 'never') return false;
  if (test.reveal_policy === 'immediate') return true;
  if (test.reveal_policy === 'after_end') return Boolean(test.end_at && now >= Date.parse(test.end_at));
  return false;
}

export function attemptExpiry(test: TestRow, startedAt: number): string {
  const durationMs = Math.max(1, test.duration_minutes) * 60000;
  const end = test.end_at ? Date.parse(test.end_at) : Number.POSITIVE_INFINITY;
  return new Date(Math.min(startedAt + durationMs, end)).toISOString();
}

export type QuestionRow = {
  id: string;
  owner_id: string;
  book_id: string | null;
  material_id: string | null;
  type: 'mcq' | 'true_false';
  chapter: string;
  prompt: string;
  options: string;
  answer: string;
  explanation: string;
  difficulty: string;
  source_ref: string;
  status: 'draft' | 'approved' | 'rejected';
  created_at: string;
};

export function optionsOf(question: { options: string }): string[] {
  try {
    const parsed = JSON.parse(question.options);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/** Student-safe question: no answer key, no explanation, no grading metadata. */
export function safeQuestion(row: QuestionRow, position: number, marks: number) {
  return {
    id: row.id,
    position,
    marks,
    type: row.type,
    chapter: row.chapter,
    prompt: row.prompt,
    options: optionsOf(row),
    difficulty: row.difficulty,
  };
}

export function normalizeEmail(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

export function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) && value.length <= 190;
}

export function text(value: unknown, max = 500): string {
  return String(value ?? '').trim().slice(0, max);
}

export function isoOrNull(value: unknown): string | null {
  if (!value) return null;
  const time = Date.parse(String(value));
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

