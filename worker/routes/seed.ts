import { Hono } from 'hono';
import { all, audit, exec, fail, hashPassword, nowIso, one, uid, type AppEnv } from '../lib';

const seed = new Hono<AppEnv>();

const DEMO_PASSWORD = 'Learnova#2026';

type SeedUser = { id: string; name: string; email: string; role: 'admin' | 'teacher' | 'student' };

async function addUser(c: Parameters<typeof exec>[0], user: SeedUser) {
  await exec(c, 'INSERT INTO users (id, email, name, role, status, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    user.id, user.email, user.name, user.role, 'active', await hashPassword(DEMO_PASSWORD), nowIso());
  await exec(c, 'INSERT INTO profiles (user_id, grade, exam, language, subjects, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    user.id, user.role === 'student' ? 'Grade 10' : '', user.role === 'student' ? 'TNPSC Group IV' : 'Personal learning',
    'English', user.role === 'student' ? '["Mathematics","Science"]' : '[]', nowIso());
}

const SECTIONS = [
  {
    title: 'Variables and Expressions',
    text: `A variable is a letter that stands for an unknown number. In the expression 3x + 5, the variable is x and 3 is its coefficient.
To translate words into algebra, look for the operation words: "sum" and "more than" mean addition, "difference" and "less than" mean subtraction, "product" means multiplication, and "quotient" means division.
Example: "five more than three times a number x" becomes 3x + 5. Note that "three times the sum of x and 5" is written 3(x + 5); the brackets change the meaning.
To evaluate an expression, substitute the value of the variable and follow the order of operations. For 2x + 7 with x = 4, multiply first: 2 x 4 = 8, then add 7 to get 15.`,
  },
  {
    title: 'Solving Linear Equations',
    text: `A linear equation contains a variable to the first power only. The goal is to isolate the variable using inverse operations, keeping both sides balanced.
Solve 3x - 7 = 14: add 7 to both sides to get 3x = 21, then divide by 3 to get x = 7. Always check by substituting the answer back into the original equation.
When brackets are present, expand first: 5(x - 2) = 20 becomes 5x - 10 = 20, so 5x = 30 and x = 6.
Systems of relations often appear in exam questions. If 2x + 3 = 11, then 2x = 8 and x = 4, so 4x + 1 = 17. Reading the whole question before solving saves time.`,
  },
  {
    title: 'Quadratic Expressions',
    text: `A quadratic expression has the form ax^2 + bx + c with a not equal to zero. A difference of squares factors as a^2 - b^2 = (a - b)(a + b), so x^2 - 9 = (x - 3)(x + 3).
To factor x^2 + bx + c, find two numbers whose product is c and whose sum is b. For x^2 - 5x + 6, the numbers are -2 and -3, giving (x - 2)(x - 3).
The zero product property says that if a product is zero, at least one factor is zero. Therefore the roots of x^2 - 5x + 6 = 0 are x = 2 and x = 3.
The quadratic formula x = (-b +/- sqrt(b^2 - 4ac)) / 2a solves any quadratic. The discriminant b^2 - 4ac tells you how many real roots exist.`,
  },
  {
    title: 'Word Problems and Applications',
    text: `Word problems reward a careful, step-by-step translation. Name the unknown, write an equation from the relationships, solve it, and check that the answer is sensible in context.
Example: a rectangle's length is 3 cm more than twice its width. Let the width be w = 4 cm, so the length is 2 x 4 + 3 = 11 cm. The area is length x width = 11 x 4 = 44 cm^2.
Speed problems use the relation distance = speed x time. A train covering 240 km in 3 hours has an average speed of 240 / 3 = 80 km/h.
Consecutive even numbers differ by 2. If two consecutive even numbers add to 46, write n + (n + 2) = 46, so 2n = 44, n = 22 and the larger number is 24.`,
  },
];

const QUESTIONS: Array<{ chapter: string; prompt: string; options: string[]; answer: number; explanation: string; difficulty: string }> = [
  { chapter: 'Variables and Expressions', prompt: 'Which expression represents “five more than three times a number x”?', options: ['3x + 5', '5x + 3', '3(x + 5)', '5 − 3x'], answer: 0, explanation: '“Three times x” is 3x, and “five more than” adds 5, giving 3x + 5.', difficulty: 'Easy' },
  { chapter: 'Variables and Expressions', prompt: 'Evaluate 2x + 7 when x = 4.', options: ['13', '14', '15', '18'], answer: 2, explanation: 'Multiply first: 2 × 4 = 8. Then 8 + 7 = 15.', difficulty: 'Easy' },
  { chapter: 'Solving Linear Equations', prompt: 'Solve 3x − 7 = 14.', options: ['x = 5', 'x = 7', 'x = 3', 'x = 21'], answer: 1, explanation: 'Add 7 to both sides: 3x = 21. Divide by 3: x = 7.', difficulty: 'Easy' },
  { chapter: 'Solving Linear Equations', prompt: 'Solve 5(x − 2) = 20.', options: ['x = 2', 'x = 4', 'x = 6', 'x = 8'], answer: 2, explanation: 'Expand: 5x − 10 = 20, so 5x = 30 and x = 6.', difficulty: 'Medium' },
  { chapter: 'Solving Linear Equations', prompt: 'If 2x + 3 = 11, what is the value of 4x + 1?', options: ['13', '15', '17', '19'], answer: 2, explanation: '2x = 8 so x = 4. Then 4(4) + 1 = 17.', difficulty: 'Medium' },
  { chapter: 'Quadratic Expressions', prompt: 'Factor x² − 9.', options: ['(x − 3)(x + 3)', '(x − 9)(x + 1)', '(x − 3)²', '(x + 9)(x − 1)'], answer: 0, explanation: 'This is a difference of squares: a² − b² = (a − b)(a + b) with a = x and b = 3.', difficulty: 'Medium' },
  { chapter: 'Quadratic Expressions', prompt: 'What are the roots of x² − 5x + 6 = 0?', options: ['x = 1 and x = 6', 'x = 2 and x = 3', 'x = −2 and x = −3', 'x = 0 and x = 5'], answer: 1, explanation: 'The factors of 6 that sum to −5 are −2 and −3, so (x − 2)(x − 3) = 0 and x = 2 or 3.', difficulty: 'Medium' },
  { chapter: 'Word Problems and Applications', prompt: 'A rectangle’s length is 3 cm more than twice its width. If the width is 4 cm, what is the area?', options: ['28 cm²', '44 cm²', '56 cm²', '64 cm²'], answer: 1, explanation: 'Length = 2 × 4 + 3 = 11 cm. Area = 11 × 4 = 44 cm².', difficulty: 'Medium' },
  { chapter: 'Word Problems and Applications', prompt: 'A train travels 240 km in 3 hours. What is its average speed?', options: ['60 km/h', '70 km/h', '80 km/h', '90 km/h'], answer: 2, explanation: 'Speed = distance ÷ time = 240 ÷ 3 = 80 km/h.', difficulty: 'Easy' },
  { chapter: 'Word Problems and Applications', prompt: 'The sum of two consecutive even numbers is 46. What is the larger number?', options: ['22', '24', '26', '28'], answer: 1, explanation: 'n + (n + 2) = 46 gives 2n = 44, so n = 22 and the larger number is 24.', difficulty: 'Hard' },
];

const FORMULA_SHEET = `Learnova demo material — Algebra formula sheet

1. Linear equations: ax + b = c  =>  x = (c - b) / a
2. Difference of squares: a^2 - b^2 = (a - b)(a + b)
3. Perfect square: (a + b)^2 = a^2 + 2ab + b^2
4. Quadratic formula: x = (-b +/- sqrt(b^2 - 4ac)) / (2a)
5. Discriminant: b^2 - 4ac. Positive: two real roots. Zero: one repeated root. Negative: no real roots.
6. Speed: distance = speed x time
7. Rectangle area: length x width

This file is seeded demo content so the sharing workflow can be explored without an upload.
`;

seed.post('/dev/seed', async c => {
  if (c.env.ALLOW_SEED !== 'true') fail('Seeding is disabled on this deployment.', 404);
  const expected = c.env.SEED_TOKEN;
  if (!expected || c.req.header('x-seed-token') !== expected) fail('Invalid seed token.', 403);
  const existing = await one<{ id: string }>(c, 'SELECT id FROM users WHERE email = ?', 'teacher@learnova.demo');
  if (existing) {
    const classroom = await one<{ id: string }>(c, 'SELECT id FROM classrooms WHERE owner_id = ? AND name = ?', existing.id, 'Grade 10 — Mathematics');
    const tests = await all<{ id: string; title: string }>(c, 'SELECT id, title FROM tests WHERE owner_id = ?', existing.id);
    const find = (title: string) => tests.find(row => row.title === title)?.id;
    return c.json({
      seeded: true,
      existing: true,
      password: DEMO_PASSWORD,
      accounts: ['admin@learnova.demo', 'teacher@learnova.demo', 'teacher2@learnova.demo', 'student@learnova.demo', 'student2@learnova.demo'],
      classroomId: classroom?.id ?? null,
      tests: {
        testMode: find('Algebra Unit Test 1'),
        learningMode: find('Algebra Practice — Learning Mode'),
        scheduled: find('Algebra Check-in (opens tomorrow)'),
      },
      inviteToken: 'demo-invite-token',
    });
  }

  const admin: SeedUser = { id: uid('usr'), name: 'Platform Admin', email: 'admin@learnova.demo', role: 'admin' };
  const teacher: SeedUser = { id: uid('usr'), name: 'Meera Raghavan', email: 'teacher@learnova.demo', role: 'teacher' };
  const teacher2: SeedUser = { id: uid('usr'), name: 'Ravi Menon', email: 'teacher2@learnova.demo', role: 'teacher' };
  const student: SeedUser = { id: uid('usr'), name: 'Arun Kumar', email: 'student@learnova.demo', role: 'student' };
  const student2: SeedUser = { id: uid('usr'), name: 'Divya Suresh', email: 'student2@learnova.demo', role: 'student' };
  for (const user of [admin, teacher, teacher2, student, student2]) await addUser(c, user);

  const mathClass = uid('cls');
  const scienceClass = uid('cls');
  await exec(c, 'INSERT INTO classrooms (id, owner_id, name, description, subject, archived, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    mathClass, teacher.id, 'Grade 10 — Mathematics', 'Algebra and geometry foundations for the term.', 'Mathematics', nowIso(), nowIso());
  await exec(c, 'INSERT INTO classrooms (id, owner_id, name, description, subject, archived, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    scienceClass, teacher2.id, 'Grade 10 — Science', 'Physics and chemistry warm-ups.', 'Science', nowIso(), nowIso());

  const algebraRoom = uid('room');
  const geometryRoom = uid('room');
  const physicsRoom = uid('room');
  await exec(c, 'INSERT INTO rooms (id, classroom_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)', algebraRoom, mathClass, 'Algebra Group', 'Linear equations and expressions.', nowIso());
  await exec(c, 'INSERT INTO rooms (id, classroom_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)', geometryRoom, mathClass, 'Geometry Group', 'Shapes, area and proofs.', nowIso());
  await exec(c, 'INSERT INTO rooms (id, classroom_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)', physicsRoom, scienceClass, 'Physics Group', 'Motion and forces.', nowIso());

  await exec(c, 'INSERT INTO memberships (id, classroom_id, user_id, role, room_id, created_at) VALUES (?, ?, ?, ?, ?, ?)', uid('mem'), mathClass, student.id, 'student', algebraRoom, nowIso());
  await exec(c, 'INSERT INTO memberships (id, classroom_id, user_id, role, room_id, created_at) VALUES (?, ?, ?, ?, ?, ?)', uid('mem'), mathClass, student2.id, 'student', geometryRoom, nowIso());
  await exec(c, 'INSERT INTO memberships (id, classroom_id, user_id, role, room_id, created_at) VALUES (?, ?, ?, ?, ?, ?)', uid('mem'), scienceClass, student2.id, 'student', physicsRoom, nowIso());

  const materialKey = 'materials/' + teacher.id + '/demo-formula-sheet/formula-sheet.txt';
  await c.env.FILES.put(materialKey, FORMULA_SHEET, { httpMetadata: { contentType: 'text/plain' }, customMetadata: { owner: teacher.id } });
  const materialId = uid('mat');
  await exec(c, `INSERT INTO materials (id, owner_id, folder_id, title, file_name, mime_type, size, storage_key, status, created_at, updated_at)
    VALUES (?, ?, NULL, ?, ?, 'text/plain', ?, ?, 'ready', ?, ?)`,
    materialId, teacher.id, 'Algebra Formula Sheet', 'algebra-formula-sheet.txt', FORMULA_SHEET.length, materialKey, nowIso(), nowIso());
  await exec(c, 'INSERT INTO material_shares (id, material_id, classroom_id, shared_by, created_at) VALUES (?, ?, ?, ?, ?)',
    uid('shr'), materialId, mathClass, teacher.id, nowIso());

  const privateKey = 'materials/' + teacher2.id + '/demo-private/notes.txt';
  await c.env.FILES.put(privateKey, 'Private planning notes for the Science classroom. Not shared with any other teacher.', { httpMetadata: { contentType: 'text/plain' } });
  await exec(c, `INSERT INTO materials (id, owner_id, folder_id, title, file_name, mime_type, size, storage_key, status, created_at, updated_at)
    VALUES (?, ?, NULL, ?, ?, 'text/plain', 88, ?, 'ready', ?, ?)`,
    uid('mat'), teacher2.id, 'Science planning notes (private)', 'science-planning.txt', privateKey, nowIso(), nowIso());

  const bookId = uid('bok');
  await exec(c, 'INSERT INTO books (id, owner_id, material_id, title, subject, exam, grade, language, section_count, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)',
    bookId, teacher.id, 'Algebra Basics', 'Mathematics', 'TNPSC Group IV', 'Grade 10', 'English', SECTIONS.length, nowIso());
  for (let index = 0; index < SECTIONS.length; index += 1) {
    await exec(c, 'INSERT INTO book_sections (id, book_id, idx, title, text, page_no, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      uid('sec'), bookId, index, SECTIONS[index].title, SECTIONS[index].text, index + 1, nowIso());
  }
  const questionIds: string[] = [];
  for (const question of QUESTIONS) {
    const id = uid('qst');
    questionIds.push(id);
    await exec(c, `INSERT INTO questions (id, owner_id, book_id, type, chapter, prompt, options, answer, explanation, difficulty, source_ref, status, created_at)
      VALUES (?, ?, ?, 'mcq', ?, ?, ?, ?, ?, ?, ?, 'approved', ?)`,
      id, teacher.id, bookId, question.chapter, question.prompt, JSON.stringify(question.options), String(question.answer),
      question.explanation, question.difficulty, 'Algebra Basics · ' + question.chapter, nowIso());
  }

  const now = Date.now();
  const testId = uid('tst');
  await exec(c, `INSERT INTO tests (id, owner_id, classroom_id, title, description, mode, start_at, end_at, duration_minutes, attempt_limit, pass_mark,
    reveal_policy, show_review, shuffle, late_entry, published_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'test', ?, ?, 30, 1, 50, 'immediate', 1, 0, 1, ?, ?, ?)`,
    testId, teacher.id, mathClass, 'Algebra Unit Test 1', 'Demo/Test Mode assessment covering expressions and linear equations.', 
    new Date(now - 30 * 60000).toISOString(), new Date(now + 7 * 86400000).toISOString(), nowIso(), nowIso(), nowIso());
  for (let index = 0; index < Math.min(5, questionIds.length); index += 1) {
    await exec(c, 'INSERT INTO test_questions (id, test_id, question_id, position, marks) VALUES (?, ?, ?, ?, 1)',
      uid('tq'), testId, questionIds[index], index + 1);
  }

  const practiceId = uid('tst');
  await exec(c, `INSERT INTO tests (id, owner_id, classroom_id, title, description, mode, start_at, end_at, duration_minutes, attempt_limit, pass_mark,
    reveal_policy, show_review, shuffle, late_entry, published_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'learning', ?, ?, 45, 3, 40, 'immediate', 1, 1, 1, ?, ?, ?)`,
    practiceId, teacher.id, mathClass, 'Algebra Practice — Learning Mode', 'Practice with instant feedback after every answer.', 
    new Date(now - 86400000).toISOString(), new Date(now + 14 * 86400000).toISOString(), nowIso(), nowIso(), nowIso());
  for (let index = 5; index < Math.min(10, questionIds.length); index += 1) {
    await exec(c, 'INSERT INTO test_questions (id, test_id, question_id, position, marks) VALUES (?, ?, ?, ?, 1)',
      uid('tq'), practiceId, questionIds[index], index - 4);
  }

  const scheduledId = uid('tst');
  await exec(c, `INSERT INTO tests (id, owner_id, classroom_id, title, description, mode, start_at, end_at, duration_minutes, attempt_limit, pass_mark,
    reveal_policy, show_review, shuffle, late_entry, published_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'test', ?, ?, 20, 1, 50, 'after_end', 1, 0, 0, ?, ?, ?)`,
    scheduledId, teacher.id, mathClass, 'Algebra Check-in (opens tomorrow)', 'Short scheduled check-in. Opens at the scheduled time only.', 
    new Date(now + 86400000).toISOString(), new Date(now + 2 * 86400000).toISOString(), nowIso(), nowIso(), nowIso());
  for (let index = 0; index < Math.min(3, questionIds.length); index += 1) {
    await exec(c, 'INSERT INTO test_questions (id, test_id, question_id, position, marks) VALUES (?, ?, ?, ?, 1)',
      uid('tq'), scheduledId, questionIds[index], index + 1);
  }

  await exec(c, 'INSERT INTO invitations (id, classroom_id, email, room_id, token, status, invited_by, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    uid('inv'), mathClass, 'newstudent@learnova.demo', geometryRoom, 'demo-invite-token', 'pending', teacher.id,
    new Date(now + 7 * 86400000).toISOString(), nowIso());

  await audit(c, admin.id, 'demo.seed', 'platform', null, 'Seeded demo data');
  return c.json({
    seeded: true,
    password: DEMO_PASSWORD,
    accounts: [
      { email: 'admin@learnova.demo', role: 'admin', name: 'Platform Admin' },
      { email: 'teacher@learnova.demo', role: 'teacher', name: 'Meera Raghavan' },
      { email: 'teacher2@learnova.demo', role: 'teacher', name: 'Ravi Menon' },
      { email: 'student@learnova.demo', role: 'student', name: 'Arun Kumar' },
      { email: 'student2@learnova.demo', role: 'student', name: 'Divya Suresh' },
    ],
    classroomId: mathClass,
    tests: { testMode: testId, learningMode: practiceId, scheduled: scheduledId },
    inviteToken: 'demo-invite-token',
  }, 201);
});

export default seed;
