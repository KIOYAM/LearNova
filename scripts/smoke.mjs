/**
 * Integration + security smoke tests for Learnova.
 * Requires the Worker to be running:  npm run worker
 * Usage: node scripts/smoke.mjs [baseUrl]
 */
import assert from 'node:assert/strict';

const BASE = (process.argv[2] ?? process.env.LEARNOVA_URL ?? 'http://127.0.0.1:8787').replace(/\/$/, '');
let passed = 0;
const failures = [];

async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log('  ok   ' + name);
  } catch (err) {
    failures.push({ name, error: err });
    console.log('  FAIL ' + name + '\n       ' + (err instanceof Error ? err.message : String(err)));
  }
}

async function request(method, path, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const response = await fetch(BASE + path, { method, headers, body: payload });
  const text = await response.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  return { status: response.status, data, headers: response.headers };
}

async function login(email, password = 'Learnova#2026') {
  const result = await request('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(result.status, 200, 'login failed for ' + email + ': ' + JSON.stringify(result.data));
  return result.data.token;
}

const UNSAFE_KEYS = ['answer', 'correctAnswer', 'explanation', 'answerKey', 'is_correct', 'isCorrect', 'marks_awarded'];

function assertNoAnswerKey(questions, label) {
  for (const question of questions) {
    const keys = Object.keys(question);
    for (const unsafe of UNSAFE_KEYS) {
      assert.equal(keys.includes(unsafe), false, label + ': question payload leaked "' + unsafe + '" — ' + JSON.stringify(question).slice(0, 220));
    }
  }
}

console.log('Learnova smoke tests against ' + BASE + '\n');

const health = await request('GET', '/api/health');
if (health.status !== 200 || !health.data?.ok) {
  console.error('The Worker is not responding at ' + BASE + '. Start it with: npm run worker');
  process.exit(1);
}

let seed = await request('POST', '/api/dev/seed', {});
await check('demo seed is guarded when no token is supplied', async () => {
  assert.equal(seed.status, 403);
});

const { readFileSync } = await import('node:fs');
const vars = Object.fromEntries(readFileSync('.dev.vars', 'utf8').split(/\r?\n/)
  .filter(line => line && !line.startsWith('#') && line.includes('='))
  .map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
const seeded = await fetch(BASE + '/api/dev/seed', { method: 'POST', headers: { 'x-seed-token': vars.SEED_TOKEN } });
const seedBody = await seeded.json();
assert.ok(seeded.ok, 'seeding failed: ' + JSON.stringify(seedBody));

const teacher = await login('teacher@learnova.demo');
const teacher2 = await login('teacher2@learnova.demo');
const student = await login('student@learnova.demo');
const student2 = await login('student2@learnova.demo');
const admin = await login('admin@learnova.demo');

let mathId = seedBody.classroomId;
if (!mathId) {
  const list = await request('GET', '/api/classrooms', { token: teacher });
  mathId = list.data.classrooms.find(room => room.name.includes('Mathematics')).id;
}

console.log('\nAssessment authoring');
const scheduledId = seedBody.tests?.scheduled;
const bank = await request('GET', '/api/questions?status=approved', { token: teacher });
const questionIds = (bank.data.questions ?? []).slice(0, 5).map(question => question.id);
assert.ok(questionIds.length >= 4, 'the demo question bank needs approved questions');

async function createPublishedTest(mode) {
  const title = 'Smoke ' + mode + ' ' + Date.now();
  const created = await request('POST', '/api/tests', { token: teacher, body: { classroomId: mathId, title, mode } });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.test.id;
  const added = await request('POST', '/api/tests/' + id + '/questions', { token: teacher, body: { questionIds: questionIds.slice(0, mode === 'test' ? 5 : 3) } });
  assert.equal(added.status, 200, JSON.stringify(added.data));
  const published = await request('POST', '/api/tests/' + id + '/publish', {
    token: teacher,
    body: {
      startAt: new Date(Date.now() - 3600_000).toISOString(),
      endAt: new Date(Date.now() + 86400_000).toISOString(),
      durationMinutes: 30, attemptLimit: 1, passMark: 50, revealPolicy: 'immediate',
      showReview: true, shuffle: false, lateEntry: true,
    },
  });
  assert.equal(published.status, 200, JSON.stringify(published.data));
  return id;
}

const testModeId = await createPublishedTest('test');
const learningId = await createPublishedTest('learning');

await check('teacher crafts, schedules and publishes an assessment', async () => {
  const detail = await request('GET', '/api/tests/' + testModeId, { token: teacher });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.test.phase, 'live');
  assert.equal(detail.data.questions.length, 5);
  const listed = await request('GET', '/api/classrooms/' + mathId, { token: teacher });
  assert.ok(listed.data.tests.some(test => test.id === testModeId));
});

await check('teacher sees their classrooms and assessments', async () => {
  const rooms = await request('GET', '/api/classrooms', { token: teacher });
  assert.equal(rooms.status, 200);
  assert.ok(rooms.data.classrooms.some(room => room.id === mathId));
  const tests = await request('GET', '/api/tests', { token: teacher });
  assert.equal(tests.status, 200);
  assert.ok(tests.data.tests.length >= 2);
});

await check('student receives only their assigned assessments', async () => {
  const result = await request('GET', '/api/student/assessments', { token: student });
  assert.equal(result.status, 200);
  assert.ok(result.data.assessments.length >= 2);
  assert.ok(result.data.assessments.every(item => Object.keys(item).includes('phase')));
  assert.ok(!JSON.stringify(result.data).includes('"answer"'), 'assessment list leaked answer data');
});

console.log('\nAnswer-key protection (Demo/Test mode)');
let attemptId;
await check('starting a test-mode attempt returns student-safe questions only', async () => {
  const result = await request('POST', '/api/student/tests/' + testModeId + '/start', { token: student });
  assert.equal(result.status, 201, JSON.stringify(result.data));
  attemptId = result.data.attempt.id;
  assert.ok(result.data.questions.length === 5);
  assertNoAnswerKey(result.data.questions, 'start payload');
  assert.deepEqual(Object.keys(result.data.feedback ?? {}), [], 'feedback must be empty before answering');
  assert.ok(!('answer' in (result.data.questions[0] ?? {})), 'answer field present in question');
});

await check('answering in test mode saves without revealing correctness', async () => {
  const attempt = await request('GET', '/api/student/attempts/' + attemptId, { token: student });
  const first = attempt.data.questions[0];
  const result = await request('POST', '/api/student/attempts/' + attemptId + '/answer', { token: student, body: { questionId: first.id, choice: 0 } });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.feedback, null, 'test mode returned feedback during the attempt');
  assert.equal(result.data.saved, true);
});

await check('attempt payload after answering still contains no answer key', async () => {
  const result = await request('GET', '/api/student/attempts/' + attemptId, { token: student });
  assert.equal(result.status, 200);
  assertNoAnswerKey(result.data.questions, 'resume payload');
  assert.deepEqual(Object.keys(result.data.feedback ?? {}), [], 'test mode feedback leaked');
});

await check('invalid option indexes are rejected', async () => {
  const attempt = await request('GET', '/api/student/attempts/' + attemptId, { token: student });
  const first = attempt.data.questions[0];
  const result = await request('POST', '/api/student/attempts/' + attemptId + '/answer', { token: student, body: { questionId: first.id, choice: 99 } });
  assert.equal(result.status, 400);
});

console.log('\nServer-side grading');
let firstResult;
await check('submission is graded on the server and returns a summary', async () => {
  const result = await request('POST', '/api/student/attempts/' + attemptId + '/submit', { token: student, body: { answers: {} } });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  firstResult = result.data.result;
  assert.equal(firstResult.attempt.status, 'submitted');
  assert.equal(firstResult.attempt.correct + firstResult.attempt.wrong + firstResult.attempt.unanswered, 5);
  assert.ok(firstResult.attempt.maxScore >= 5);
  assert.ok(firstResult.released === true, 'immediate release should be visible after submission');
});

await check('duplicate submission is idempotent and does not create a second attempt', async () => {
  const again = await request('POST', '/api/student/attempts/' + attemptId + '/submit', { token: student, body: {} });
  assert.equal(again.status, 200);
  assert.equal(again.data.alreadySubmitted, true);
  assert.equal(again.data.result.attempt.score, firstResult.attempt.score);
  const tests = await request('GET', '/api/tests/' + testModeId + '/results', { token: teacher });
  const mine = tests.data.attempts.filter(row => row.student_id && row.status === 'submitted');
  assert.equal(mine.length, 1, 'duplicate attempts were created');
});

await check('client-supplied scores are ignored', async () => {
  const result = await request('POST', '/api/student/attempts/' + attemptId + '/submit', { token: student, body: { score: 100, correct: 5 } });
  assert.equal(result.status, 200);
  assert.equal(result.data.result.attempt.score, firstResult.attempt.score);
});

console.log('\nLearning mode');
let learningAttempt;
await check('learning mode gives immediate, server-side feedback', async () => {
  const start = await request('POST', '/api/student/tests/' + learningId + '/start', { token: student });
  assert.ok([200, 201].includes(start.status), JSON.stringify(start.data));
  learningAttempt = start.data.attempt.id;
  const question = start.data.questions[0];
  const answer = await request('POST', '/api/student/attempts/' + learningAttempt + '/answer', { token: student, body: { questionId: question.id, choice: 0 } });
  assert.equal(answer.status, 200, JSON.stringify(answer.data));
  assert.ok(answer.data.feedback, 'learning mode returned no feedback');
  assert.equal(typeof answer.data.feedback.correct, 'boolean');
  assert.equal(typeof answer.data.feedback.correctAnswer, 'number');
});

await check('learning-mode start payload still hides answers before answering', async () => {
  const start = await request('POST', '/api/student/tests/' + learningId + '/start', { token: student });
  assertNoAnswerKey(start.data.questions, 'learning start');
});

await check('scheduled assessment cannot be started early', async () => {
  const result = await request('POST', '/api/student/tests/' + scheduledId + '/start', { token: student });
  assert.equal(result.status, 403, JSON.stringify(result.data));
  assert.match(String(result.data.error), /opens|closed|not yet/i);
});

console.log('\nIsolation and role enforcement');
await check('a non-owner teacher cannot open another teacher assessment', async () => {
  const result = await request('GET', '/api/tests/' + testModeId, { token: teacher2 });
  assert.equal(result.status, 404);
});

await check('a non-owner teacher cannot read classroom materials', async () => {
  const result = await request('GET', '/api/classrooms/' + mathId + '/materials', { token: teacher2 });
  assert.equal(result.status, 403);
});

await check('a student cannot read the assessment builder payload', async () => {
  const result = await request('GET', '/api/tests/' + testModeId, { token: student });
  assert.equal(result.status, 404);
});

await check('a student cannot read another student attempt', async () => {
  const result = await request('GET', '/api/student/attempts/' + attemptId, { token: student2 });
  assert.equal(result.status, 403);
});

await check('admin overview is restricted and available to admins', async () => {
  const denied = await request('GET', '/api/admin/overview', { token: teacher });
  assert.equal(denied.status, 403);
  const allowed = await request('GET', '/api/admin/overview', { token: admin });
  assert.equal(allowed.status, 200);
  assert.ok(allowed.data.users.total >= 5);
});

await check('an administrator cannot demote their own account', async () => {
  const me = await request('GET', '/api/auth/me', { token: admin });
  const result = await request('PATCH', '/api/admin/users/' + me.data.user.id, { token: admin, body: { role: 'student' } });
  assert.equal(result.status, 400);
});

console.log('\nMaterials, folders and sharing');
let materialId;
await check('teacher uploads a PDF and the file is validated', async () => {
  const form = new FormData();
  form.append('file', new File(['not really a pdf'], 'fake.pdf', { type: 'application/pdf' }));
  const result = await request('POST', '/api/materials', { token: teacher, form });
  assert.equal(result.status, 415, 'a fake PDF must be rejected by content check');
});

await check('teacher uploads a valid text material', async () => {
  const form = new FormData();
  form.append('file', new File(['Algebra revision notes: a(b + c) = ab + ac.'], 'notes.txt', { type: 'text/plain' }));
  form.append('title', 'Smoke test notes');
  const result = await request('POST', '/api/materials', { token: teacher, form });
  assert.equal(result.status, 201, JSON.stringify(result.data));
  materialId = result.data.material.id;
});

await check('material is private until shared', async () => {
  const own = await request('GET', '/api/materials/' + materialId + '/download', { token: teacher });
  assert.equal(own.status, 200);
  const other = await request('GET', '/api/materials/' + materialId + '/download', { token: student });
  assert.equal(other.status, 403);
});

await check('sharing exposes it only to the target classroom', async () => {
  const share = await request('POST', '/api/materials/' + materialId + '/shares', { token: teacher, body: { classroomIds: [mathId] } });
  assert.equal(share.status, 200, JSON.stringify(share.data));
  const member = await request('GET', '/api/materials/' + materialId + '/download', { token: student });
  assert.equal(member.status, 200);
  const outsider = await request('GET', '/api/materials/' + materialId + '/download', { token: teacher2 });
  assert.equal(outsider.status, 403);
});

await check('revoking a share removes access without deleting the file', async () => {
  const detail = await request('GET', '/api/materials/' + materialId, { token: teacher });
  const shareId = detail.data.shares[0].id;
  const revoke = await request('DELETE', '/api/shares/' + shareId, { token: teacher });
  assert.equal(revoke.status, 200);
  const denied = await request('GET', '/api/materials/' + materialId + '/download', { token: student });
  assert.equal(denied.status, 403);
  const stillOwned = await request('GET', '/api/materials/' + materialId + '/download', { token: teacher });
  assert.equal(stillOwned.status, 200);
});

await check('nested folders persist and can be moved', async () => {
  const parent = await request('POST', '/api/folders', { token: teacher, body: { name: 'Smoke parent' } });
  assert.equal(parent.status, 201);
  const child = await request('POST', '/api/folders', { token: teacher, body: { name: 'Smoke child', parentId: parent.data.folder.id } });
  assert.equal(child.status, 201);
  const move = await request('PATCH', '/api/materials/' + materialId, { token: teacher, body: { folderId: child.data.folder.id } });
  assert.equal(move.status, 200);
  const listing = await request('GET', '/api/materials?folderId=' + child.data.folder.id, { token: teacher });
  assert.ok(listing.data.materials.some(row => row.id === materialId));
  const listingParent = await request('GET', '/api/materials?folderId=' + parent.data.folder.id, { token: teacher });
  assert.equal(listingParent.data.folders.length, 1);
});

console.log('\nInvitations');
await check('invitation acceptance requires the invited email', async () => {
  const invitee = 'smoke.' + Date.now() + '@learnova.demo';
  const invited = await request('POST', '/api/classrooms/' + mathId + '/invitations', { token: teacher, body: { email: invitee } });
  assert.equal(invited.status, 201, JSON.stringify(invited.data));
  const token = invited.data.invitation.token;
  const wrongEmail = await request('POST', '/api/auth/register', { body: { name: 'Wrong Email', email: 'wrong.' + Date.now() + '@learnova.demo', password: 'Learnova#2026', role: 'student' } });
  assert.equal(wrongEmail.status, 201);
  const denied = await request('POST', '/api/invitations/accept', { token: wrongEmail.data.token, body: { token } });
  assert.equal(denied.status, 403);
  const fresh = await request('POST', '/api/auth/register', { body: { name: 'Smoke Student', email: invitee, password: 'Learnova#2026', role: 'student' } });
  assert.equal(fresh.status, 201);
  const accepted = await request('POST', '/api/invitations/accept', { token: fresh.data.token, body: { token } });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.data));
  const assessments = await request('GET', '/api/student/assessments', { token: fresh.data.token });
  assert.ok(assessments.data.assessments.length >= 2);
  const reuse = await request('POST', '/api/invitations/accept', { token: wrongEmail.data.token, body: { token } });
  assert.ok([403, 409, 410].includes(reuse.status));
});

console.log('\nAI features without a provider key');
await check('question generation fails clearly without an AI key', async () => {
  const books = await request('GET', '/api/books', { token: teacher });
  const bookId = books.data.books[0].id;
  const result = await request('POST', '/api/questions/generate', { token: teacher, body: { bookId, count: 5 } });
  assert.equal(result.status, 409, JSON.stringify(result.data));
  assert.match(String(result.data.error), /key|provider/i);
});

await check('tutor and coach do not fabricate answers without a key', async () => {
  const tutor = await request('POST', '/api/tutor', { token: student, body: { prompt: 'Explain factorising' } });
  assert.equal(tutor.status, 409, JSON.stringify(tutor.data));
  const coach = await request('POST', '/api/coach', { token: student });
  assert.ok([200, 409].includes(coach.status));
  if (coach.status === 200) assert.equal(coach.data.generatedBy, 'rules');
});

console.log('\nProgress and results');
await check('student progress reflects the real submitted attempt', async () => {
  const result = await request('GET', '/api/student/progress', { token: student });
  assert.equal(result.status, 200);
  assert.ok(result.data.summary.tests >= 1);
  assert.ok(result.data.topics.length >= 1);
  const expected = firstResult.attempt.correct * 10 + (firstResult.attempt.accuracy === 100 ? 25 : 0);
  assert.equal(result.data.summary.xp >= expected, true);
});

await check('teacher results include the submission and per-question stats', async () => {
  const result = await request('GET', '/api/tests/' + testModeId + '/results', { token: teacher });
  assert.equal(result.status, 200);
  assert.ok(result.data.attempts.some(row => row.accuracy === firstResult.attempt.accuracy));
  assert.ok(result.data.questionStats.length >= 3);
});

await check('results release policy hides answers when it should', async () => {
  const detail = await request('GET', '/api/tests/' + testModeId, { token: teacher });
  const updated = await request('PATCH', '/api/tests/' + testModeId, { token: teacher, body: { revealPolicy: 'manual' } });
  assert.equal(updated.status, 200, JSON.stringify(updated.data));
  const attempt = await request('GET', '/api/student/attempts/' + attemptId, { token: student });
  assert.equal(attempt.data.result.released, false);
  assert.equal(attempt.data.result.review, null);
  const release = await request('POST', '/api/tests/' + testModeId + '/release', { token: teacher });
  assert.equal(release.status, 200);
  const after = await request('GET', '/api/student/attempts/' + attemptId, { token: student });
  assert.equal(after.data.result.released, true);
  assert.ok(after.data.result.review.length >= 3);
  await request('PATCH', '/api/tests/' + testModeId, { token: teacher, body: { revealPolicy: 'immediate' } });
});

await check('unauthenticated requests are rejected', async () => {
  const result = await request('GET', '/api/classrooms');
  assert.equal(result.status, 401);
  const profile = await request('PUT', '/api/profile', { body: { name: 'Hacker' } });
  assert.equal(profile.status, 401);
});

await check('public achievement links can be revoked', async () => {
  const share = await request('POST', '/api/achievements/share', { token: student, body: { kind: 'test', title: 'Smoke achievement', detail: 'Scored well on a smoke test.' } });
  assert.equal(share.status, 200);
  const publicView = await request('GET', '/api/public/achievements/' + share.data.id);
  assert.equal(publicView.status, 200);
  assert.equal(publicView.data.achievement.title, 'Smoke achievement');
  const revoke = await request('DELETE', '/api/achievements/share/' + share.data.id, { token: student });
  assert.equal(revoke.status, 200);
  const gone = await request('GET', '/api/public/achievements/' + share.data.id);
  assert.equal(gone.status, 404);
});

console.log('\n' + passed + ' checks passed, ' + failures.length + ' failed.');
if (failures.length) {
  for (const failure of failures) console.log('- ' + failure.name);
  process.exit(1);
}
