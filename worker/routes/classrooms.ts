import { Hono } from 'hono';
import {
  all, assertClassroomAccess, assertClassroomTeacher, audit, currentUser, exec, fail, getClassroom, isTeacherOf,
  membership, normalizeEmail, notify, nowIso, one, text, token, uid, validEmail,
  type AppEnv,
} from '../lib';
import { assertClassroomAllowance, assertSeatAllowance, entitlementsFor } from '../plans';

const classrooms = new Hono<AppEnv>();

type Summary = {
  id: string; name: string; description: string; subject: string; archived: number; ownerName: string;
  role: string; students: number; rooms: number; materials: number; tests: number; created_at: string;
};

async function summaries(c: Parameters<typeof all>[0], userId: string, role: string): Promise<Summary[]> {
  const rows = role === 'admin'
    ? await all<Summary>(c, `SELECT c.*, u.name AS ownerName, 'admin' AS role FROM classrooms c JOIN users u ON u.id = c.owner_id ORDER BY c.created_at DESC`)
    : await all<Summary>(c,
      `SELECT c.*, u.name AS ownerName,
        CASE WHEN c.owner_id = ? THEN 'teacher' ELSE m.role END AS role
       FROM classrooms c JOIN users u ON u.id = c.owner_id
       JOIN memberships m ON m.classroom_id = c.id AND m.user_id = ?
       WHERE 1 = 1
       UNION
       SELECT c.*, u.name AS ownerName, 'teacher' AS role
       FROM classrooms c JOIN users u ON u.id = c.owner_id
       WHERE c.owner_id = ?`,
      userId, userId, userId,
    );
  const counts = await all<{ classroom_id: string; students: number; rooms: number; materials: number; tests: number }>(c,
    `SELECT c.id AS classroom_id,
      (SELECT COUNT(*) FROM memberships m WHERE m.classroom_id = c.id AND m.role = 'student') AS students,
      (SELECT COUNT(*) FROM rooms r WHERE r.classroom_id = c.id) AS rooms,
      (SELECT COUNT(*) FROM material_shares s WHERE s.classroom_id = c.id) AS materials,
      (SELECT COUNT(*) FROM tests t WHERE t.classroom_id = c.id) AS tests
     FROM classrooms c`,
  );
  const byId = new Map(counts.map(row => [row.classroom_id, row]));
  return rows.map(row => {
    const count = byId.get(row.id);
    return {
      id: row.id, name: row.name, description: row.description, subject: row.subject, archived: Number(row.archived),
      ownerName: row.ownerName, role: row.role, students: Number(count?.students ?? 0), rooms: Number(count?.rooms ?? 0),
      materials: Number(count?.materials ?? 0), tests: Number(count?.tests ?? 0), created_at: row.created_at,
    };
  });
}

classrooms.get('/classrooms', async c => {
  const user = currentUser(c);
  const rows = await summaries(c, user.id, user.role);
  return c.json({ classrooms: rows });
});

classrooms.post('/classrooms', async c => {
  const user = currentUser(c);
  if (!['teacher', 'admin'].includes(user.role)) fail('Only teachers and administrators can create classrooms.', 403);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = text(body.name, 120);
  if (name.length < 2) fail('Give the classroom a name.', 400);
  // Plan enforcement is server-side: the browser cannot bypass the classroom cap by
  // calling the API directly. Archived classrooms do not count against the plan.
  await assertClassroomAllowance(c, user);
  const id = uid('cls');
  await exec(c, 'INSERT INTO classrooms (id, owner_id, name, description, subject, archived, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    id, user.id, name, text(body.description, 600), text(body.subject, 80), nowIso(), nowIso());
  await audit(c, user.id, 'classroom.create', 'classroom', id, name);
  return c.json({ classroom: { id, name, description: text(body.description, 600), subject: text(body.subject, 80), archived: 0, role: 'teacher', students: 0, rooms: 0, materials: 0, tests: 0, ownerName: user.name } }, 201);
});

classrooms.get('/classrooms/:id', async c => {
  const { classroom, member } = await assertClassroomAccess(c, c.req.param('id'));
  const teacher = classroom.owner_id === currentUser(c).id || isTeacherOf(member);
  const [rooms, members, invitations, materials, tests] = await Promise.all([
    all(c, `SELECT r.id, r.name, r.description, r.created_at,
      (SELECT COUNT(*) FROM memberships m WHERE m.room_id = r.id) AS members
      FROM rooms r WHERE r.classroom_id = ? ORDER BY r.created_at`, classroom.id),
    all<{ id: string; user_id: string; name: string; email: string; role: string; room_id: string | null; room: string | null; joined_at: string }>(c,
      `SELECT m.id, u.id AS user_id, u.name, u.email, m.role, m.room_id, r.name AS room, m.created_at AS joined_at
       FROM memberships m JOIN users u ON u.id = m.user_id LEFT JOIN rooms r ON r.id = m.room_id
       WHERE m.classroom_id = ? ORDER BY m.role, u.name`, classroom.id),
    all(c, `SELECT id, email, room_id, status, token, expires_at, created_at, accepted_at FROM invitations WHERE classroom_id = ? ORDER BY created_at DESC`, classroom.id),
    all(c, `SELECT s.id AS share_id, s.created_at AS shared_at, m.id, m.title, m.file_name, m.mime_type, m.size, m.status
      FROM material_shares s JOIN materials m ON m.id = s.material_id WHERE s.classroom_id = ? ORDER BY s.created_at DESC`, classroom.id),
    all(c, `SELECT t.id, t.title, t.mode, t.start_at, t.end_at, t.duration_minutes, t.attempt_limit, t.published_at, t.closed_at, t.answers_released_at,
      (SELECT COUNT(*) FROM test_questions tq WHERE tq.test_id = t.id) AS questions,
      (SELECT COUNT(*) FROM attempts a WHERE a.test_id = t.id AND a.status = 'submitted') AS submissions
      FROM tests t WHERE t.classroom_id = ? ORDER BY t.created_at DESC`, classroom.id),
  ]);
  return c.json({
    classroom: { ...classroom, archived: Number(classroom.archived), isOwner: classroom.owner_id === currentUser(c).id, canManage: teacher },
    rooms, members: teacher ? members : members.filter(row => row.user_id === currentUser(c).id),
    invitations: teacher ? invitations : [],
    materials, tests,
    // Live seat usage for the owner so the invitation card can show "3 of 10 seats".
    // Numbers come from the plan entitlement engine, not from a hardcoded cap.
    studentCapacity: teacher
      ? await (async () => {
        const entitlements = await entitlementsFor(c, { id: classroom.owner_id, role: 'teacher' });
        return {
          limit: entitlements.seats.limit,
          override: null,
          used: entitlements.seats.used,
          pending: 0,
          remaining: entitlements.seats.remaining,
          source: entitlements.seats.source,
          perClassroom: entitlements.seats.perClassroom,
          maxClassrooms: entitlements.seats.maxClassrooms,
          plan: entitlements.planName,
        };
      })()
      : null,
  });
});

classrooms.patch('/classrooms/:id', async c => {
  const user = currentUser(c);
  const classroom = await assertClassroomTeacher(c, c.req.param('id'));
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = body.name === undefined ? classroom.name : text(body.name, 120);
  if (name.length < 2) fail('Give the classroom a name.', 400);
  await exec(c, 'UPDATE classrooms SET name = ?, description = ?, subject = ?, archived = ?, updated_at = ? WHERE id = ?',
    name,
    body.description === undefined ? classroom.description : text(body.description, 600),
    body.subject === undefined ? classroom.subject : text(body.subject, 80),
    body.archived === undefined ? classroom.archived : (body.archived ? 1 : 0),
    nowIso(), classroom.id);
  await audit(c, user.id, 'classroom.update', 'classroom', classroom.id, name);
  return c.json({ ok: true });
});

classrooms.delete('/classrooms/:id', async c => {
  const user = currentUser(c);
  const classroom = await assertClassroomTeacher(c, c.req.param('id'));
  const attempts = await one<{ n: number }>(c,
    'SELECT COUNT(*) AS n FROM attempts a JOIN tests t ON t.id = a.test_id WHERE t.classroom_id = ? AND a.status = ?', classroom.id, 'submitted');
  if (Number(attempts?.n ?? 0) > 0) fail('This classroom has submitted assessment history. Archive it instead of deleting it.', 409);
  await exec(c, 'DELETE FROM classrooms WHERE id = ?', classroom.id);
  await audit(c, user.id, 'classroom.delete', 'classroom', classroom.id, classroom.name);
  return c.json({ ok: true });
});

/* ------------------------------- rooms ------------------------------ */

classrooms.post('/classrooms/:id/rooms', async c => {
  const user = currentUser(c);
  const classroom = await assertClassroomTeacher(c, c.req.param('id'));
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = text(body.name, 80);
  if (name.length < 2) fail('Give the room a name.', 400);
  const id = uid('room');
  await exec(c, 'INSERT INTO rooms (id, classroom_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)',
    id, classroom.id, name, text(body.description, 300), nowIso());
  await audit(c, user.id, 'room.create', 'room', id, name);
  return c.json({ room: { id, name, description: text(body.description, 300), members: 0 } }, 201);
});

classrooms.patch('/rooms/:id', async c => {
  const user = currentUser(c);
  const room = await one<{ id: string; classroom_id: string; name: string; description: string }>(c, 'SELECT id, classroom_id, name, description FROM rooms WHERE id = ?', c.req.param('id'));
  if (!room) fail('Room not found.', 404);
  await assertClassroomTeacher(c, room.classroom_id);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = body.name === undefined ? room.name : text(body.name, 80);
  if (name.length < 2) fail('Give the room a name.', 400);
  await exec(c, 'UPDATE rooms SET name = ?, description = ? WHERE id = ?', name,
    body.description === undefined ? room.description : text(body.description, 300), room.id);
  await audit(c, user.id, 'room.update', 'room', room.id, name);
  return c.json({ ok: true });
});

classrooms.delete('/rooms/:id', async c => {
  const user = currentUser(c);
  const room = await one<{ id: string; classroom_id: string }>(c, 'SELECT id, classroom_id FROM rooms WHERE id = ?', c.req.param('id'));
  if (!room) fail('Room not found.', 404);
  await assertClassroomTeacher(c, room.classroom_id);
  await exec(c, 'UPDATE memberships SET room_id = NULL WHERE room_id = ?', room.id);
  await exec(c, 'DELETE FROM rooms WHERE id = ?', room.id);
  await audit(c, user.id, 'room.delete', 'room', room.id);
  return c.json({ ok: true });
});

/* --------------------------- participants --------------------------- */

classrooms.get('/classrooms/:id/participants', async c => {
  const user = currentUser(c);
  const classroom = await getClassroom(c, c.req.param('id'));
  if (classroom.owner_id !== user.id) fail('Only the classroom owner can view participants.', 403);
  const rows = await all(c,
    `SELECT m.id, u.id AS user_id, u.name, u.email, m.role, m.room_id, r.name AS room, m.created_at AS joined_at
     FROM memberships m JOIN users u ON u.id = m.user_id LEFT JOIN rooms r ON r.id = m.room_id
     WHERE m.classroom_id = ? ORDER BY m.created_at`, classroom.id);
  return c.json({ participants: rows });
});

classrooms.post('/classrooms/:id/invitations', async c => {
  const user = currentUser(c);
  const classroom = await assertClassroomTeacher(c, c.req.param('id'));
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const email = normalizeEmail(body.email);
  if (!validEmail(email)) fail('Enter a valid student email address.', 400);
  if (body.roomId) {
    const room = await one(c, 'SELECT id FROM rooms WHERE id = ? AND classroom_id = ?', String(body.roomId), classroom.id);
    if (!room) fail('Choose a room that belongs to this classroom.', 400);
  }
  const existing = await one<{ id: string }>(c,
    `SELECT m.id FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.classroom_id = ? AND u.email = ?`, classroom.id, email);
  if (existing) fail('That person is already a participant in this classroom.', 409);

  // Plan enforcement (server-side, so the cap cannot be bypassed with a direct API call).
  // Pending invitations count as reserved seats; the cap is per classroom, from the
  // owner's active plan (or the free allowance from platform_settings).
  await assertSeatAllowance(c, classroom, { includePending: true });

  const inviteToken = token(24);
  const id = uid('inv');
  const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
  await exec(c, `INSERT INTO invitations (id, classroom_id, email, room_id, token, status, invited_by, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
    id, classroom.id, email, body.roomId ? String(body.roomId) : null, inviteToken, user.id, expiresAt, nowIso());
  const student = await one<{ id: string }>(c, 'SELECT id FROM users WHERE email = ?', email);
  if (student) {
    await notify(c, student.id, 'invitation.received', 'You are invited to ' + classroom.name, 'Open the invitation link to join the classroom.');
  }
  await audit(c, user.id, 'invitation.create', 'classroom', classroom.id, email);
  return c.json({ invitation: { id, email, roomId: body.roomId ?? null, status: 'pending', expiresAt, token: inviteToken }, path: '/invite/' + inviteToken }, 201);
});

classrooms.get('/classrooms/:id/invitations', async c => {
  const classroom = await assertClassroomTeacher(c, c.req.param('id'));
  const rows = await all(c, 'SELECT id, email, room_id, status, token, expires_at, created_at, accepted_at FROM invitations WHERE classroom_id = ? ORDER BY created_at DESC', classroom.id);
  return c.json({ invitations: rows });
});

classrooms.delete('/invitations/:id', async c => {
  const user = currentUser(c);
  const row = await one<{ id: string; classroom_id: string; status: string }>(c, 'SELECT id, classroom_id, status FROM invitations WHERE id = ?', c.req.param('id'));
  if (!row) fail('Invitation not found.', 404);
  await assertClassroomTeacher(c, row.classroom_id);
  if (row.status === 'accepted') fail('This invitation was already accepted; remove the participant instead.', 409);
  await exec(c, `UPDATE invitations SET status = 'revoked' WHERE id = ?`, row.id);
  await audit(c, user.id, 'invitation.revoke', 'invitation', row.id);
  return c.json({ ok: true });
});

classrooms.patch('/classrooms/:id/members/:userId', async c => {
  const user = currentUser(c);
  const classroom = await assertClassroomTeacher(c, c.req.param('id'));
  const body = (await c.req.json().catch(() => ({}))) as { roomId?: string | null };
  if (body.roomId) {
    const room = await one(c, 'SELECT id FROM rooms WHERE id = ? AND classroom_id = ?', String(body.roomId), classroom.id);
    if (!room) fail('Choose a room from this classroom.', 400);
  }
  const target = await membership(c, classroom.id, c.req.param('userId'));
  if (!target) fail('Participant not found.', 404);
  await exec(c, 'UPDATE memberships SET room_id = ? WHERE id = ?', body.roomId ? String(body.roomId) : null, target.id);
  await audit(c, user.id, 'member.room', 'classroom', classroom.id, c.req.param('userId'));
  return c.json({ ok: true });
});

classrooms.delete('/classrooms/:id/members/:userId', async c => {
  const user = currentUser(c);
  const classroom = await assertClassroomTeacher(c, c.req.param('id'));
  const targetId = c.req.param('userId');
  if (targetId === classroom.owner_id) fail('The classroom owner cannot be removed.', 400);
  await exec(c, 'DELETE FROM memberships WHERE classroom_id = ? AND user_id = ?', classroom.id, targetId);
  await exec(c, 'DELETE FROM attempts WHERE student_id = ? AND test_id IN (SELECT id FROM tests WHERE classroom_id = ?)', targetId, classroom.id);
  await notify(c, targetId, 'classroom.removed', 'You were removed from ' + classroom.name, 'Your access to its materials and assessments has ended.');
  await audit(c, user.id, 'member.remove', 'classroom', classroom.id, targetId);
  return c.json({ ok: true });
});

/* ---------------------------- analytics ----------------------------- */

classrooms.get('/classrooms/:id/analytics', async c => {
  const { classroom, member } = await assertClassroomAccess(c, c.req.param('id'));
  const user = currentUser(c);
  const teacher = classroom.owner_id === user.id || isTeacherOf(member);
  const students = await all<{ id: string; name: string; email: string; room: string | null; attempts: number; avg: number | null; best: number | null; last: string | null }>(c,
    `SELECT u.id, u.name, u.email, r.name AS room,
      COUNT(a.id) AS attempts, AVG(a.accuracy) AS avg, MAX(a.accuracy) AS best, MAX(a.submitted_at) AS last
     FROM memberships m JOIN users u ON u.id = m.user_id LEFT JOIN rooms r ON r.id = m.room_id
     LEFT JOIN attempts a ON a.student_id = u.id AND a.status = 'submitted'
       AND a.test_id IN (SELECT id FROM tests WHERE classroom_id = ?)
     WHERE m.classroom_id = ? AND m.role = 'student'
     GROUP BY u.id ORDER BY u.name`,
    classroom.id, classroom.id,
  );
  const tests = await all<{ id: string; title: string; submissions: number; avg: number | null; pass: number }>(c,
    `SELECT t.id, t.title,
      (SELECT COUNT(*) FROM attempts a WHERE a.test_id = t.id AND a.status = 'submitted') AS submissions,
      (SELECT AVG(a.accuracy) FROM attempts a WHERE a.test_id = t.id AND a.status = 'submitted') AS avg,
      (SELECT COUNT(*) FROM attempts a WHERE a.test_id = t.id AND a.status = 'submitted' AND a.accuracy >= t.pass_mark) AS pass
     FROM tests t WHERE t.classroom_id = ? AND t.published_at IS NOT NULL ORDER BY t.created_at DESC`,
    classroom.id,
  );
  const weakQuestions = await all<{ id: string; prompt: string; wrong: number; total: number }>(c,
    `SELECT q.id, q.prompt,
      SUM(CASE WHEN aa.is_correct = 1 THEN 0 ELSE 1 END) AS wrong, COUNT(aa.id) AS total
     FROM attempt_answers aa JOIN attempts a ON a.id = aa.attempt_id JOIN tests t ON t.id = a.test_id JOIN questions q ON q.id = aa.question_id
     WHERE t.classroom_id = ? AND a.status = 'submitted'
     GROUP BY q.id HAVING COUNT(aa.id) > 0 ORDER BY (1.0 * SUM(CASE WHEN aa.is_correct = 1 THEN 0 ELSE 1 END) / COUNT(aa.id)) DESC LIMIT 6`,
    classroom.id,
  );
  return c.json({
    students: teacher ? students : students.filter(row => row.id === user.id),
    tests: teacher ? tests : [],
    weakQuestions: teacher ? weakQuestions : [],
    isTeacher: teacher,
  });
});

export default classrooms;
