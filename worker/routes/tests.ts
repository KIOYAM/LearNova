import { Hono } from 'hono';
import {
  all, answersReleasable, assertClassroomTeacher, attemptExpiry, audit, currentUser, exec, fail, isTeacherOf, isoOrNull,
  membership, notify, nowIso, one, optionsOf, safeQuestion, testPhase, text, uid,
  type AppContext, type AppEnv, type QuestionRow, type TestRow,
} from '../lib';
import { cancelTestReminders, enqueueTestReminders } from '../reminders';
import { intSetting, loadPlatformSettings } from '../settings';

const tests = new Hono<AppEnv>();

const REVEAL = ['immediate', 'after_end', 'manual', 'never'] as const;
const RECURRENCE = ['none', 'daily', 'weekly', 'biweekly', 'monthly'] as const;
type Recurrence = typeof RECURRENCE[number];

/** Stable 32-bit hash used for deterministic shuffles (same attempt → same paper). */
function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) { h ^= value.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Deterministic Fisher–Yates: the order depends only on the seed, never on wall time. */
function seedShuffle<T>(items: T[], seed: string): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = hash(seed + ':' + i) % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function ownedTest(c: Parameters<typeof one>[0], id: string, ownerId: string): Promise<TestRow> {
  const row = await one<TestRow>(c, 'SELECT * FROM tests WHERE id = ?', id);
  if (!row || row.owner_id !== ownerId) fail('Assessment not found.', 404);
  return row;
}

async function testQuestions(c: Parameters<typeof all>[0], testId: string) {
  return all<QuestionRow & { position: number; marks: number }>(c,
    `SELECT q.*, tq.position, tq.marks FROM test_questions tq JOIN questions q ON q.id = tq.question_id
     WHERE tq.test_id = ? ORDER BY tq.position`, testId);
}

async function submissionCount(c: Parameters<typeof one>[0], testId: string) {
  const row = await one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM attempts WHERE test_id = ? AND status = ?', testId, 'submitted');
  return Number(row?.n ?? 0);
}

function phaseLabel(test: TestRow): string {
  return testPhase(test);
}

/* ----------------------------- builder ------------------------------ */

type TestConfig = ReturnType<typeof readTestInput>;

/** Advances one recurrence step, clamping month-ends (31 Jan + 1 month → 28/29 Feb). */
function nextOccurrence(momentMs: number, recurrence: Recurrence): number | null {
  const date = new Date(momentMs);
  if (recurrence === 'daily') date.setUTCDate(date.getUTCDate() + 1);
  else if (recurrence === 'weekly') date.setUTCDate(date.getUTCDate() + 7);
  else if (recurrence === 'biweekly') date.setUTCDate(date.getUTCDate() + 14);
  else if (recurrence === 'monthly') {
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + 1);
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, lastDay));
  } else return null;
  return date.getTime();
}

/**
 * Materialises a recurring schedule into sibling assessments.
 *
 * Each occurrence is a normal `tests` row with its own window, a copy of the question set
 * and its own attempts/results, so the student engine, analytics and grading need no
 * changes. The horizon and the occurrence cap both come from platform_settings, and
 * existing occurrences are skipped, which makes re-publishing idempotent.
 */
async function materializeRecurrence(c: AppContext, template: TestRow, config: TestConfig): Promise<number> {
  if (config.recurrence === 'none' || !config.startAt || !config.endAt || !config.recurrenceUntil) return 0;
  const settings = await loadPlatformSettings(c);
  const maxOccurrences = intSetting(settings, 'recurrence_max_occurrences');
  const horizonDays = intSetting(settings, 'recurrence_horizon_days');
  const seriesId = template.series_id ?? template.id;
  const firstStart = Date.parse(config.startAt);
  const duration = Math.max(60000, Date.parse(config.endAt) - firstStart);
  const limit = Math.min(Date.parse(config.recurrenceUntil), Date.now() + horizonDays * 86400000);
  let cursor = firstStart;
  let created = 0;
  for (let index = 1; index < maxOccurrences; index += 1) {
    const next = nextOccurrence(cursor, config.recurrence);
    if (next === null) break;
    cursor = next;
    if (cursor > limit) break;
    const startIso = new Date(cursor).toISOString();
    const endIso = new Date(cursor + duration).toISOString();
    const exists = await one<{ id: string }>(c, 'SELECT id FROM tests WHERE series_id = ? AND start_at = ?', seriesId, startIso);
    if (exists) continue;
    const id = uid('tst');
    await exec(c, `INSERT INTO tests (id, owner_id, classroom_id, title, description, mode, start_at, end_at,
      duration_minutes, attempt_limit, pass_mark, reveal_policy, show_review, shuffle, late_entry,
      recurrence, recurrence_until, difficulty_mix, randomize_options, series_id, published_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'none', NULL, ?, ?, ?, ?, ?, ?)`,
      id, template.owner_id, template.classroom_id, template.title, template.description, template.mode,
      startIso, endIso, template.duration_minutes, template.attempt_limit, template.pass_mark, template.reveal_policy,
      template.show_review, template.shuffle, template.late_entry, template.difficulty_mix ?? '{}',
      template.randomize_options ?? 0, seriesId, nowIso(), nowIso(), nowIso());
    await exec(c,
      `INSERT INTO test_questions (id, test_id, question_id, position, marks)
       SELECT 'tq_' || lower(hex(randomblob(12))), ?, question_id, position, marks FROM test_questions WHERE test_id = ?`,
      id, template.id);
    await enqueueTestReminders(c, {
      ...template, id, start_at: startIso, end_at: endIso, published_at: nowIso(),
      recurrence: 'none', recurrence_until: null, series_id: seriesId,
    });
    created += 1;
  }
  if (created) {
    const students = await all<{ user_id: string }>(c, "SELECT user_id FROM memberships WHERE classroom_id = ? AND role = 'student'", template.classroom_id);
    for (const student of students) {
      await notify(c, student.user_id, 'test.series', 'Recurring assessment: ' + template.title,
        created + ' future session' + (created === 1 ? '' : 's') + ' scheduled through ' + new Date(limit).toLocaleDateString() + '.', '/assessments');
    }
  }
  return created;
}

tests.get('/tests', async c => {
  const user = currentUser(c);
  const rows = await all<TestRow & { classroom: string; questions: number; submissions: number }>(c,
    `SELECT t.*, c.name AS classroom,
      (SELECT COUNT(*) FROM test_questions tq WHERE tq.test_id = t.id) AS questions,
      (SELECT COUNT(*) FROM attempts a WHERE a.test_id = t.id AND a.status = 'submitted') AS submissions
     FROM tests t JOIN classrooms c ON c.id = t.classroom_id
     WHERE t.owner_id = ? ORDER BY t.created_at DESC`, user.id);
  return c.json({ tests: rows.map(row => ({ ...row, phase: phaseLabel(row) })) });
});

type TestInput = Record<string, unknown>;

function readTestInput(body: TestInput, existing?: TestRow) {
  const mode = ['learning', 'test'].includes(String(body.mode)) ? String(body.mode) as 'learning' | 'test' : existing?.mode ?? 'test';
  const revealPolicy = REVEAL.includes(String(body.revealPolicy) as typeof REVEAL[number]) ? String(body.revealPolicy) as typeof REVEAL[number] : existing?.reveal_policy ?? 'after_end';
  const duration = Number(body.durationMinutes ?? existing?.duration_minutes ?? 30);
  const attemptLimit = Number(body.attemptLimit ?? existing?.attempt_limit ?? 1);
  const passMark = Number(body.passMark ?? existing?.pass_mark ?? 40);
  if (!Number.isFinite(duration) || duration < 1 || duration > 600) fail('Duration must be between 1 and 600 minutes.', 400);
  if (!Number.isInteger(attemptLimit) || attemptLimit < 1 || attemptLimit > 10) fail('Attempts must be between 1 and 10.', 400);
  if (!Number.isFinite(passMark) || passMark < 0 || passMark > 100) fail('Pass mark must be between 0 and 100.', 400);
  const startAt = body.startAt === undefined ? existing?.start_at ?? null : isoOrNull(body.startAt);
  const endAt = body.endAt === undefined ? existing?.end_at ?? null : isoOrNull(body.endAt);
  if (body.startAt !== undefined && body.startAt && !startAt) fail('Enter a valid start date and time.', 400);
  if (body.endAt !== undefined && body.endAt && !endAt) fail('Enter a valid end date and time.', 400);
  if (startAt && endAt && Date.parse(endAt) <= Date.parse(startAt)) fail('The end time must be after the start time.', 400);

  // Recurrence: a template that materialises one assessment per session on publish. The
  // schedule itself is data on the row, so editing a test never re-runs a formula.
  const recurrence: Recurrence = RECURRENCE.includes(String(body.recurrence) as Recurrence)
    ? String(body.recurrence) as Recurrence
    : (existing?.recurrence as Recurrence | undefined) ?? 'none';
  const recurrenceUntil = body.recurrenceUntil === undefined
    ? existing?.recurrence_until ?? null
    : isoOrNull(body.recurrenceUntil);
  if (recurrence !== 'none') {
    if (!startAt) fail('A recurring assessment needs a start date and time.', 400);
    if (!recurrenceUntil) fail('Choose when the recurring schedule ends.', 400);
    if (Date.parse(recurrenceUntil) <= Date.parse(startAt)) fail('The recurring end date must be after the first session.', 400);
  }

  // Difficulty mix: percentages or weights for Easy/Medium/Hard, normalised at generation
  // time. Empty object means "use the single difficulty selected in the builder".
  let difficultyMix: Record<string, number> = {};
  if (body.difficultyMix && typeof body.difficultyMix === 'object' && !Array.isArray(body.difficultyMix)) {
    for (const level of ['Easy', 'Medium', 'Hard']) {
      const value = Math.max(0, Math.min(100, Number((body.difficultyMix as Record<string, unknown>)[level]) || 0));
      if (value > 0) difficultyMix[level] = value;
    }
    if (Object.keys(difficultyMix).length && !Object.values(difficultyMix).some(value => value > 0)) difficultyMix = {};
  } else if (body.difficultyMix === undefined && existing?.difficulty_mix) {
    try {
      const parsed = JSON.parse(existing.difficulty_mix);
      if (parsed && typeof parsed === 'object') difficultyMix = parsed as Record<string, number>;
    } catch { difficultyMix = {}; }
  }

  return {
    mode, revealPolicy, duration, attemptLimit, passMark, startAt, endAt, recurrence, recurrenceUntil, difficultyMix,
    showReview: body.showReview === undefined ? Boolean(existing?.show_review ?? 1) : Boolean(body.showReview),
    shuffle: body.shuffle === undefined ? Boolean(existing?.shuffle ?? 0) : Boolean(body.shuffle),
    randomizeOptions: body.randomizeOptions === undefined ? Boolean(existing?.randomize_options ?? 0) : Boolean(body.randomizeOptions),
    lateEntry: body.lateEntry === undefined ? Boolean(existing?.late_entry ?? 1) : Boolean(body.lateEntry),
  };
}

tests.post('/tests', async c => {
  const user = currentUser(c);
  if (!['teacher', 'admin'].includes(user.role)) fail('Only teachers can create assessments.', 403);
  const body = (await c.req.json().catch(() => ({}))) as TestInput;
  const classroomId = String(body.classroomId ?? '');
  const classroom = await assertClassroomTeacher(c, classroomId);
  const title = text(body.title, 140);
  if (title.length < 2) fail('Give the assessment a title.', 400);
  const config = readTestInput(body);
  const id = uid('tst');
  await exec(c, `INSERT INTO tests (id, owner_id, classroom_id, title, description, mode, start_at, end_at, duration_minutes,
    attempt_limit, pass_mark, reveal_policy, show_review, shuffle, late_entry, recurrence, recurrence_until,
    difficulty_mix, randomize_options, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, user.id, classroom.id, title, text(body.description, 800), config.mode, config.startAt, config.endAt,
    config.duration, config.attemptLimit, config.passMark, config.revealPolicy,
    config.showReview ? 1 : 0, config.shuffle ? 1 : 0, config.lateEntry ? 1 : 0,
    config.recurrence, config.recurrenceUntil, JSON.stringify(config.difficultyMix), config.randomizeOptions ? 1 : 0,
    nowIso(), nowIso());
  await audit(c, user.id, 'test.create', 'test', id, title);
  return c.json({ test: { id, title, mode: config.mode, phase: 'draft' } }, 201);
});

tests.get('/tests/:id', async c => {
  const user = currentUser(c);
  const test = await ownedTest(c, c.req.param('id'), user.id);
  const [questions, classroom, stats] = await Promise.all([
    testQuestions(c, test.id),
    one<{ id: string; name: string }>(c, 'SELECT id, name FROM classrooms WHERE id = ?', test.classroom_id),
    all<{ student_id: string; status: string }>(c, 'SELECT student_id, status FROM attempts WHERE test_id = ?', test.id),
  ]);
  return c.json({
    test: { ...test, phase: phaseLabel(test), show_review: Number(test.show_review), shuffle: Number(test.shuffle), late_entry: Number(test.late_entry) },
    classroom,
    questions: questions.map((question, index) => ({
      id: question.id, position: index + 1, marks: Number(question.marks), type: question.type, chapter: question.chapter,
      prompt: question.prompt, options: optionsOf(question), answer: Number(question.answer),
      explanation: question.explanation, difficulty: question.difficulty, sourceRef: question.source_ref, status: question.status,
    })),
    attempts: stats,
  });
});

tests.patch('/tests/:id', async c => {
  const user = currentUser(c);
  const test = await ownedTest(c, c.req.param('id'), user.id);
  if (test.closed_at) fail('A closed assessment cannot be edited.', 409);
  const body = (await c.req.json().catch(() => ({}))) as TestInput;
  const graded = await submissionCount(c, test.id);
  if (body.classroomId && String(body.classroomId) !== test.classroom_id) {
    if (graded > 0) fail('This assessment already has submissions and cannot move to another classroom.', 409);
    const classroom = await assertClassroomTeacher(c, String(body.classroomId));
    await exec(c, 'UPDATE tests SET classroom_id = ? WHERE id = ?', classroom.id, test.id);
  }
  if (body.mode && String(body.mode) !== test.mode && graded > 0) fail('The mode cannot change after submissions exist.', 409);
  const config = readTestInput(body, test);
  const title = body.title === undefined ? test.title : text(body.title, 140);
  if (title.length < 2) fail('Give the assessment a title.', 400);
  await exec(c, `UPDATE tests SET title = ?, description = ?, mode = ?, start_at = ?, end_at = ?, duration_minutes = ?,
    attempt_limit = ?, pass_mark = ?, reveal_policy = ?, show_review = ?, shuffle = ?, late_entry = ?,
    recurrence = ?, recurrence_until = ?, difficulty_mix = ?, randomize_options = ?, updated_at = ? WHERE id = ?`,
    title, body.description === undefined ? test.description : text(body.description, 800), config.mode, config.startAt, config.endAt,
    config.duration, config.attemptLimit, config.passMark, config.revealPolicy,
    config.showReview ? 1 : 0, config.shuffle ? 1 : 0, config.lateEntry ? 1 : 0,
    config.recurrence, config.recurrenceUntil, JSON.stringify(config.difficultyMix), config.randomizeOptions ? 1 : 0,
    nowIso(), test.id);
  // Learners already scheduled for a published assessment are told when its window or
  // settings change; drafts stay silent.
  if (test.published_at) {
    const students = await all<{ user_id: string }>(c, "SELECT user_id FROM memberships WHERE classroom_id = ? AND role = 'student'", test.classroom_id);
    for (const student of students) {
      await notify(c, student.user_id, 'test.updated', 'Assessment updated: ' + title,
        'Your teacher changed the schedule or settings. Check the new details.', '/assessments');
    }
  }
  await audit(c, user.id, 'test.update', 'test', test.id, title);
  return c.json({ ok: true });
});

tests.delete('/tests/:id', async c => {
  const user = currentUser(c);
  const test = await ownedTest(c, c.req.param('id'), user.id);
  if ((await submissionCount(c, test.id)) > 0) fail('This assessment has submission history. Close it instead of deleting it.', 409);
  await exec(c, 'DELETE FROM tests WHERE id = ?', test.id);
  await audit(c, user.id, 'test.delete', 'test', test.id, test.title);
  return c.json({ ok: true });
});

tests.post('/tests/:id/questions', async c => {
  const user = currentUser(c);
  const test = await ownedTest(c, c.req.param('id'), user.id);
  if (test.closed_at) fail('A closed assessment cannot be edited.', 409);
  const body = (await c.req.json().catch(() => ({}))) as { questionIds?: string[]; marks?: number };
  const ids = Array.isArray(body.questionIds) ? [...new Set(body.questionIds.map(String))].slice(0, 100) : [];
  if (!ids.length) fail('Choose at least one question.', 400);
  const rows = await all<{ id: string; status: string }>(c,
    `SELECT id, status FROM questions WHERE owner_id = ? AND id IN (${ids.map(() => '?').join(',')})`, user.id, ...ids);
  if (rows.length !== ids.length) fail('Some questions are not in your question bank.', 404);
  if (rows.some(row => row.status !== 'approved')) fail('Approve generated questions before adding them to an assessment.', 409);
  const existing = await all<{ question_id: string; position: number; marks: number }>(c, 'SELECT question_id, position, marks FROM test_questions WHERE test_id = ?', test.id);
  const have = new Set(existing.map(row => row.question_id));
  let position = existing.reduce((max, row) => Math.max(max, Number(row.position)), 0);
  const requestedMarks = Number(body.marks);
  const marks = existing.length ? Number(existing[0].marks) : (Number.isInteger(requestedMarks) && requestedMarks > 0 ? Math.min(20, requestedMarks) : 1);
  for (const id of ids) {
    if (have.has(id)) continue;
    position += 1;
    await exec(c, 'INSERT INTO test_questions (id, test_id, question_id, position, marks) VALUES (?, ?, ?, ?, ?)', uid('tq'), test.id, id, position, marks);
  }
  await exec(c, 'UPDATE tests SET updated_at = ? WHERE id = ?', nowIso(), test.id);
  return c.json({ ok: true, count: position });
});

tests.delete('/tests/:id/questions/:questionId', async c => {
  const user = currentUser(c);
  const test = await ownedTest(c, c.req.param('id'), user.id);
  if ((await submissionCount(c, test.id)) > 0) fail('Questions cannot be removed after submissions exist.', 409);
  await exec(c, 'DELETE FROM test_questions WHERE test_id = ? AND question_id = ?', test.id, c.req.param('questionId'));
  const remaining = await all<{ id: string }>(c, 'SELECT id FROM test_questions WHERE test_id = ? ORDER BY position', test.id);
  for (let index = 0; index < remaining.length; index += 1) {
    await exec(c, 'UPDATE test_questions SET position = ? WHERE id = ?', index + 1, remaining[index].id);
  }
  return c.json({ ok: true });
});

tests.post('/tests/:id/publish', async c => {
  const user = currentUser(c);
  const test = await ownedTest(c, c.req.param('id'), user.id);
  const questions = await testQuestions(c, test.id);
  if (!questions.length) fail('Add at least one question before publishing.', 409);
  if (questions.some(question => question.status !== 'approved')) fail('Only approved questions can be published.', 409);
  const body = (await c.req.json().catch(() => ({}))) as TestInput;
  const config = readTestInput(body, test);
  if (!config.startAt || !config.endAt) fail('Set the start and end date and time before publishing.', 400);
  if (Date.parse(config.endAt) <= Date.now()) fail('The end time must be in the future.', 400);
  await exec(c, `UPDATE tests SET start_at = ?, end_at = ?, duration_minutes = ?, attempt_limit = ?, pass_mark = ?,
    reveal_policy = ?, show_review = ?, shuffle = ?, late_entry = ?, recurrence = ?, recurrence_until = ?,
    difficulty_mix = ?, randomize_options = ?, series_id = COALESCE(series_id, id),
    published_at = ?, closed_at = NULL, updated_at = ? WHERE id = ?`,
    config.startAt, config.endAt, config.duration, config.attemptLimit, config.passMark, config.revealPolicy,
    config.showReview ? 1 : 0, config.shuffle ? 1 : 0, config.lateEntry ? 1 : 0,
    config.recurrence, config.recurrenceUntil, JSON.stringify(config.difficultyMix), config.randomizeOptions ? 1 : 0,
    test.published_at ?? nowIso(), nowIso(), test.id);
  const students = await all<{ user_id: string }>(c, 'SELECT user_id FROM memberships WHERE classroom_id = ? AND role = ?', test.classroom_id, 'student');
  for (const student of students) {
    await notify(c, student.user_id, 'test.published', 'New assessment: ' + test.title, 'It opens ' + new Date(config.startAt).toLocaleString(), '/assessments');
  }
  const published: TestRow = {
    ...test, published_at: test.published_at ?? nowIso(), start_at: config.startAt, end_at: config.endAt,
    recurrence: config.recurrence, recurrence_until: config.recurrenceUntil,
    difficulty_mix: JSON.stringify(config.difficultyMix), randomize_options: config.randomizeOptions ? 1 : 0,
  };
  // Reminder rows are derived from the published window; enqueueing is idempotent.
  await enqueueTestReminders(c, published);
  // Recurring schedules create sibling assessments (each with its own window, question
  // copy and result set) so the existing attempt engine needs no special cases.
  const created = config.recurrence === 'none' ? 0 : await materializeRecurrence(c, published, config);
  await audit(c, user.id, 'test.publish', 'test', test.id, config.startAt + ' → ' + config.endAt + (created ? ' (+' + created + ' recurring sessions)' : ''));
  return c.json({ ok: true, phase: testPhase(published), recurringSessions: created });
});

tests.post('/tests/:id/close', async c => {
  const user = currentUser(c);
  const test = await ownedTest(c, c.req.param('id'), user.id);
  await exec(c, 'UPDATE tests SET closed_at = ?, updated_at = ? WHERE id = ?', nowIso(), nowIso(), test.id);
  await exec(c, "UPDATE attempts SET status = 'submitted', submitted_at = ? WHERE test_id = ? AND status = 'in_progress'", nowIso(), test.id);
  await audit(c, user.id, 'test.close', 'test', test.id, test.title);
  return c.json({ ok: true });
});

tests.post('/tests/:id/release', async c => {
  const user = currentUser(c);
  const test = await ownedTest(c, c.req.param('id'), user.id);
  await exec(c, 'UPDATE tests SET answers_released_at = ?, updated_at = ? WHERE id = ?', nowIso(), nowIso(), test.id);
  const students = await all<{ student_id: string }>(c, 'SELECT DISTINCT student_id FROM attempts WHERE test_id = ?', test.id);
  for (const student of students) await notify(c, student.student_id, 'results.released', 'Answers released: ' + test.title, 'You can now review the correct answers and explanations.');
  await audit(c, user.id, 'test.release', 'test', test.id, test.title);
  return c.json({ ok: true });
});

tests.get('/tests/:id/preview', async c => {
  const user = currentUser(c);
  const test = await ownedTest(c, c.req.param('id'), user.id);
  const questions = await testQuestions(c, test.id);
  return c.json({
    preview: true,
    test: { id: test.id, title: test.title, mode: test.mode, durationMinutes: test.duration_minutes },
    questions: questions.map((question, index) => ({ ...safeQuestion(question, index + 1, Number(question.marks)), answer: Number(question.answer), explanation: question.explanation })),
  });
});

tests.get('/tests/:id/results', async c => {
  const user = currentUser(c);
  const test = await ownedTest(c, c.req.param('id'), user.id);
  const attempts = await all<{ id: string; student_id: string; name: string; email: string; status: string; score: number; max_score: number; accuracy: number; correct_count: number; wrong_count: number; unanswered_count: number; started_at: string; submitted_at: string | null }>(c,
    `SELECT a.id, a.student_id, u.name, u.email, a.status, a.score, a.max_score, a.accuracy, a.correct_count,
      a.wrong_count, a.unanswered_count, a.started_at, a.submitted_at
     FROM attempts a JOIN users u ON u.id = a.student_id WHERE a.test_id = ? ORDER BY a.submitted_at DESC, a.started_at DESC`, test.id);
  const questionStats = await all<{ question_id: string; prompt: string; answered: number; correct: number }>(c,
    `SELECT q.id AS question_id, q.prompt,
      (SELECT COUNT(*) FROM attempt_answers aa JOIN attempts a ON a.id = aa.attempt_id WHERE aa.question_id = q.id AND a.test_id = ?) AS answered,
      (SELECT COUNT(*) FROM attempt_answers aa JOIN attempts a ON a.id = aa.attempt_id WHERE aa.question_id = q.id AND a.test_id = ? AND aa.is_correct = 1) AS correct
     FROM test_questions tq JOIN questions q ON q.id = tq.question_id WHERE tq.test_id = ? ORDER BY tq.position`, test.id, test.id, test.id);
  const enrolled = await all<{ id: string; name: string; email: string }>(c,
    `SELECT u.id, u.name, u.email FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.classroom_id = ? AND m.role = 'student'`, test.classroom_id);
  const submittedIds = new Set(attempts.filter(row => row.status === 'submitted').map(row => row.student_id));
  return c.json({
    test: { id: test.id, title: test.title, mode: test.mode, pass_mark: test.pass_mark, phase: phaseLabel(test) },
    attempts,
    questionStats,
    notAttempted: enrolled.filter(student => !submittedIds.has(student.id)),
  });
});

/**
 * Teacher drill-down for one submitted attempt.
 *
 * Ownership-gated by `ownedTest`, so only the assessment's author can read another
 * person's answers. Returns the chosen option, the correct option and the explanation
 * for every question, which is what the Results tab needs to review a student.
 */
tests.get('/tests/:id/attempts/:attemptId', async c => {
  const user = currentUser(c);
  const test = await ownedTest(c, c.req.param('id'), user.id);
  const attempt = await one<{
    id: string; student_id: string; name: string; email: string; attempt_number: number; status: string;
    score: number; max_score: number; correct_count: number; wrong_count: number; unanswered_count: number;
    accuracy: number; started_at: string; submitted_at: string | null;
  }>(c,
    `SELECT a.id, a.student_id, u.name, u.email, a.attempt_number, a.status, a.score, a.max_score,
      a.correct_count, a.wrong_count, a.unanswered_count, a.accuracy, a.started_at, a.submitted_at
     FROM attempts a JOIN users u ON u.id = a.student_id
     WHERE a.id = ? AND a.test_id = ?`, c.req.param('attemptId'), test.id);
  if (!attempt) fail('Attempt not found for this assessment.', 404);

  const questions = await all<QuestionRow & { position: number; marks: number }>(c,
    `SELECT q.*, tq.position, tq.marks FROM test_questions tq JOIN questions q ON q.id = tq.question_id
     WHERE tq.test_id = ? ORDER BY tq.position`, test.id);
  const answers = await all<{ question_id: string; choice: string | null; is_correct: number; marks_awarded: number }>(c,
    'SELECT question_id, choice, is_correct, marks_awarded FROM attempt_answers WHERE attempt_id = ?', attempt.id);
  const byQuestion = new Map(answers.map(row => [row.question_id, row]));

  return c.json({
    attempt: {
      id: attempt.id, studentId: attempt.student_id, name: attempt.name, email: attempt.email,
      attemptNumber: Number(attempt.attempt_number), status: attempt.status, score: Number(attempt.score),
      maxScore: Number(attempt.max_score), correct: Number(attempt.correct_count), wrong: Number(attempt.wrong_count),
      unanswered: Number(attempt.unanswered_count), accuracy: Number(attempt.accuracy),
      startedAt: attempt.started_at, submittedAt: attempt.submitted_at,
    },
    test: { id: test.id, title: test.title, mode: test.mode, passMark: test.pass_mark, phase: phaseLabel(test) },
    questions: questions.map((question, index) => {
      const answer = byQuestion.get(question.id);
      const chosen = answer && answer.choice !== null && answer.choice !== '' ? Number(answer.choice) : null;
      return {
        id: question.id, position: index + 1, marks: Number(question.marks),
        chapter: question.chapter, prompt: question.prompt, options: optionsOf(question),
        correctAnswer: Number(question.answer), explanation: question.explanation,
        difficulty: question.difficulty, sourceRef: question.source_ref,
        chosenAnswer: Number.isInteger(chosen) ? chosen : null,
        isCorrect: chosen === null ? null : chosen === Number(question.answer),
        marksAwarded: Number(answer?.marks_awarded ?? 0),
      };
    }),
  });
});

/* --------------------------- student engine --------------------------- */

tests.get('/student/assessments', async c => {
  const user = currentUser(c);
  const rows = await all<TestRow & { classroom: string; questions: number; attempts_used: number; best_score: number | null; last_attempt: string | null; last_attempt_status: string | null; owner: string }>(c,
    `SELECT t.*, c.name AS classroom, u.name AS owner,
      (SELECT COUNT(*) FROM test_questions tq WHERE tq.test_id = t.id) AS questions,
      (SELECT COUNT(*) FROM attempts a WHERE a.test_id = t.id AND a.student_id = ? AND a.status = 'submitted') AS attempts_used,
      (SELECT MAX(a.accuracy) FROM attempts a WHERE a.test_id = t.id AND a.student_id = ? AND a.status = 'submitted') AS best_score,
      (SELECT a.id FROM attempts a WHERE a.test_id = t.id AND a.student_id = ? ORDER BY a.created_at DESC LIMIT 1) AS last_attempt,
      (SELECT a.status FROM attempts a WHERE a.test_id = t.id AND a.student_id = ? ORDER BY a.created_at DESC LIMIT 1) AS last_attempt_status
     FROM tests t JOIN classrooms c ON c.id = t.classroom_id JOIN users u ON u.id = t.owner_id
     JOIN memberships m ON m.classroom_id = t.classroom_id AND m.user_id = ? AND m.role = 'student'
     WHERE t.published_at IS NOT NULL
     ORDER BY COALESCE(t.start_at, t.created_at) DESC`,
    user.id, user.id, user.id, user.id, user.id);
  return c.json({
    assessments: rows.map(row => ({
      id: row.id, title: row.title, description: row.description, classroom: row.classroom, teacher: row.owner, mode: row.mode,
      phase: testPhase(row), startAt: row.start_at, endAt: row.end_at, durationMinutes: row.duration_minutes,
      attemptsUsed: Number(row.attempts_used), attemptLimit: row.attempt_limit, bestScore: row.best_score === null ? null : Number(row.best_score),
      questionCount: Number(row.questions), lastAttemptId: row.last_attempt, lastAttemptStatus: row.last_attempt_status, passMark: row.pass_mark,
    })),
  });
});

/** Presented question order and option permutation for one attempt. */
type AttemptOrder = { question_ids: string[]; option_orders: Record<string, number[]> };

async function readAttemptOrder(c: Parameters<typeof one>[0], attemptId: string): Promise<AttemptOrder | null> {
  const row = await one<{ question_ids: string; option_orders: string }>(
    c, 'SELECT question_ids, option_orders FROM attempt_orders WHERE attempt_id = ?', attemptId);
  if (!row) return null;
  try {
    const ids = JSON.parse(row.question_ids);
    const options = JSON.parse(row.option_orders);
    return {
      question_ids: Array.isArray(ids) ? ids.map(String) : [],
      option_orders: options && typeof options === 'object' ? options as Record<string, number[]> : {},
    };
  } catch {
    return null;
  }
}

/**
 * Builds and persists the paper for a new attempt. Deterministic on the attempt id, so a
 * refresh returns the same order while each learner gets a different one.
 */
async function writeAttemptOrder(
  c: Parameters<typeof one>[0], attemptId: string, test: TestRow, questions: Array<{ id: string; options: string }>,
): Promise<AttemptOrder> {
  const ids = questions.map(question => question.id);
  const questionIds = test.shuffle ? seedShuffle(ids, attemptId) : ids;
  const optionOrders: Record<string, number[]> = {};
  for (const question of questions) {
    const count = optionsOf(question).length;
    const base = Array.from({ length: count }, (_, index) => index);
    optionOrders[question.id] = test.randomize_options ? seedShuffle(base, attemptId + question.id) : base;
  }
  await exec(c,
    `INSERT INTO attempt_orders (attempt_id, question_ids, option_orders, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(attempt_id) DO UPDATE SET question_ids = excluded.question_ids, option_orders = excluded.option_orders`,
    attemptId, JSON.stringify(questionIds), JSON.stringify(optionOrders), nowIso());
  return { question_ids: questionIds, option_orders: optionOrders };
}

/** Original answer key index → index shown to this learner. */
function toDisplayedIndex(permutation: number[] | undefined, original: number): number {
  if (!permutation || !permutation.length) return original;
  const index = permutation.indexOf(original);
  return index >= 0 ? index : original;
}

/** Index shown to the learner → original answer key index, or null when invalid. */
function toOriginalIndex(permutation: number[] | undefined, displayed: number, size: number): number | null {
  const original = permutation && permutation.length ? permutation[displayed] : displayed;
  return Number.isInteger(original) && original >= 0 && original < size ? original : null;
}

async function attemptPayload(c: Parameters<typeof one>[0], attemptId: string) {
  const attempt = await one<{ id: string; test_id: string; student_id: string; status: string; started_at: string; expires_at: string; submitted_at: string | null; attempt_number: number }>(
    c, 'SELECT * FROM attempts WHERE id = ?', attemptId);
  if (!attempt) fail('Attempt not found.', 404);
  const test = await one<TestRow>(c, 'SELECT * FROM tests WHERE id = ?', attempt.test_id);
  if (!test) fail('Assessment not found.', 404);
  const questions = await all<QuestionRow & { position: number; marks: number }>(c,
    `SELECT q.*, tq.position, tq.marks FROM test_questions tq JOIN questions q ON q.id = tq.question_id
     WHERE tq.test_id = ? ORDER BY tq.position`, test.id);
  const answers = await all<{ question_id: string; choice: string; is_correct: number }>(c,
    'SELECT question_id, choice, is_correct FROM attempt_answers WHERE attempt_id = ?', attempt.id);
  // The stored paper wins; older attempts (created before attempt_orders existed) fall
  // back to a deterministic hash shuffle so nothing changes for them.
  const storedOrder = await readAttemptOrder(c, attempt.id);
  const byId = new Map(questions.map(question => [question.id, question]));
  const storedIds = (storedOrder?.question_ids ?? []).filter(id => byId.has(id));
  const fallbackIds = questions.map(question => question.id);
  const presentedIds = storedIds.length === questions.length
    ? storedIds
    : test.shuffle ? seedShuffle(fallbackIds, attempt.id) : fallbackIds;
  const optionOrders = storedOrder?.option_orders ?? {};
  const learningFeedback: Record<string, { correct: boolean; correctAnswer: number; explanation: string }> = {};
  if (test.mode === 'learning' && test.reveal_policy !== 'never') {
    for (const answer of answers) {
      const question = questions.find(row => row.id === answer.question_id);
      if (!question) continue;
      // The learner sees a permuted option list, so the revealed correct answer must be
      // translated into that attempt's displayed index.
      learningFeedback[answer.question_id] = {
        correct: Number(answer.is_correct) === 1,
        correctAnswer: toDisplayedIndex(optionOrders[answer.question_id], Number(question.answer)),
        explanation: question.explanation,
      };
    }
  }
  return {
    attempt: { id: attempt.id, testId: test.id, status: attempt.status, attemptNumber: Number(attempt.attempt_number), startedAt: attempt.started_at, expiresAt: attempt.expires_at, submittedAt: attempt.submitted_at },
    test: {
      id: test.id, title: test.title, description: test.description, mode: test.mode, durationMinutes: test.duration_minutes,
      endAt: test.end_at, showReview: Boolean(test.show_review), revealPolicy: test.reveal_policy,
    },
    questions: presentedIds.map((questionId, index) => {
      const question = byId.get(questionId)!;
      const options = optionsOf(question);
      const permutation = optionOrders[questionId] ?? options.map((_, optionIndex) => optionIndex);
      return {
        ...safeQuestion(question, index + 1, Number(question.marks ?? 1)),
        // Options are served in this attempt's order; the client only ever sees displayed
        // indices, which the API maps back to the original key on submit.
        options: permutation.map(optionIndex => options[optionIndex]).filter(value => value !== undefined),
      };
    }),
    answers: Object.fromEntries(answers.map(answer => [
      answer.question_id, toDisplayedIndex(optionOrders[answer.question_id], Number(answer.choice)),
    ])),
    feedback: learningFeedback,
    remainingSeconds: Math.max(0, Math.floor((Date.parse(attempt.expires_at) - Date.now()) / 1000)),
  };
}

tests.post('/student/tests/:id/start', async c => {
  const user = currentUser(c);
  const test = await one<TestRow>(c, 'SELECT * FROM tests WHERE id = ?', c.req.param('id'));
  if (!test) fail('Assessment not found.', 404);
  const member = await membership(c, test.classroom_id, user.id);
  if (!member || member.role !== 'student') fail('This assessment is not assigned to you.', 403);
  if (!test.published_at) fail('This assessment has not been published yet.', 409);
  const phase = testPhase(test);
  if (phase === 'scheduled') fail('This assessment opens at ' + new Date(test.start_at!).toLocaleString() + '.', 403);
  if (phase === 'closed') fail('This assessment is closed. The testing window has ended.', 403);
  if (!test.late_entry && test.start_at && Date.now() > Date.parse(test.start_at) + 15 * 60000) {
    fail('Late entry is not allowed for this assessment.', 403);
  }
  const running = await one<{ id: string }>(c, 'SELECT id FROM attempts WHERE test_id = ? AND student_id = ? AND status = ?', test.id, user.id, 'in_progress');
  if (running) return c.json(await attemptPayload(c, running.id));

  const used = await submissionCount(c, test.id);
  const mine = await one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM attempts WHERE test_id = ? AND student_id = ?', test.id, user.id);
  if (Number(mine?.n ?? 0) >= test.attempt_limit) fail('You have used all ' + test.attempt_limit + ' allowed attempts for this assessment.', 403);

  const id = uid('att');
  const started = Date.now();
  try {
    await exec(c, 'INSERT INTO attempts (id, test_id, student_id, attempt_number, status, started_at, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id, test.id, user.id, Number(mine?.n ?? 0) + 1, 'in_progress', new Date(started).toISOString(), attemptExpiry(test, started), nowIso());
  } catch {
    const again = await one<{ id: string }>(c, 'SELECT id FROM attempts WHERE test_id = ? AND student_id = ? AND status = ?', test.id, user.id, 'in_progress');
    if (again) return c.json(await attemptPayload(c, again.id));
    fail('Your attempt could not be started. Please retry.', 500);
  }
  const questions = await all<QuestionRow & { marks: number }>(c,
    `SELECT q.*, tq.marks FROM test_questions tq JOIN questions q ON q.id = tq.question_id
     WHERE tq.test_id = ? ORDER BY tq.position`, test.id);
  if (!questions.length) fail('This assessment has no questions yet.', 409);
  await writeAttemptOrder(c, id, test, questions);
  await audit(c, user.id, 'attempt.start', 'test', test.id, String(used));
  return c.json(await attemptPayload(c, id), 201);
});

async function loadedAttempt(c: Parameters<typeof one>[0], id: string, userId: string) {
  const attempt = await one<{ id: string; test_id: string; student_id: string; status: string; expires_at: string }>(c, 'SELECT * FROM attempts WHERE id = ?', id);
  if (!attempt) fail('Attempt not found.', 404);
  if (attempt.student_id !== userId) fail('This attempt belongs to another learner.', 403);
  const test = await one<TestRow>(c, 'SELECT * FROM tests WHERE id = ?', attempt.test_id);
  if (!test) fail('Assessment not found.', 404);
  return { attempt, test };
}

async function gradeAttempt(c: Parameters<typeof one>[0], attemptId: string, test: TestRow, actorId: string) {
  const questions = await all<QuestionRow & { marks: number; position: number }>(c,
    `SELECT q.*, tq.marks, tq.position FROM test_questions tq JOIN questions q ON q.id = tq.question_id WHERE tq.test_id = ? ORDER BY tq.position`, test.id);
  const answers = await all<{ question_id: string; choice: string }>(c, 'SELECT question_id, choice FROM attempt_answers WHERE attempt_id = ?', attemptId);
  const byQuestion = new Map(answers.map(row => [row.question_id, Number(row.choice)]));
  let score = 0, maxScore = 0, correct = 0, wrong = 0, unanswered = 0;
  const gradedRows: Array<{ questionId: string; isCorrect: boolean }> = [];
  for (const question of questions) {
    const marks = Number(question.marks ?? 1);
    maxScore += marks;
    const choice = byQuestion.get(question.id);
    if (choice === undefined || Number.isNaN(choice)) { unanswered += 1; gradedRows.push({ questionId: question.id, isCorrect: false }); continue; }
    const isCorrect = choice === Number(question.answer);
    if (isCorrect) { correct += 1; score += marks; } else wrong += 1;
    gradedRows.push({ questionId: question.id, isCorrect });
  }
  const accuracy = questions.length ? Math.round((correct / questions.length) * 100) : 0;
  const submittedAt = nowIso();
  await exec(c, 'UPDATE attempts SET status = ?, submitted_at = ?, score = ?, max_score = ?, correct_count = ?, wrong_count = ?, unanswered_count = ?, accuracy = ? WHERE id = ?',
    'submitted', submittedAt, score, maxScore, correct, wrong, unanswered, accuracy, attemptId);
  for (const row of gradedRows) {
    await exec(c, 'UPDATE attempt_answers SET is_correct = ?, marks_awarded = ? WHERE attempt_id = ? AND question_id = ?',
      row.isCorrect ? 1 : 0, row.isCorrect ? Number(questions.find(q => q.id === row.questionId)?.marks ?? 1) : 0, attemptId, row.questionId);
  }
  for (const row of gradedRows.filter(item => !item.isCorrect)) {
    const existing = await one<{ id: string }>(c, 'SELECT id FROM reviews WHERE user_id = ? AND question_id = ?', actorId, row.questionId);
    if (!existing) {
      await exec(c, 'INSERT INTO reviews (id, user_id, question_id, repetitions, interval_days, ease_factor, due_at, created_at) VALUES (?, ?, ?, 0, 0, 2.5, ?, ?)',
        uid('rev'), actorId, row.questionId, new Date(Date.now() + 86400000).toISOString(), nowIso());
    }
  }
  await notify(c, test.owner_id, 'submission.received', 'Submission received: ' + test.title, 'A learner submitted an attempt.');
  await audit(c, actorId, 'attempt.submit', 'test', test.id, 'score ' + score + '/' + maxScore);
  return { score, maxScore, correct, wrong, unanswered, accuracy, submittedAt };
}

async function resultPayload(c: Parameters<typeof one>[0], attemptId: string, test: TestRow) {
  const attempt = await one<{ id: string; test_id: string; student_id: string; status: string; score: number; max_score: number; correct_count: number; wrong_count: number; unanswered_count: number; accuracy: number; started_at: string; submitted_at: string | null }>(
    c, 'SELECT * FROM attempts WHERE id = ?', attemptId);
  if (!attempt) fail('Attempt not found.', 404);
  if (attempt.status !== 'submitted') fail('Submit the assessment to see your result.', 409);
  const released = answersReleasable(test);
  const review = released && test.show_review
    ? await all<{ id: string; prompt: string; options: string; answer: string; explanation: string; chapter: string; choice: string | null }>(c,
      `SELECT q.id, q.prompt, q.options, q.answer, q.explanation, q.chapter, aa.choice
       FROM test_questions tq JOIN questions q ON q.id = tq.question_id
       LEFT JOIN attempt_answers aa ON aa.question_id = q.id AND aa.attempt_id = ?
       WHERE tq.test_id = ? ORDER BY tq.position`, attemptId, test.id)
    : null;
  return {
    attempt: {
      id: attempt.id, testId: test.id, title: test.title, mode: test.mode, status: attempt.status,
      score: Number(attempt.score), maxScore: Number(attempt.max_score), correct: Number(attempt.correct_count),
      wrong: Number(attempt.wrong_count), unanswered: Number(attempt.unanswered_count), accuracy: Number(attempt.accuracy),
      passed: Number(attempt.max_score) > 0 ? Math.round((Number(attempt.score) / Number(attempt.max_score)) * 100) >= test.pass_mark : false,
      startedAt: attempt.started_at, submittedAt: attempt.submitted_at,
      durationSeconds: attempt.submitted_at ? Math.max(0, Math.round((Date.parse(attempt.submitted_at) - Date.parse(attempt.started_at)) / 1000)) : 0,
    },
    released,
    review: review ? review.map(row => ({
      id: row.id, prompt: row.prompt, options: optionsOf(row), correctAnswer: Number(row.answer),
      yourAnswer: row.choice === null ? null : Number(row.choice), explanation: row.explanation, chapter: row.chapter,
    })) : null,
    releaseHint: released ? null : 'Correct answers and explanations are released by your teacher or when the assessment closes.',
  };
}

tests.get('/student/attempts/:id', async c => {
  const user = currentUser(c);
  const { attempt, test } = await loadedAttempt(c, c.req.param('id'), user.id);
  if (attempt.status === 'submitted') return c.json({ submitted: true, result: await resultPayload(c, attempt.id, test) });
  if (Date.now() > Date.parse(attempt.expires_at)) {
    await gradeAttempt(c, attempt.id, test, user.id);
    return c.json({ submitted: true, result: await resultPayload(c, attempt.id, test) });
  }
  return c.json(await attemptPayload(c, attempt.id));
});

tests.post('/student/attempts/:id/answer', async c => {
  const user = currentUser(c);
  const { attempt, test } = await loadedAttempt(c, c.req.param('id'), user.id);
  if (attempt.status === 'submitted' || testPhase(test) === 'closed') fail('This attempt has already been submitted.', 409);
  if (Date.now() > Date.parse(attempt.expires_at)) {
    await gradeAttempt(c, attempt.id, test, user.id);
    return c.json({ saved: false, timeUp: true, result: await resultPayload(c, attempt.id, test) });
  }
  const body = (await c.req.json().catch(() => ({}))) as { questionId?: string; choice?: number };
  const question = await one<QuestionRow>(c,
    `SELECT q.* FROM test_questions tq JOIN questions q ON q.id = tq.question_id WHERE tq.test_id = ? AND q.id = ?`,
    test.id, String(body.questionId ?? ''));
  if (!question) fail('That question is not part of this assessment.', 400);
  const displayed = Number(body.choice);
  const options = optionsOf(question);
  if (!Number.isInteger(displayed) || displayed < 0 || displayed >= options.length) fail('Choose one of the available options.', 400);
  // The learner picks a position in the shuffled list; the answer key uses the original
  // index, so map through this attempt's option order before grading.
  const order = await readAttemptOrder(c, attempt.id);
  const choice = toOriginalIndex(order?.option_orders?.[question.id], displayed, options.length);
  if (choice === null) fail('Choose one of the available options.', 400);
  const isCorrect = choice === Number(question.answer);
  await exec(c, `INSERT INTO attempt_answers (id, attempt_id, question_id, choice, is_correct, marks_awarded, answered_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)
    ON CONFLICT(attempt_id, question_id) DO UPDATE SET choice = excluded.choice, is_correct = excluded.is_correct, answered_at = excluded.answered_at`,
    uid('ans'), attempt.id, question.id, String(choice), isCorrect ? 1 : 0, nowIso());
  if (test.mode === 'learning') {
    const reveal = test.reveal_policy !== 'never';
    return c.json({
      saved: true,
      feedback: reveal
        ? {
          correct: isCorrect,
          // Answer key index → this attempt's displayed option index.
          correctAnswer: toDisplayedIndex(order?.option_orders?.[question.id], Number(question.answer)),
          explanation: question.explanation,
        }
        : null,
    });
  }
  return c.json({ saved: true, feedback: null });
});

tests.post('/student/attempts/:id/submit', async c => {
  const user = currentUser(c);
  const { attempt, test } = await loadedAttempt(c, c.req.param('id'), user.id);
  if (attempt.status === 'submitted') return c.json({ alreadySubmitted: true, result: await resultPayload(c, attempt.id, test) });
  const body = (await c.req.json().catch(() => ({}))) as { answers?: Record<string, number> };
  const withinTime = Date.now() <= Date.parse(attempt.expires_at);
  if (body.answers && withinTime) {
    const questions = await all<QuestionRow>(c,
      `SELECT q.* FROM test_questions tq JOIN questions q ON q.id = tq.question_id WHERE tq.test_id = ?`, test.id);
    // Bulk answers arrive as displayed indices, so they take the same mapping as a single
    // answer and are stored against the original key.
    const order = await readAttemptOrder(c, attempt.id);
    for (const question of questions) {
      const displayed = Number(body.answers[question.id]);
      const options = optionsOf(question);
      if (!Number.isInteger(displayed) || displayed < 0 || displayed >= options.length) continue;
      const choice = toOriginalIndex(order?.option_orders?.[question.id], displayed, options.length);
      if (choice === null) continue;
      await exec(c, `INSERT INTO attempt_answers (id, attempt_id, question_id, choice, is_correct, marks_awarded, answered_at)
        VALUES (?, ?, ?, ?, ?, 0, ?)
        ON CONFLICT(attempt_id, question_id) DO UPDATE SET choice = excluded.choice, is_correct = excluded.is_correct, answered_at = excluded.answered_at`,
        uid('ans'), attempt.id, question.id, String(choice), choice === Number(question.answer) ? 1 : 0, nowIso());
    }
  }
  await gradeAttempt(c, attempt.id, test, user.id);
  return c.json({ ok: true, result: await resultPayload(c, attempt.id, test) });
});

tests.get('/student/attempts/:id/result', async c => {
  const user = currentUser(c);
  const { attempt, test } = await loadedAttempt(c, c.req.param('id'), user.id);
  return c.json(await resultPayload(c, attempt.id, test));
});

tests.get('/student/progress', async c => {
  const user = currentUser(c);
  const attempts = await all<{ id: string; test_id: string; score: number; max_score: number; accuracy: number; correct_count: number; total: number; submitted_at: string; title: string; mode: string }>(c,
    `SELECT a.id, a.test_id, a.score, a.max_score, a.accuracy, a.correct_count, a.submitted_at, t.title, t.mode,
      (SELECT COUNT(*) FROM test_questions tq WHERE tq.test_id = t.id) AS total
     FROM attempts a JOIN tests t ON t.id = a.test_id
     WHERE a.student_id = ? AND a.status = 'submitted' ORDER BY a.submitted_at DESC LIMIT 60`, user.id);
  const topics = await all<{ chapter: string; total: number; correct: number }>(c,
    `SELECT COALESCE(NULLIF(q.chapter, ''), 'General') AS chapter, COUNT(aa.id) AS total,
      SUM(CASE WHEN aa.is_correct = 1 THEN 1 ELSE 0 END) AS correct
     FROM attempt_answers aa JOIN attempts a ON a.id = aa.attempt_id JOIN questions q ON q.id = aa.question_id
     WHERE a.student_id = ? AND a.status = 'submitted'
     GROUP BY chapter ORDER BY total DESC LIMIT 12`, user.id);
  const reviews = await one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM reviews WHERE user_id = ? AND due_at <= ?', user.id, nowIso());
  const totalCorrect = attempts.reduce((sum, row) => sum + Number(row.correct_count), 0);
  const xp = attempts.reduce((sum, row) => sum + Number(row.correct_count) * 10 + (Number(row.accuracy) === 100 ? 25 : 0), 0);
  const average = attempts.length ? Math.round(attempts.reduce((sum, row) => sum + Number(row.accuracy), 0) / attempts.length) : 0;
  const best = attempts.reduce((max, row) => Math.max(max, Number(row.accuracy)), 0);
  const days = [...new Set(attempts.map(row => (row.submitted_at ?? '').slice(0, 10)))].filter(Boolean);
  return c.json({
    attempts, topics,
    summary: {
      tests: attempts.length, average, best, correctAnswers: totalCorrect, xp,
      dueReviews: Number(reviews?.n ?? 0), activeDays: days.length,
      recommended: topics.filter(row => Number(row.total) > 0 && Number(row.correct) / Number(row.total) < 0.7)
        .map(row => ({ chapter: row.chapter, accuracy: Math.round((Number(row.correct) / Number(row.total)) * 100) })),
    },
  });
});

export default tests;
