import { Hono } from 'hono';
import { all, audit, currentUser, exec, fail, one, requireRole, text, type AppEnv } from '../lib';

const admin = new Hono<AppEnv>();

admin.get('/admin/overview', async c => {
  requireRole(c, 'admin');
  const [users, classrooms, materials, tests, attempts, today, auditRows, topClassrooms] = await Promise.all([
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
  ]);
  const byRole = (role: string) => users.filter(row => row.role === role).reduce((sum, row) => sum + Number(row.n), 0);
  return c.json({
    users: { total: users.reduce((sum, row) => sum + Number(row.n), 0), admins: byRole('admin'), teachers: byRole('teacher'), students: byRole('student'), suspended: users.filter(row => row.status === 'suspended').reduce((sum, row) => sum + Number(row.n), 0) },
    classrooms: Number(classrooms?.n ?? 0),
    materials: { count: Number(materials?.n ?? 0), bytes: Number(materials?.bytes ?? 0) },
    tests: Number(tests?.n ?? 0),
    submissions: Number(attempts?.n ?? 0),
    submissionsToday: Number(today?.n ?? 0),
    recentAudit: auditRows,
    topClassrooms,
  });
});

admin.get('/admin/users', async c => {
  requireRole(c, 'admin');
  const q = (c.req.query('q') ?? '').trim().toLowerCase();
  const rows = await all<{ id: string; email: string; name: string; role: string; status: string; created_at: string; classrooms: number; attempts: number }>(c,
    `SELECT u.id, u.email, u.name, u.role, u.status, u.created_at,
      (SELECT COUNT(*) FROM classrooms c WHERE c.owner_id = u.id) AS classrooms,
      (SELECT COUNT(*) FROM attempts a WHERE a.student_id = u.id AND a.status = 'submitted') AS attempts
     FROM users u
     ${q ? 'WHERE LOWER(u.name) LIKE ? OR LOWER(u.email) LIKE ?' : ''}
     ORDER BY u.created_at DESC LIMIT 200`,
    ...(q ? ['%' + q + '%', '%' + q + '%'] : []));
  return c.json({ users: rows });
});

admin.patch('/admin/users/:id', async c => {
  const me = requireRole(c, 'admin');
  const targetId = c.req.param('id');
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const target = await one<{ id: string; role: string; status: string; name: string }>(c, 'SELECT id, role, status, name FROM users WHERE id = ?', targetId);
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
  await exec(c, 'UPDATE users SET role = ?, status = ?, name = ? WHERE id = ?', role, status, name, targetId);
  if (status === 'suspended') await exec(c, 'DELETE FROM sessions WHERE user_id = ?', targetId);
  await audit(c, me.id, 'admin.user.update', 'user', targetId, role + '/' + status);
  return c.json({ ok: true });
});

admin.get('/admin/audit', async c => {
  requireRole(c, 'admin');
  const rows = await all(c,
    `SELECT a.id, a.action, a.entity_type, a.entity_id, a.detail, a.created_at, u.name AS actor
     FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC LIMIT 100`);
  return c.json({ events: rows });
});

export default admin;
