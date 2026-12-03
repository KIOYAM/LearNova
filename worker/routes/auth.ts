import { Hono } from 'hono';
import {
  all, audit, clearSessionCookie, createSession, currentUser, exec, fail, hashPassword, membership, normalizeEmail,
  notify, nowIso, one, requireRole, setSessionCookie, text, uid, validEmail, verifyPassword,
  type AppEnv, type ClassroomRow, type Role, type SessionUser,
} from '../lib';
import { listSetting, loadPlatformSettings } from '../settings';
import { assertSeatAllowance, entitlementsFor } from '../plans';
import { dispatchDueReminders } from '../reminders';

const auth = new Hono<AppEnv>();

async function userCount(c: Parameters<typeof one>[0]): Promise<number> {
  const row = await one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM users');
  return Number(row?.n ?? 0);
}

/** Creates one in-app study nudge per day when the saved schedule is due. */
async function deliverStudyReminder(c: Parameters<typeof one>[0], userId: string) {
  try {
    const reminder = await one<{ frequency: string; time: string; timezone: string; push_enabled: number; last_sent_date: string }>(
      c, 'SELECT frequency, time, timezone, push_enabled, last_sent_date FROM reminders WHERE user_id = ?', userId);
    if (!reminder || !reminder.push_enabled || reminder.frequency === 'Off') return;
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: reminder.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
    }).formatToParts(new Date());
    const part = (type: string) => parts.find(item => item.type === type)?.value ?? '';
    const date = part('year') + '-' + part('month') + '-' + part('day');
    const clock = part('hour') + ':' + part('minute');
    const weekday = part('weekday');
    if (clock < reminder.time || reminder.last_sent_date === date) return;
    if (reminder.frequency === 'Weekdays' && ['Sat', 'Sun'].includes(weekday)) return;
    if (reminder.frequency === 'Weekly' && weekday !== 'Mon') return;
    await notify(c, userId, 'study.reminder', 'A little Learnova progress today?', 'Your next focused study session is ready when you are.');
    await exec(c, 'UPDATE reminders SET last_sent_date = ? WHERE user_id = ?', date, userId);
  } catch {
    /* A malformed reminder must never block the workspace. */
  }
}

async function sessionPayload(c: Parameters<typeof one>[0], user: SessionUser, sessionId: string) {
  const profile = await one(c, 'SELECT grade, exam, language, subjects FROM profiles WHERE user_id = ?', user.id);
  return { token: sessionId, user, profile: profile ?? null };
}

/**
 * Public list of administrator-managed teacher professions.
 * The onboarding form reads this instead of hardcoding categories in the bundle.
 */
auth.get('/auth/professions', async c => {
  const settings = await loadPlatformSettings(c);
  return c.json({ professions: listSetting(settings, 'teacher_professions') });
});

auth.post('/auth/register', async c => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = text(body.name, 80);
  const email = normalizeEmail(body.email);
  const password = String(body.password ?? '');
  const requestedRole = String(body.role ?? 'student');
  // `portal` is the entrance the account is created from (student | teacher). It must
  // agree with the role so a teacher can never be created from the student entrance.
  const portal = body.portal === undefined || body.portal === null ? null : String(body.portal);
  if (name.length < 2) fail('Enter your full name.', 400);
  if (!validEmail(email)) fail('Enter a valid email address.', 400);
  if (password.length < 8) fail('Choose a password with at least 8 characters.', 400);
  if (!['student', 'teacher'].includes(requestedRole)) fail('Choose the student or teacher role.', 400);
  if (portal && portal !== requestedRole) fail('Use the ' + (requestedRole === 'teacher' ? 'educator' : 'student') + ' entrance to create this account.', 400);

  const existing = await one(c, 'SELECT id FROM users WHERE email = ?', email);
  if (existing) fail('An account already exists for this email. Sign in instead.', 409);

  // Teacher onboarding captures a profession from the administrator-managed list plus
  // an optional organisation. Students keep both empty.
  let profession = '';
  let organization = '';
  if (requestedRole === 'teacher') {
    profession = text(body.profession, 80);
    organization = text(body.organization, 120);
    const professions = listSetting(await loadPlatformSettings(c), 'teacher_professions');
    if (!profession) fail('Choose your profession.', 400);
    if (professions.length && !professions.includes(profession)) fail('Choose a profession from the list.', 400);
  }

  const isFirstUser = (await userCount(c)) === 0;
  const role: Role = isFirstUser ? 'admin' : (requestedRole as Role);
  const id = uid('usr');
  await exec(c, 'INSERT INTO users (id, email, name, role, status, password_hash, created_at, profession, organization) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id, email, name, role, 'active', await hashPassword(password), nowIso(), profession, organization);
  await exec(c, 'INSERT INTO profiles (user_id, grade, exam, language, subjects, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    id, text(body.grade, 40), 'Personal learning', 'English', '[]', nowIso());
  const session = await createSession(c, id);
  setSessionCookie(c, session.id);
  await audit(c, id, 'user.register', 'user', id, role);
  const user: SessionUser = { id, email, name, role, status: 'active' };
  await exec(c, 'UPDATE users SET last_login_at = ? WHERE id = ?', nowIso(), id);
  return c.json(await sessionPayload(c, user, session.id), 201);
});

auth.post('/auth/login', async c => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const email = normalizeEmail(body.email);
  const password = String(body.password ?? '');
  const portal = body.portal === undefined || body.portal === null ? null : String(body.portal);
  if (!email || !password) fail('Enter your email and password.', 400);
  if (portal && !['student', 'teacher', 'admin'].includes(portal)) fail('Choose a valid sign-in entrance.', 400);
  const row = await one<{ id: string; email: string; name: string; role: Role; status: 'active' | 'suspended'; password_hash: string }>(
    c, 'SELECT id, email, name, role, status, password_hash FROM users WHERE email = ?', email,
  );
  // Credentials are checked before the entrance so a wrong-entrance message never
  // leaks whether an email exists.
  if (!row || !(await verifyPassword(password, row.password_hash))) fail('Email or password is incorrect.', 401);
  if (row.status !== 'active') fail('This account has been suspended. Contact your platform administrator.', 403);
  if (portal && row.role !== portal) {
    fail(
      portal === 'admin'
        ? 'This account is not a platform administrator. Use the student or educator entrance.'
        : 'This email is registered as ' + (row.role === 'admin' ? 'a platform administrator' : 'a ' + row.role) +
          '. Use the ' + (row.role === 'admin' ? 'platform administrator' : row.role) + ' entrance to sign in.',
      403,
    );
  }
  const session = await createSession(c, row.id);
  setSessionCookie(c, session.id);
  await exec(c, 'UPDATE users SET last_login_at = ? WHERE id = ?', nowIso(), row.id);
  await audit(c, row.id, 'user.login', 'user', row.id, portal ?? 'any');
  return c.json(await sessionPayload(c, { id: row.id, email: row.email, name: row.name, role: row.role, status: row.status }, session.id));
});

auth.post('/auth/logout', async c => {
  const user = c.get('user');
  const header = c.req.header('cookie') ?? '';
  const match = /ln_session=([^;]+)/.exec(header);
  if (match) await exec(c, 'DELETE FROM sessions WHERE id = ?', decodeURIComponent(match[1]));
  clearSessionCookie(c);
  if (user) await audit(c, user.id, 'user.logout', 'user', user.id);
  return c.json({ ok: true });
});

auth.get('/auth/me', async c => {
  const user = currentUser(c);
  return c.json({ user });
});

auth.get('/bootstrap', async c => {
  const user = currentUser(c);
  const [profile, preferences, unread, invites, classrooms] = await Promise.all([
    one(c, 'SELECT grade, exam, language, subjects, phone FROM profiles WHERE user_id = ?', user.id),
    one<{ email_opt_in: number; sms_opt_in: number }>(c, 'SELECT COALESCE(email_opt_in, 1) AS email_opt_in, COALESCE(sms_opt_in, 0) AS sms_opt_in FROM users WHERE id = ?', user.id),
    one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0', user.id),
    one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM invitations WHERE email = ? AND status = ?', user.email, 'pending'),
    one<{ n: number }>(
      c,
      user.role === 'teacher'
        ? `SELECT COUNT(*) AS n FROM classrooms WHERE owner_id = ? AND archived = 0`
        : `SELECT COUNT(*) AS n FROM memberships WHERE user_id = ?`,
      user.id,
    ),
  ]);
  await deliverStudyReminder(c, user.id);
  // Opportunistic reminder dispatch (throttled in the dispatcher). The managed host has
  // no Cron, so the shell doubles as a scheduler for small workspaces.
  await dispatchDueReminders(c, { throttle: true });
  const entitlements = await entitlementsFor(c, user);
  return c.json({
    user,
    profile: profile
      ? {
        grade: profile.grade, exam: profile.exam, language: profile.language,
        subjects: JSON.parse(String(profile.subjects ?? '[]')),
        // Contact preferences power appointment reminders (email/SMS), not marketing.
        phone: String((profile as { phone?: string }).phone ?? ''),
        emailOptIn: Boolean(preferences?.email_opt_in),
        smsOptIn: Boolean(preferences?.sms_opt_in),
      }
      : null,
    unreadNotifications: Number(unread?.n ?? 0),
    pendingInvitations: Number(invites?.n ?? 0),
    classroomCount: Number(classrooms?.n ?? 0),
    // Teachers get their live licence numbers with the shell so the classroom UI can
    // show "3 of 10 seats used" without another round trip. Values come from the plan
    // entitlement engine (subscription_plans / the free allowance in platform_settings).
    studentCapacity: user.role === 'teacher'
      ? {
        limit: entitlements.seats.limit,
        override: null,
        used: entitlements.seats.used,
        pending: 0,
        remaining: entitlements.seats.remaining,
        source: entitlements.seats.source,
        perClassroom: entitlements.seats.perClassroom,
        maxClassrooms: entitlements.seats.maxClassrooms,
        plan: entitlements.planName,
      }
      : null,
    entitlements: user.role === 'admin' ? null : entitlements,
  });
});

auth.put('/profile', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = text(body.name, 80);
  if (name.length < 2) fail('Your name is required.', 400);
  const subjects = Array.isArray(body.subjects) ? body.subjects.map(v => text(v, 40)).filter(Boolean).slice(0, 12) : [];
  await exec(c, 'UPDATE users SET name = ? WHERE id = ?', name, user.id);
  await exec(c,
    `INSERT INTO profiles (user_id, grade, exam, language, subjects, phone, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET grade = excluded.grade, exam = excluded.exam, language = excluded.language,
       subjects = excluded.subjects, phone = excluded.phone, updated_at = excluded.updated_at`,
    user.id, text(body.grade, 40), text(body.exam, 80), text(body.language, 40) || 'English',
    JSON.stringify(subjects), text(body.phone, 24), nowIso(),
  );
  // Contact channels are opt-in and default to in-app only.
  await exec(c, 'UPDATE users SET email_opt_in = ?, sms_opt_in = ? WHERE id = ?',
    body.emailOptIn === false ? 0 : 1, body.smsOptIn === true ? 1 : 0, user.id);
  return c.json({ ok: true, name });
});

auth.get('/notifications', async c => {
  const user = currentUser(c);
  const rows = await all(c, 'SELECT id, kind, title, body, link, channel, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40', user.id);
  return c.json({ notifications: rows });
});

auth.post('/notifications/read', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as { id?: string };
  if (body.id) await exec(c, 'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', body.id, user.id);
  else await exec(c, 'UPDATE notifications SET is_read = 1 WHERE user_id = ?', user.id);
  return c.json({ ok: true });
});

/* --------------------------- invitations --------------------------- */

auth.get('/invitations/:token', async c => {
  const row = await one<{ id: string; email: string; status: string; expires_at: string; classroom: string; owner: string; room: string | null }>(
    c,
    `SELECT i.id, i.email, i.status, i.expires_at, c.name AS classroom, u.name AS owner, r.name AS room
     FROM invitations i JOIN classrooms c ON c.id = i.classroom_id JOIN users u ON u.id = c.owner_id
     LEFT JOIN rooms r ON r.id = i.room_id
     WHERE i.token = ?`,
    c.req.param('token'),
  );
  if (!row) fail('This invitation link is not valid.', 404);
  const expired = row.status === 'pending' && Date.parse(row.expires_at) < Date.now();
  return c.json({ invitation: { classroom: row.classroom, owner: row.owner, room: row.room, email: row.email, status: expired ? 'expired' : row.status, expiresAt: row.expires_at } });
});

auth.post('/invitations/accept', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as { token?: string };
  const row = await one<{ id: string; classroom_id: string; email: string; room_id: string | null; status: string; expires_at: string; invited_by: string }>(
    c, 'SELECT id, classroom_id, email, room_id, status, expires_at, invited_by FROM invitations WHERE token = ?', String(body.token ?? ''),
  );
  if (!row) fail('This invitation link is not valid.', 404);
  if (row.status === 'accepted') {
    const already = await membership(c, row.classroom_id, user.id);
    if (already) return c.json({ ok: true, classroomId: row.classroom_id, alreadyMember: true });
    fail('This invitation has already been used.', 409);
  }
  if (row.status !== 'pending') fail('This invitation is no longer active.', 410);
  if (Date.parse(row.expires_at) < Date.now()) {
    await exec(c, 'UPDATE invitations SET status = ? WHERE id = ?', 'expired', row.id);
    fail('This invitation has expired. Ask your teacher for a new one.', 410);
  }
  if (row.email.toLowerCase() !== user.email.toLowerCase()) fail('This invitation was sent to a different email address. Sign in with ' + row.email + ' to accept it.', 403);

  const existing = await membership(c, row.classroom_id, user.id);
  if (existing) {
    await exec(c, 'UPDATE invitations SET status = ?, accepted_at = ? WHERE id = ?', 'accepted', nowIso(), row.id);
    return c.json({ ok: true, classroomId: row.classroom_id, alreadyMember: true });
  }
  const classroom = await one<ClassroomRow>(c, 'SELECT * FROM classrooms WHERE id = ?', row.classroom_id);
  if (!classroom) fail('The classroom for this invitation no longer exists.', 404);
  // Per-classroom seat cap from the owner's active plan (or the free allowance). A learner
  // joining a second classroom consumes a seat in that classroom only.
  await assertSeatAllowance(c, classroom);

  await exec(c, 'INSERT INTO memberships (id, classroom_id, user_id, role, room_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    uid('mem'), row.classroom_id, user.id, 'student', row.room_id, nowIso());
  await exec(c, 'UPDATE invitations SET status = ?, accepted_at = ? WHERE id = ?', 'accepted', nowIso(), row.id);
  await notify(c, row.invited_by, 'invitation.accepted', user.name + ' joined ' + classroom.name, 'The invitation has been accepted.', '/classrooms/' + classroom.id);
  await notify(c, user.id, 'invitation.accepted', 'You joined ' + classroom.name, 'Shared materials and assessments are now available.', '/classrooms/' + classroom.id);
  await audit(c, user.id, 'invitation.accept', 'classroom', row.classroom_id, user.email);
  return c.json({ ok: true, classroomId: row.classroom_id });
});

export default auth;
