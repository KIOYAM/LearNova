import { Hono } from 'hono';
import { aiErrorMessage, generateText, parseAiJson } from '../ai';
import {
  all, audit, currentUser, exec, fail, HttpError, notify, nowIso, one, optionsOf, text, uid,
  type AppContext, type AppEnv, type QuestionRow,
} from '../lib';
import { clientLimits, intSetting, loadPlatformSettings, studentCapacity } from '../settings';

const learning = new Hono<AppEnv>();

type SectionInput = { title?: string; text?: string; pageNo?: number };

type BookRow = {
  id: string; owner_id: string; material_id: string | null; title: string; subject: string; exam: string;
  grade: string; language: string; section_count: number; created_at: string;
  publish_status: 'draft' | 'published';
  visibility: 'private' | 'teachers' | 'students';
  published_at: string | null; published_by: string | null;
};

async function ownedBook(c: Parameters<typeof one>[0], id: string, userId: string): Promise<BookRow> {
  const book = await one<BookRow>(c, 'SELECT * FROM books WHERE id = ?', id);
  if (!book || book.owner_id !== userId) fail('Book not found in your library.', 404);
  return book;
}

/**
 * Resolves a book the current user may read. Ownership always wins; otherwise the
 * publish queue decides: 'teachers' is visible to every teacher (the platform catalog)
 * and 'students' is visible to learners enrolled in the owning teacher's classrooms.
 * Everything else returns 404 so private books do not leak their existence.
 */
async function readableBook(c: AppContext, id: string, user: { id: string; role: string }): Promise<BookRow> {
  const book = await one<BookRow>(c, 'SELECT * FROM books WHERE id = ?', id);
  if (!book) fail('Book not found.', 404);
  if (book.owner_id === user.id || user.role === 'admin') return book;
  if (book.publish_status === 'published') {
    if (book.visibility === 'teachers' && user.role === 'teacher') return book;
    if (book.visibility === 'students' && user.role === 'student') {
      const enrolled = await one<{ n: number }>(c,
        `SELECT COUNT(*) AS n FROM memberships m JOIN classrooms c ON c.id = m.classroom_id
         WHERE m.user_id = ? AND c.owner_id = ? AND m.role = 'student'`, user.id, book.owner_id);
      if (Number(enrolled?.n ?? 0) > 0) return book;
    }
  }
  fail('Book not found in your library.', 404);
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

learning.get('/books', async c => {
  const user = currentUser(c);
  const rows = await all<{ id: string; title: string; subject: string; exam: string; grade: string; language: string; section_count: number; created_at: string; material_id: string | null; questions: number; approved: number }>(c,
    `SELECT b.*, 
      (SELECT COUNT(*) FROM questions q WHERE q.book_id = b.id) AS questions,
      (SELECT COUNT(*) FROM questions q WHERE q.book_id = b.id AND q.status = 'approved') AS approved
     FROM books b WHERE b.owner_id = ? ORDER BY b.created_at DESC`, user.id);
  return c.json({ books: rows });
});

/**
 * Published catalogue for the current role. Teachers see platform/admin books that were
 * published to teachers; students see books their own teachers published to students.
 * This is what makes the publish queue meaningful instead of a stored flag.
 */
learning.get('/books/catalog', async c => {
  const user = currentUser(c);
  const base = `SELECT b.id, b.title, b.subject, b.exam, b.grade, b.language, b.section_count, b.created_at,
      b.publish_status, b.visibility, b.published_at, b.owner_id, u.name AS owner, u.role AS owner_role,
      (SELECT COUNT(*) FROM questions q WHERE q.book_id = b.id) AS questions
     FROM books b JOIN users u ON u.id = b.owner_id`;
  const rows = user.role === 'student'
    ? await all(c,
      base + ` WHERE b.publish_status = 'published' AND b.visibility = 'students'
        AND b.owner_id IN (
          SELECT c.owner_id FROM memberships m JOIN classrooms c ON c.id = m.classroom_id
          WHERE m.user_id = ? AND m.role = 'student')
        ORDER BY b.published_at DESC LIMIT 60`, user.id)
    : await all(c,
      base + ` WHERE b.publish_status = 'published' AND b.visibility = 'teachers' AND b.owner_id <> ?
        ORDER BY b.published_at DESC LIMIT 60`, user.id);
  return c.json({ books: rows });
});

/**
 * Client-facing caps. The browser reads its import/OCR/generation limits here instead of
 * keeping a hardcoded copy, so an administrator change applies on the next page load.
 */
learning.get('/limits', async c => {
  const user = currentUser(c);
  const limits = await clientLimits(c);
  return c.json({
    ...limits,
    students: user.role === 'teacher' ? await studentCapacity(c, user.id) : null,
  });
});

/**
 * Publish / unpublish toggle for the owner (and platform administrators). Publishing an
 * admin-owned book targets teachers; a teacher's own book targets their students.
 */
learning.post('/books/:id/publish', async c => {
  const user = currentUser(c);
  const book = await one<BookRow>(c, 'SELECT * FROM books WHERE id = ?', c.req.param('id'));
  if (!book) fail('Book not found.', 404);
  if (book.owner_id !== user.id && user.role !== 'admin') {
    fail('Only the book owner or a platform administrator can publish this book.', 403);
  }
  const body = (await c.req.json().catch(() => ({}))) as { published?: boolean; visibility?: string };
  const published = body.published === undefined ? book.publish_status !== 'published' : Boolean(body.published);
  const owner = await one<{ role: string }>(c, 'SELECT role FROM users WHERE id = ?', book.owner_id);
  const defaultAudience = owner?.role === 'admin' ? 'teachers' : 'students';
  const visibility = ['teachers', 'students'].includes(String(body.visibility))
    ? String(body.visibility)
    : book.visibility !== 'private' ? book.visibility : defaultAudience;
  await exec(c,
    `UPDATE books SET publish_status = ?, visibility = ?, published_at = ?, published_by = ? WHERE id = ?`,
    published ? 'published' : 'draft', visibility, published ? nowIso() : book.published_at,
    published ? user.id : null, book.id);
  if (book.owner_id !== user.id) {
    await notify(c, book.owner_id, 'book.publish', (published ? 'Published: ' : 'Unpublished: ') + book.title,
      'A platform administrator changed the catalogue state of your book.');
  }
  await audit(c, user.id, published ? 'book.publish' : 'book.unpublish', 'book', book.id, book.title + ' → ' + visibility);
  return c.json({ ok: true, published, visibility, publish_status: published ? 'published' : 'draft' });
});

learning.post('/books', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const title = text(body.title, 160);
  const sections = Array.isArray(body.sections) ? (body.sections as SectionInput[]) : [];
  if (title.length < 2) fail('Give the book a title.', 400);
  if (!sections.length) fail('The document has no readable sections.', 400);
  // Import caps come from platform_settings, not from constants in this file.
  const settings = await loadPlatformSettings(c);
  const maxSections = intSetting(settings, 'max_book_sections');
  const maxSectionChars = intSetting(settings, 'max_section_chars');
  const maxImportChars = intSetting(settings, 'max_import_chars');
  if (sections.length > maxSections) fail('This document has ' + sections.length + ' sections; the limit is ' + maxSections + '. Split it into volumes.', 413);
  const cleaned = sections.map((section, index) => ({
    title: text(section.title, 120) || 'Section ' + (index + 1),
    text: String(section.text ?? ''),
    pageNo: Number.isFinite(Number(section.pageNo)) ? Number(section.pageNo) : null,
  }));
  if (cleaned.some(section => !section.text.trim())) fail('Some sections are empty. Re-run the text extraction.', 400);
  // Reject rather than truncate: silently dropping text is what caused the old
  // `chunkText()` data-loss bug, and the server must never repeat it.
  if (cleaned.some(section => section.text.length > maxSectionChars)) {
    fail('A section is longer than the ' + maxSectionChars + '-character limit. Re-import the file so it can be split safely.', 413);
  }
  const total = cleaned.reduce((sum, section) => sum + section.text.length, 0);
  if (total > maxImportChars) fail('This import exceeds the ' + Math.round(maxImportChars / 1_000_000) + ' MB extracted-text limit. Split the source.', 413);

  const bookId = uid('bok');
  await exec(c, 'INSERT INTO books (id, owner_id, material_id, title, subject, exam, grade, language, section_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    bookId, user.id, body.materialId ? String(body.materialId) : null, title, text(body.subject, 80),
    text(body.exam, 80), text(body.grade, 40), text(body.language, 40) || 'English', cleaned.length, nowIso());
  for (let index = 0; index < cleaned.length; index += 15) {
    const slice = cleaned.slice(index, index + 15);
    const statements = slice.map((section, offset) => c.env.DB.prepare(
      'INSERT INTO book_sections (id, book_id, idx, title, text, page_no, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).bind(uid('sec'), bookId, index + offset, section.title, section.text, section.pageNo, nowIso()));
    await c.env.DB.batch(statements);
  }
  await audit(c, user.id, 'book.import', 'book', bookId, title);
  return c.json({ book: { id: bookId, title, subject: text(body.subject, 80), exam: text(body.exam, 80), grade: text(body.grade, 40), language: text(body.language, 40) || 'English', section_count: cleaned.length, material_id: body.materialId ? String(body.materialId) : null, questions: 0, approved: 0, created_at: nowIso() } }, 201);
});

learning.get('/books/:id', async c => {
  const user = currentUser(c);
  const book = await readableBook(c, c.req.param('id'), user);
  const sections = await all<{ idx: number; title: string; page_no: number | null; length: number; preview: string }>(c,
    'SELECT idx, title, page_no, LENGTH(text) AS length, SUBSTR(text, 1, 240) AS preview FROM book_sections WHERE book_id = ? ORDER BY idx', book.id);
  return c.json({ book, sections });
});

learning.get('/books/:id/sections/:idx', async c => {
  const user = currentUser(c);
  const book = await readableBook(c, c.req.param('id'), user);
  const section = await one<{ idx: number; title: string; text: string; page_no: number | null }>(c,
    'SELECT idx, title, text, page_no FROM book_sections WHERE book_id = ? AND idx = ?', book.id, Number(c.req.param('idx')));
  if (!section) fail('Section not found.', 404);
  return c.json({ section });
});

learning.delete('/books/:id', async c => {
  const user = currentUser(c);
  const book = await ownedBook(c, c.req.param('id'), user.id);
  const used = await one<{ n: number }>(c,
    `SELECT COUNT(*) AS n FROM test_questions tq JOIN tests t ON t.id = tq.test_id
     WHERE tq.question_id IN (SELECT id FROM questions WHERE book_id = ?) AND t.published_at IS NOT NULL`, book.id);
  if (Number(used?.n ?? 0) > 0) fail('Questions from this book are used in a published assessment. Close those assessments first.', 409);
  await exec(c, 'UPDATE questions SET book_id = NULL WHERE book_id = ? AND owner_id = ?', book.id, user.id);
  await exec(c, 'DELETE FROM books WHERE id = ?', book.id);
  await audit(c, user.id, 'book.delete', 'book', book.id, book.title);
  return c.json({ ok: true });
});

/* ---------------------------- question bank ---------------------------- */

learning.get('/questions', async c => {
  const user = currentUser(c);
  const bookId = c.req.query('bookId');
  const status = c.req.query('status');
  const rows = await all<QuestionRow>(c,
    `SELECT * FROM questions WHERE owner_id = ? ${bookId ? 'AND book_id = ?' : ''} ${status ? 'AND status = ?' : ''} ORDER BY created_at DESC LIMIT 500`,
    ...(bookId && status ? [user.id, bookId, status] : bookId ? [user.id, bookId] : status ? [user.id, status] : [user.id]));
  return c.json({
    questions: rows.map(row => ({
      id: row.id, bookId: row.book_id, type: row.type, chapter: row.chapter, prompt: row.prompt,
      options: optionsOf(row), answer: Number(row.answer), explanation: row.explanation,
      difficulty: row.difficulty, sourceRef: row.source_ref, status: row.status, createdAt: row.created_at,
    })),
  });
});

function validateQuestion(body: Record<string, unknown>) {
  const type = body.type === 'true_false' ? 'true_false' : 'mcq';
  const prompt = text(body.prompt, 1200);
  if (prompt.length < 5) fail('Write the question text.', 400);
  const options = type === 'true_false' ? ['True', 'False'] : (Array.isArray(body.options) ? body.options.map(v => text(v, 300)) : []);
  if (type === 'mcq' && (options.length !== 4 || options.some(option => !option))) fail('Multiple-choice questions need four non-empty options.', 400);
  const answer = Number(body.answer);
  if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) fail('Choose which option is correct.', 400);
  const difficulty = ['Easy', 'Medium', 'Hard'].includes(String(body.difficulty)) ? String(body.difficulty) : 'Medium';
  return { type, prompt, options, answer, difficulty, explanation: text(body.explanation, 2000) };
}

learning.post('/questions', async c => {
  const user = currentUser(c);
  if (!['teacher', 'admin'].includes(user.role)) fail('Only teachers can author questions.', 403);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const valid = validateQuestion(body);
  if (body.bookId) {
    const book = await one(c, 'SELECT id FROM books WHERE id = ? AND owner_id = ?', String(body.bookId), user.id);
    if (!book) fail('Choose a book from your library.', 404);
  }
  const id = uid('qst');
  await exec(c, `INSERT INTO questions (id, owner_id, book_id, material_id, type, chapter, prompt, options, answer, explanation, difficulty, source_ref, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?)`,
    id, user.id, body.bookId ? String(body.bookId) : null, body.materialId ? String(body.materialId) : null,
    valid.type, text(body.chapter, 120), valid.prompt, JSON.stringify(valid.options), String(valid.answer),
    valid.explanation, valid.difficulty, text(body.sourceRef, 160), nowIso());
  await audit(c, user.id, 'question.create', 'question', id);
  return c.json({ question: { id, ...valid, bookId: body.bookId ?? null, chapter: text(body.chapter, 120), sourceRef: text(body.sourceRef, 160), status: 'approved' } }, 201);
});

learning.patch('/questions/:id', async c => {
  const user = currentUser(c);
  const row = await one<QuestionRow>(c, 'SELECT * FROM questions WHERE id = ?', c.req.param('id'));
  if (!row || row.owner_id !== user.id) fail('Question not found.', 404);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.status && ['draft', 'approved', 'rejected'].includes(String(body.status))) {
    await exec(c, 'UPDATE questions SET status = ? WHERE id = ?', String(body.status), row.id);
    return c.json({ ok: true, status: body.status });
  }
  const valid = validateQuestion({
    type: body.type ?? row.type,
    prompt: body.prompt ?? row.prompt,
    options: body.options ?? optionsOf(row),
    answer: body.answer ?? Number(row.answer),
    explanation: body.explanation ?? row.explanation,
    difficulty: body.difficulty ?? row.difficulty,
  });
  await exec(c, `UPDATE questions SET type = ?, prompt = ?, options = ?, answer = ?, explanation = ?, difficulty = ?, chapter = ?, source_ref = ?, status = ? WHERE id = ?`,
    valid.type, valid.prompt, JSON.stringify(valid.options), String(valid.answer), valid.explanation, valid.difficulty,
    body.chapter === undefined ? row.chapter : text(body.chapter, 120),
    body.sourceRef === undefined ? row.source_ref : text(body.sourceRef, 160),
    body.status === undefined ? row.status : row.status, row.id);
  return c.json({ ok: true });
});

learning.delete('/questions/:id', async c => {
  const user = currentUser(c);
  const row = await one<QuestionRow>(c, 'SELECT * FROM questions WHERE id = ?', c.req.param('id'));
  if (!row || row.owner_id !== user.id) fail('Question not found.', 404);
  const graded = await one<{ n: number }>(c,
    `SELECT COUNT(*) AS n FROM test_questions tq JOIN tests t ON t.id = tq.test_id
     WHERE tq.question_id = ? AND (t.published_at IS NOT NULL OR EXISTS (SELECT 1 FROM attempts a WHERE a.test_id = t.id AND a.status = 'submitted'))`, row.id);
  if (Number(graded?.n ?? 0) > 0) fail('This question belongs to a published assessment with attempt history and cannot be deleted.', 409);
  await exec(c, 'DELETE FROM questions WHERE id = ?', row.id);
  await audit(c, user.id, 'question.delete', 'question', row.id);
  return c.json({ ok: true });
});

learning.post('/questions/generate', async c => {
  const user = currentUser(c);
  if (!['teacher', 'admin'].includes(user.role)) fail('Only teachers can generate questions.', 403);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  // Readable published books may be used as grounding (a teacher can generate from the
  // platform catalogue); the generated questions are owned by the acting teacher.
  const book = await readableBook(c, String(body.bookId ?? ''), user);

  // Every generation cap is administrator-controlled through platform_settings.
  const settings = await loadPlatformSettings(c);
  const minCount = intSetting(settings, 'generation_min_count');
  const maxCount = Math.max(minCount, intSetting(settings, 'generation_max_count'));
  const defaultCount = intSetting(settings, 'generation_default_count');
  const sourceSections = intSetting(settings, 'generation_source_sections');
  const sourceChars = intSetting(settings, 'generation_source_chars');
  const maxTokens = intSetting(settings, 'generation_max_tokens');
  const dedupeCount = intSetting(settings, 'generation_dedupe_prompts');
  const count = Math.max(minCount, Math.min(maxCount, Number(body.count) || defaultCount));
  const difficulty = ['Easy', 'Medium', 'Hard'].includes(String(body.difficulty)) ? String(body.difficulty) : 'Medium';
  const sections = await all<{ idx: number; title: string; text: string }>(c, 'SELECT idx, title, text FROM book_sections WHERE book_id = ? ORDER BY idx', book.id);
  if (!sections.length) fail('This book has no readable sections.', 422);
  // Deterministic default: start at the requested section, otherwise the first one. The
  // previous day-based pseudo-random default made the same click produce different
  // questions on different days with no explanation.
  const chapterIndex = Number.isInteger(Number(body.chapterIndex)) && Number(body.chapterIndex) >= 0 && Number(body.chapterIndex) < sections.length
    ? Number(body.chapterIndex) : 0;
  const chosen: Array<{ idx: number; title: string; text: string }> = [];
  for (let offset = 0; offset < sourceSections && chosen.length < sections.length; offset += 1) {
    const section = sections[(chapterIndex + offset) % sections.length];
    if (section && !chosen.some(item => item.idx === section.idx)) chosen.push(section);
  }
  const source = chosen.map(section => 'SOURCE: ' + section.title + '\n' + section.text.slice(0, sourceChars)).join('\n\n');
  const previous = await all<{ prompt: string }>(c, 'SELECT prompt FROM questions WHERE book_id = ? ORDER BY created_at DESC LIMIT ?', book.id, dedupeCount);
  try {
    const reply = await generateText(c, user.id, {
      system: 'You create rigorous exam questions grounded strictly in the supplied source. Never invent facts. Exactly four plausible options, one correct answer, a short explanation, a source reference and a skill tag. Return valid JSON only.',
      prompt:
        'Create exactly ' + count + ' original ' + difficulty + ' multiple-choice questions from the source below. ' +
        'Avoid near-duplicates and do not repeat these existing questions: ' + JSON.stringify(previous.map(row => row.prompt.slice(0, 160))) + '. ' +
        'Return {"questions":[{"chapter":"section title","question":"...","options":["A","B","C","D"],"answer":0,"explanation":"...","difficulty":"' + difficulty + '","sourceRef":"section title","skill":"Conceptual"}]}. ' +
        'answer is the zero-based index of the correct option.\n\n' + source,
      maxTokens,
      json: true,
    });
    const parsed = parseAiJson<{ questions?: Array<{ chapter?: string; question?: string; options?: string[]; answer?: number; explanation?: string; difficulty?: string; sourceRef?: string; skill?: string }> }>(reply);
    const seen = new Set<string>();
    const valid = (parsed.questions ?? []).filter(q => {
      if (!q.question?.trim() || !Array.isArray(q.options) || q.options.length !== 4) return false;
      if (!Number.isInteger(q.answer) || (q.answer as number) < 0 || (q.answer as number) > 3) return false;
      if (!q.explanation?.trim()) return false;
      if (q.options.some(option => !String(option).trim())) return false;
      const key = normalize(q.question);
      if (!key || seen.has(key) || previous.some(row => normalize(row.prompt) === key)) return false;
      seen.add(key);
      return true;
    }).slice(0, count);
    if (valid.length < Math.min(minCount, count)) fail('The AI returned too few valid questions. Try again with another section.', 502);
    const created: Array<Record<string, unknown>> = [];
    for (const q of valid) {
      const id = uid('qst');
      const record = {
        id, ownerId: user.id, bookId: book.id, chapter: text(q.chapter, 120) || chosen[0].title,
        prompt: text(q.question, 1200), options: q.options!.map(option => text(option, 300)),
        answer: Number(q.answer), explanation: text(q.explanation, 2000),
        difficulty: ['Easy', 'Medium', 'Hard'].includes(String(q.difficulty)) ? String(q.difficulty) : difficulty,
        sourceRef: text(q.sourceRef, 160) || chosen[0].title, status: 'draft', type: 'mcq',
      };
      await exec(c, `INSERT INTO questions (id, owner_id, book_id, type, chapter, prompt, options, answer, explanation, difficulty, source_ref, status, created_at)
        VALUES (?, ?, ?, 'mcq', ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`,
        id, user.id, book.id, record.chapter, record.prompt, JSON.stringify(record.options), String(record.answer),
        record.explanation, record.difficulty, record.sourceRef, nowIso());
      created.push({ ...record, createdAt: nowIso() });
    }
    await audit(c, user.id, 'question.generate', 'book', book.id, String(created.length));
    return c.json({ questions: created, reviewRequired: true });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    fail(aiErrorMessage(err, 'Question generation failed. Please retry.'), /quota|rate limit|429/i.test(String(err)) ? 429 : 502);
  }
});

export default learning;
