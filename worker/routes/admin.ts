import { Hono } from 'hono';
import { all, audit, exec, fail, nowIso, one, requireRole, text, type AppEnv } from '../lib';
import { intSetting, loadPlatformSettings, saveSettings, settingsForAdmin, studentCapacity } from '../settings';

const admin = new Hono<AppEnv>();

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */

admin.get('/admin/overview', async c => {
  requireRole(c, 'admin');
  const [users, classrooms, materials, tests, attempts, today, auditRows, topClassrooms, books, sessions] = await Promise.all([
    all<{ role: string; status: string; n: number }>(c, 'SELECT role, status, COUNT(*) AS n FROM users GROUP BY role, status'),
    one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM classrooms'),
    one<{ n: number; bytes: number }>(c, 'SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM materials'),
    one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM tests'),
    one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM attempts WHERE status = ?', 'submitted'),
    one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM attempts WHERE status = ? AND submitted_at >= ?', 'submitted', new Date(Date.now() - 86400000).toISOString()),
    all<{ id: string; action: string; entity_type: string; entity_id: string; detail: string; created_at: string; actor: string | null }>(c,
      `SELECT a.id, a.action, a.entity_type, a.entity_id, a.detail, a.created_at, u.name AS actor
       FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC LIMIT 20`),
    all<{ id: string; name: string; owner: string; students: number; attempts: number }>(c,
      `SELECT c.id, c.name, u.name AS owner,
        (SELECT COUNT(*) FROM memberships m WHERE m.classroom_id = c.id AND m.role = 'student') AS students,
        (SELECT COUNT(*) FROM attempts a JOIN tests t ON t.id = a.test_id WHERE t.classroom_id = c.id AND a.status = 'submitted') AS attempts
       FROM classrooms c JOIN users u ON u.id = c.owner_id ORDER BY students DESC LIMIT 5`),
    one<{ total: number; published: number }>(c,
      `SELECT COUNT(*) AS total, SUM(CASE WHEN publish_status = 'published' THEN 1 ELSE 0 END) AS published FROM books`),
    // Live sessions are the real "who is signed in right now" signal; expired rows are
    // ignored so the number matches what resolveUser would accept.
    one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM sessions WHERE expires_at > ?', nowIso()),
  ]);
  const byRole = (role: string) => users.filter(row => row.role === role).reduce((sum, row) => sum + Number(row.n), 0);
  return c.json({
    users: { total: users.reduce((sum, row) => sum + Number(row.n), 0), admins: byRole('admin'), teachers: byRole('teacher'), students: byRole('student'), suspended: users.filter(row => row.status === 'suspended').reduce((sum, row) => sum + Number(row.n), 0) },
    classrooms: Number(classrooms?.n ?? 0),
    materials: { count: Number(materials?.n ?? 0), bytes: Number(materials?.bytes ?? 0) },
    tests: Number(tests?.n ?? 0),
    submissions: Number(attempts?.n ?? 0),
    submissionsToday: Number(today?.n ?? 0),
    books: { total: Number(books?.total ?? 0), published: Number(books?.published ?? 0) },
    activeSessions: Number(sessions?.n ?? 0),
    recentAudit: auditRows,
    topClassrooms,
  });
});

/* ------------------------------------------------------------------ */
/* Accounts                                                            */
/* ------------------------------------------------------------------ */

admin.get('/admin/users', async c => {
  requireRole(c, 'admin');
  const settings = await loadPlatformSettings(c);
  const pageSize = intSetting(settings, 'admin_page_size');
  const q = (c.req.query('q') ?? '').trim().toLowerCase();
  const role = c.req.query('role') ?? '';
  const status = c.req.query('status') ?? '';

  // Filters are built with bound parameters (never string-interpolated user input) so
  // the list can be sliced server-side instead of silently truncating at 200 rows.
  const conditions: string[] = [];
  const binds: unknown[] = [];
  if (q) {
    conditions.push('(LOWER(u.name) LIKE ? OR LOWER(u.email) LIKE ?)');
    binds.push('%' + q + '%', '%' + q + '%');
  }
  if (['admin', 'teacher', 'student'].includes(role)) {
    conditions.push('u.role = ?');
    binds.push(role);
  }
  if (['active', 'suspended'].includes(status)) {
    conditions.push('u.status = ?');
    binds.push(status);
  }
  const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';

  const totalRow = await one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM users u' + where, ...binds);
  const total = Number(totalRow?.n ?? 0);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, Math.max(1, Number(c.req.query('page') ?? 1) || 1));

  const rows = await all<{
    id: string; email: string; name: string; role: string; status: string; created_at: string;
    profession: string; organization: string; last_login_at: string | null; student_limit: number | null;
    classrooms: number; attempts: number; active_sessions: number;
  }>(c,
    `SELECT u.id, u.email, u.name, u.role, u.status, u.created_at, u.profession, u.organization,
      u.last_login_at, u.student_limit,
      (SELECT COUNT(*) FROM classrooms c WHERE c.owner_id = u.id) AS classrooms,
      (SELECT COUNT(*) FROM attempts a WHERE a.student_id = u.id AND a.status = 'submitted') AS attempts,
      (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS active_sessions
     FROM users u${where}
     ORDER BY COALESCE(u.last_login_at, u.created_at) DESC, u.created_at DESC
     LIMIT ? OFFSET ?`,
    nowIso(), ...binds, pageSize, (page - 1) * pageSize);
  return c.json({ users: rows, page, pageSize, total, pages });
});

/** Per-account drill-down: licence, sessions, classroom footprint and recent actions. */
admin.get('/admin/users/:id', async c => {
  requireRole(c, 'admin');
  const id = c.req.param('id');
  const user = await one<{
    id: string; email: string; name: string; role: string; status: string; created_at: string;
    profession: string; organization: string; last_login_at: string | null; student_limit: number | null;
  }>(c,
    'SELECT id, email, name, role, status, created_at, profession, organization, last_login_at, student_limit FROM users WHERE id = ?', id);
  if (!user) fail('User not found.', 404);

  const [sessions, classrooms, events] = await Promise.all([
    all<{ id: string; created_at: string; expires_at: string }>(c,
      'SELECT id, created_at, expires_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 10', id),
    all<{ id: string; name: string; students: number; created_at: string }>(c,
      `SELECT c.id, c.name,
        (SELECT COUNT(*) FROM memberships m WHERE m.classroom_id = c.id AND m.role = 'student') AS students, c.created_at
       FROM classrooms c WHERE c.owner_id = ? ORDER BY c.created_at DESC`, id),
    all<{ id: string; action: string; detail: string; created_at: string }>(c,
      'SELECT id, action, detail, created_at FROM audit_log WHERE actor_id = ? ORDER BY created_at DESC LIMIT 12', id),
  ]);
  return c.json({
    user,
    // A teacher's licence numbers are calculated from real memberships, never from a
    // stored counter, so they cannot drift.
    capacity: user.role === 'teacher' ? await studentCapacity(c, id) : null,
    sessions: sessions.map(row => ({ ...row, active: Date.parse(row.expires_at) > Date.now() })),
    classrooms,
    events,
  });
});

/**
 * Paged activity for one account. The drill-down modal previously showed only the
 * newest 12 rows with no way to reach older ones; this endpoint pages that list
 * with the platform's `audit_page_size` setting.
 */
admin.get('/admin/users/:id/events', async c => {
  requireRole(c, 'admin');
  const id = c.req.param('id');
  const pageSize = intSetting(await loadPlatformSettings(c), 'audit_page_size');
  const totalRow = await one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM audit_log WHERE actor_id = ?', id);
  const total = Number(totalRow?.n ?? 0);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, Math.max(1, Number(c.req.query('page') ?? 1) || 1));
  const rows = await all(c,
    `SELECT id, action, entity_type, entity_id, detail, created_at FROM audit_log
     WHERE actor_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    id, pageSize, (page - 1) * pageSize);
  return c.json({ events: rows, page, pageSize, total, pages });
});

admin.patch('/admin/users/:id', async c => {
  const me = requireRole(c, 'admin');
  const targetId = c.req.param('id');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const target = await one<{
    id: string; role: string; status: string; name: string; profession: string; organization: string; student_limit: number | null;
  }>(c, 'SELECT id, role, status, name, profession, organization, student_limit FROM users WHERE id = ?', targetId);
  if (!target) fail('User not found.', 404);
  if (targetId === me.id && (body.role !== undefined || body.status !== undefined)) {
    fail('You cannot change your own role or account status.', 400);
  }
  const role = body.role === undefined ? target.role : String(body.role);
  if (!['admin', 'teacher', 'student'].includes(role)) fail('Choose a valid role.', 400);
  const status = body.status === undefined ? target.status : String(body.status);
  if (!['active', 'suspended'].includes(status)) fail('Choose a valid account status.', 400);
  if (target.role === 'admin' && role !== 'admin') {
    const admins = await one<{ n: number }>(c, "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active'");
    if (Number(admins?.n ?? 0) <= 1) fail('At least one active platform administrator must remain.', 409);
  }
  const name = body.name === undefined ? target.name : text(body.name, 80);
  if (!name) fail('Name cannot be empty.', 400);
  const profession = body.profession === undefined ? target.profession : text(body.profession, 80);
  const organization = body.organization === undefined ? target.organization : text(body.organization, 120);

  // Student licence override: null restores the platform default, a positive integer
  // grants this teacher an individual cap. Zero is rejected so a teacher is never
  // silently locked out by a typo.
  let studentLimit = target.student_limit;
  if (body.studentLimit !== undefined) {
    if (body.studentLimit === null || body.studentLimit === '') studentLimit = null;
    else {
      const parsed = Number(body.studentLimit);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100000) fail('Enter a student limit between 1 and 100000, or leave it empty to use the platform default.', 400);
      studentLimit = parsed;
    }
  }

  await exec(c,
    'UPDATE users SET role = ?, status = ?, name = ?, profession = ?, organization = ?, student_limit = ? WHERE id = ?',
    role, status, name, profession, organization, studentLimit, targetId);
  if (status === 'suspended') await exec(c, 'DELETE FROM sessions WHERE user_id = ?', targetId);
  await audit(c, me.id, 'admin.user.update', 'user', targetId,
    role + '/' + status + (studentLimit === null ? '' : ' · limit ' + studentLimit));
  return c.json({ ok: true, studentLimit });
});

/* ------------------------------------------------------------------ */
/* Audit log                                                           */
/* ------------------------------------------------------------------ */

admin.get('/admin/audit', async c => {
  requireRole(c, 'admin');
  const pageSize = intSetting(await loadPlatformSettings(c), 'audit_page_size');
  const totalRow = await one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM audit_log');
  const total = Number(totalRow?.n ?? 0);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, Math.max(1, Number(c.req.query('page') ?? 1) || 1));
  const rows = await all(c,
    `SELECT a.id, a.action, a.entity_type, a.entity_id, a.detail, a.created_at, u.name AS actor
     FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
     ORDER BY a.created_at DESC LIMIT ? OFFSET ?`, pageSize, (page - 1) * pageSize);
  return c.json({ events: rows, page, pageSize, total, pages });
});

/* ------------------------------------------------------------------ */
/* Platform settings                                                   */
/* ------------------------------------------------------------------ */

admin.get('/admin/settings', async c => {
  requireRole(c, 'admin');
  return c.json({ settings: await settingsForAdmin(c) });
});

admin.put('/admin/settings', async c => {
  const me = requireRole(c, 'admin');
  const body = (await c.req.json().catch(() => ({}))) as { values?: Record<string, unknown> };
  if (!body.values || typeof body.values !== 'object') fail('Send the settings you want to change.', 400);
  await saveSettings(c, me.id, body.values);
  await audit(c, me.id, 'admin.settings', 'platform', null, Object.keys(body.values).join(', '));
  return c.json({ settings: await settingsForAdmin(c) });
});

/* ------------------------------------------------------------------ */
/* Book publish queue                                                  */
/* ------------------------------------------------------------------ */

admin.get('/admin/books', async c => {
  requireRole(c, 'admin');
  const pageSize = intSetting(await loadPlatformSettings(c), 'admin_page_size');
  const status = c.req.query('status') ?? 'all';
  const where = ['published', 'draft'].includes(status) ? ' WHERE b.publish_status = ?' : '';
  const binds = where ? [status] : [];
  const totalRow = await one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM books b' + where, ...binds);
  const total = Number(totalRow?.n ?? 0);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, Math.max(1, Number(c.req.query('page') ?? 1) || 1));
  const rows = await all(c,
    `SELECT b.id, b.title, b.subject, b.grade, b.language, b.section_count, b.created_at,
      b.publish_status, b.visibility, b.published_at, b.owner_id,
      u.name AS owner, u.role AS owner_role,
      (SELECT COUNT(*) FROM questions q WHERE q.book_id = b.id) AS questions
     FROM books b JOIN users u ON u.id = b.owner_id${where}
     ORDER BY b.created_at DESC LIMIT ? OFFSET ?`,
    ...binds, pageSize, (page - 1) * pageSize);
  return c.json({ books: rows, page, pageSize, total, pages });
});

/**
 * Administrator moderation of the publish queue. Kept separate from the teacher route
 * because an administrator may publish or unpublish any book, not only their own.
 */
admin.post('/admin/books/:id/publish', async c => {
  const me = requireRole(c, 'admin');
  const book = await one<{ id: string; owner_id: string; title: string; publish_status: string; visibility: string; published_at: string | null }>(c,
    'SELECT id, owner_id, title, publish_status, visibility, published_at FROM books WHERE id = ?', c.req.param('id'));
  if (!book) fail('Book not found.', 404);
  const body = (await c.req.json().catch(() => ({}))) as { published?: boolean; visibility?: string };
  const published = body.published === undefined ? book.publish_status !== 'published' : Boolean(body.published);
  const visibility = ['teachers', 'students', 'all'].includes(String(body.visibility))
    ? String(body.visibility)
    : book.visibility === 'private' ? 'teachers' : book.visibility;
  await exec(c,
    `UPDATE books SET publish_status = ?, visibility = ?, published_at = ?, published_by = ? WHERE id = ?`,
    published ? 'published' : 'draft', visibility, published ? nowIso() : book.published_at ?? null,
    published ? me.id : null, book.id);
  await audit(c, me.id, published ? 'book.publish' : 'book.unpublish', 'book', book.id, book.title + ' → ' + visibility);
  return c.json({ ok: true, published, visibility });
});

/**
 * Marketplace price control. Administrators moderate prices (for example a promotional
 * free listing) without taking ownership of the teacher's book.
 */
admin.patch('/admin/books/:id/pricing', async c => {
  const me = requireRole(c, 'admin');
  const book = await one<{ id: string; title: string; pricing_type: string; price_amount: number; currency: string }>(c,
    'SELECT id, title, pricing_type, price_amount, currency FROM books WHERE id = ?', c.req.param('id'));
  if (!book) fail('Book not found.', 404);
  const body = (await c.req.json().catch(() => ({}))) as { pricingType?: string; priceAmount?: number; currency?: string };
  const pricingType = body.pricingType === 'paid' ? 'paid' : body.pricingType === 'free' ? 'free' : book.pricing_type;
  const price = body.priceAmount === undefined ? Number(book.price_amount) : Number(body.priceAmount);
  if (!Number.isFinite(price) || price < 0) fail('Enter a valid price.', 400);
  if (pricingType === 'paid' && price <= 0) fail('A paid book needs a price above zero.', 400);
  await exec(c, 'UPDATE books SET pricing_type = ?, price_amount = ?, currency = ? WHERE id = ?',
    pricingType, pricingType === 'free' ? 0 : price,
    body.currency ? String(body.currency).toUpperCase().slice(0, 4) : book.currency, book.id);
  await audit(c, me.id, 'admin.book.pricing', 'book', book.id, pricingType + ' ' + price);
  return c.json({ ok: true, pricingType, priceAmount: pricingType === 'free' ? 0 : price });
});

export default admin;
