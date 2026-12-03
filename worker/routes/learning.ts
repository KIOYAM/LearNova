import { Hono } from 'hono';
import { aiErrorMessage, generateText, parseAiJson } from '../ai';
import {
  all, audit, currentUser, exec, fail, HttpError, notify, nowIso, one, optionsOf, text, uid,
  type AppContext, type AppEnv, type QuestionRow,
} from '../lib';
import { clientLimits, intSetting, loadPlatformSettings, numberSetting, studentCapacity } from '../settings';
import { createPayment, entitlementFor, entitlementsFor, grantBook } from '../plans';

const learning = new Hono<AppEnv>();

type SectionInput = { title?: string; text?: string; pageNo?: number };

type BookRow = {
  id: string; owner_id: string; material_id: string | null; title: string; subject: string; exam: string;
  grade: string; language: string; section_count: number; created_at: string;
  publish_status: 'draft' | 'published';
  visibility: 'private' | 'teachers' | 'students' | 'all';
  published_at: string | null; published_by: string | null;
  description: string; pricing_type: 'free' | 'paid'; price_amount: number; currency: string; ai_description_at: string | null;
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
    if (book.visibility === 'all') return book;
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

/**
 * Token set used by the anti-duplication check. Words shorter than three characters are
 * dropped so "the", "of" and "to" cannot make two unrelated questions look similar.
 */
function tokenSet(value: string): Set<string> {
  return new Set(normalize(value).split(' ').filter(token => token.length > 2));
}

/** Jaccard similarity of two questions, in [0, 1]. */
export function questionSimilarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

/**
 * Whether the caller may read the book's content. Ownership and the administrator always
 * win; a paid listing additionally needs a `book_entitlements` row. Free listings do not.
 */
export async function bookUnlocked(c: AppContext, book: Pick<BookRow, 'id' | 'owner_id' | 'pricing_type'>, user: { id: string; role: string }): Promise<boolean> {
  if (book.owner_id === user.id || user.role === 'admin') return true;
  if ((book.pricing_type ?? 'free') !== 'paid') return true;
  return Boolean(await entitlementFor(c, user.id, book.id));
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
      b.publish_status, b.visibility, b.published_at, b.owner_id, b.description,
      b.pricing_type, b.price_amount, b.currency, u.name AS owner, u.role AS owner_role,
      (SELECT COUNT(*) FROM questions q WHERE q.book_id = b.id) AS questions
     FROM books b JOIN users u ON u.id = b.owner_id`;
  const rows = user.role === 'student'
    ? await all(c,
      base + ` WHERE b.publish_status = 'published' AND (
          b.visibility = 'all' OR (b.visibility = 'students' AND b.owner_id IN (
            SELECT c.owner_id FROM memberships m JOIN classrooms c ON c.id = m.classroom_id
            WHERE m.user_id = ? AND m.role = 'student')))
        ORDER BY b.published_at DESC LIMIT 60`, user.id)
    : await all(c,
      base + ` WHERE b.publish_status = 'published' AND b.visibility IN ('teachers', 'all') AND b.owner_id <> ?
        ORDER BY b.published_at DESC LIMIT 60`, user.id);
  // Unlock state is computed once for the catalogue so each card can show Free / price /
  // Owned without a request per book.
  const entitled = await all<{ book_id: string }>(c, 'SELECT book_id FROM book_entitlements WHERE user_id = ?', user.id);
  const owned = new Set(entitled.map(row => row.book_id));
  return c.json({
    books: (rows as Array<Record<string, unknown>>).map(row => ({
      ...row,
      price_amount: Number(row.price_amount ?? 0),
      unlocked: row.owner_id === user.id || user.role === 'admin' || row.pricing_type !== 'paid' || owned.has(String(row.id)),
    })),
  });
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
    // Seat allowance follows the active plan (or the free allowance) rather than the
    // legacy per-teacher total, so the badge in the classroom UI matches enforcement.
    students: user.role === 'teacher'
      ? await (async () => {
        const entitlements = await entitlementsFor(c, user);
        return {
          limit: entitlements.seats.limit, override: null, used: entitlements.seats.used, pending: 0,
          remaining: entitlements.seats.remaining, source: entitlements.seats.source,
          perClassroom: entitlements.seats.perClassroom, maxClassrooms: entitlements.seats.maxClassrooms,
          plan: entitlements.planName,
        };
      })()
      : null,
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

/**
 * Owner edits to marketplace metadata: blurb, price and audience. Pricing is validated
 * here so a paid listing always has a positive price and a currency.
 */
learning.patch('/books/:id', async c => {
  const user = currentUser(c);
  const book = await ownedBook(c, c.req.param('id'), user.id);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const pricingType = body.pricingType === 'paid' || body.pricingType === 'free' ? body.pricingType : book.pricing_type;
  const price = body.priceAmount === undefined ? Number(book.price_amount ?? 0) : Number(body.priceAmount);
  if (!Number.isFinite(price) || price < 0 || price > 1_000_000) fail('Enter a price between 0 and 1,000,000.', 400);
  if (pricingType === 'paid' && price <= 0) fail('Set a price greater than zero for a paid book.', 400);
  const currency = (text(body.currency, 4) || book.currency || 'INR').toUpperCase();
  const visibility = ['private', 'teachers', 'students', 'all'].includes(String(body.visibility))
    ? String(body.visibility) as BookRow['visibility'] : book.visibility;
  await exec(c, 'UPDATE books SET description = ?, pricing_type = ?, price_amount = ?, currency = ?, visibility = ? WHERE id = ?',
    body.description === undefined ? book.description : text(body.description, 2000),
    pricingType, pricingType === 'free' ? 0 : price, currency, visibility, book.id);
  await audit(c, user.id, 'book.update', 'book', book.id, pricingType + ' ' + (pricingType === 'paid' ? price + ' ' + currency : ''));
  return c.json({ ok: true });
});

/**
 * AI-written marketplace blurb. Grounded in the book's own sections, rate-limited by
 * `ai_description_daily_cap` and stored on the book so every visitor reads the same copy.
 */
learning.post('/books/:id/description', async c => {
  const user = currentUser(c);
  const book = await one<BookRow>(c, 'SELECT * FROM books WHERE id = ?', c.req.param('id'));
  if (!book) fail('Book not found.', 404);
  if (book.owner_id !== user.id && user.role !== 'admin') fail('Only the owner or an administrator can write this description.', 403);
  const settings = await loadPlatformSettings(c);
  const dailyCap = intSetting(settings, 'ai_description_daily_cap');
  if (!dailyCap) fail('AI descriptions are disabled by the platform administrator.', 403);
  const today = new Date().toISOString().slice(0, 10);
  const used = await one<{ n: number }>(c,
    "SELECT COUNT(*) AS n FROM audit_log WHERE actor_id = ? AND action = 'book.describe' AND created_at >= ?", user.id, today);
  if (Number(used?.n ?? 0) >= dailyCap) fail('You have reached today\'s AI description limit (' + dailyCap + ').', 429);
  const sections = await all<{ title: string; text: string }>(c,
    'SELECT title, text FROM book_sections WHERE book_id = ? ORDER BY idx LIMIT 3', book.id);
  if (!sections.length) fail('Import the book text before generating a description.', 422);
  const maxChars = intSetting(settings, 'ai_description_max_chars');
  const source = sections.map(section => section.title + '\n' + section.text.slice(0, 1400)).join('\n\n');
  try {
    const reply = await generateText(c, user.id, {
      system: 'You write concise, honest marketplace copy for study books. Never invent claims, results or awards. Return plain text only.',
      prompt:
        'Write a ' + Math.round(maxChars * 0.6) + ' to ' + maxChars + ' character description of this book for teachers browsing a marketplace. ' +
        'Say who it helps, what it covers and how it is best used. No bullet lists, no markdown headings, no emoji.\n\n' +
        'TITLE: ' + book.title + '\nSUBJECT: ' + book.subject + '\nEXAM: ' + book.exam + '\nGRADE: ' + book.grade + '\n\n' + source,
      maxTokens: Math.max(400, Math.ceil(maxChars / 3)),
    });
    const description = reply.replace(/\s+/g, ' ').trim().replace(/^["']+|["']+$/g, '').slice(0, maxChars);
    if (description.length < 60) fail('The AI returned too little text. Try again.', 502);
    await exec(c, 'UPDATE books SET description = ?, ai_description_at = ? WHERE id = ?', description, nowIso(), book.id);
    await audit(c, user.id, 'book.describe', 'book', book.id, String(description.length));
    return c.json({ description, ai_description_at: nowIso() });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    fail(aiErrorMessage(err, 'Description generation failed. Please retry.'), /quota|rate limit|429/i.test(String(err)) ? 429 : 502);
  }
});

/**
 * Unlocks a book for the signed-in learner/teacher. Free books grant instantly; paid books
 * create a checkout (Razorpay order when configured, otherwise a manual payment the admin
 * confirms). The section paywall reads `book_entitlements`, never the client state.
 */
learning.post('/books/:id/unlock', async c => {
  const user = currentUser(c);
  const book = await one<BookRow>(c, 'SELECT * FROM books WHERE id = ?', c.req.param('id'));
  if (!book) fail('Book not found.', 404);
  if (book.publish_status !== 'published' && book.owner_id !== user.id && user.role !== 'admin') {
    fail('This book is not published yet.', 409);
  }
  if (await bookUnlocked(c, book, user)) return c.json({ unlocked: true });
  const amount = Number(book.price_amount ?? 0);
  if ((book.pricing_type ?? 'free') !== 'paid' || amount <= 0) {
    await grantBook(c, user.id, book.id, 'free');
    return c.json({ unlocked: true });
  }
  const { payment, checkout } = await createPayment(c, user, {
    kind: 'book', amount, currency: book.currency || 'INR', bookId: book.id, note: book.title,
  });
  await audit(c, user.id, 'book.checkout', 'book', book.id, amount + ' ' + book.currency);
  return c.json({
    unlocked: false,
    payment,
    checkout,
    manual: checkout.provider === 'manual'
      ? { reference: payment.id, instructions: 'This workspace has no card gateway configured. Pay ' + book.currency + ' ' + amount + ' by UPI/bank transfer, then send reference ' + payment.id + ' to the platform administrator to unlock the book.' }
      : null,
  }, 201);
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
  const unlocked = await bookUnlocked(c, book, user);
  // A paid listing still describes itself (title, blurb, price) but its section previews
  // stay hidden until the learner unlocks it. This is the marketplace paywall.
  const sections = unlocked
    ? await all<{ idx: number; title: string; page_no: number | null; length: number; preview: string }>(c,
      'SELECT idx, title, page_no, LENGTH(text) AS length, SUBSTR(text, 1, 240) AS preview FROM book_sections WHERE book_id = ? ORDER BY idx', book.id)
    : [];
  // Difficulty breakdown for the detail modal ("12 easy · 20 medium · 4 hard").
  const difficulty = await all<{ difficulty: string; n: number }>(c,
    'SELECT difficulty, COUNT(*) AS n FROM questions WHERE book_id = ? GROUP BY difficulty', book.id);
  return c.json({
    book: { ...book, price_amount: Number(book.price_amount ?? 0), unlocked },
    sections,
    stats: { difficulty, questions: difficulty.reduce((sum, row) => sum + Number(row.n), 0) },
    locked: !unlocked,
  });
});

learning.get('/books/:id/sections/:idx', async c => {
  const user = currentUser(c);
  const book = await readableBook(c, c.req.param('id'), user);
  // The hard paywall: full section text is never served without an unlock.
  if (!(await bookUnlocked(c, book, user))) fail('This is a paid book. Unlock it to read the full text.', 402);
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

/**
 * Converts difficulty weights into an exact question split. Returns the prompt fragment
 * and the ordered level list, which is used as a fallback when the model omits a level.
 */
function difficultyMix(input: unknown, count: number, fallback: string): { instruction: string; levels: string[] } {
  const allowed = ['Easy', 'Medium', 'Hard'];
  if (!input || typeof input !== 'object') {
    const level = allowed.includes(fallback) ? fallback : 'Medium';
    return { instruction: 'Set every question to ' + level + ' difficulty.', levels: [] };
  }
  const weights = allowed.map(level => ({ level, weight: Math.max(0, Number((input as Record<string, unknown>)[level]) || 0) }));
  const total = weights.reduce((sum, item) => sum + item.weight, 0);
  if (!total) return { instruction: 'Set every question to ' + fallback + ' difficulty.', levels: [] };
  const exact = weights.map(item => ({ level: item.level, value: (item.weight / total) * count }));
  const levels: string[] = [];
  for (const item of exact) for (let index = 0; index < Math.floor(item.value); index += 1) levels.push(item.level);
  const byRemainder = [...exact].sort((a, b) => (b.value % 1) - (a.value % 1));
  let cursor = 0;
  while (levels.length < count && byRemainder.length) {
    levels.push(byRemainder[cursor % byRemainder.length].level);
    cursor += 1;
  }
  const split = allowed.map(level => level + ' ' + levels.filter(item => item === level).length).join(', ');
  return { instruction: 'Use exactly this difficulty split: ' + split + '.', levels };
}

learning.post('/questions/generate', async c => {
  const user = currentUser(c);
  if (!['teacher', 'admin'].includes(user.role)) fail('Only teachers can generate questions.', 403);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  // Readable published books may be used as grounding (a teacher can generate from the
  // platform catalogue); the generated questions are owned by the acting teacher.
  const book = await readableBook(c, String(body.bookId ?? ''), user);
  // Reading a listing's metadata is not the same as owning its text: generation is
  // grounded in the section text, so a paid book must be unlocked first.
  if (!(await bookUnlocked(c, book, user))) {
    fail('This is a paid book. Unlock it before generating questions from it.', 402);
  }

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
  // Optional difficulty mix, e.g. {Easy: 30, Medium: 50, Hard: 20}. Weights are converted
  // to an exact per-level split so the batch still adds up to the requested count.
  const mix = difficultyMix(body.difficultyMix, count, difficulty);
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
        'Create exactly ' + count + ' original multiple-choice questions from the source below. ' + mix.instruction + ' ' +
        'Do not repeat or paraphrase these existing questions: ' + JSON.stringify(previous.map(row => row.prompt.slice(0, 160))) + '. ' +
        'If a concept already appears above, test it from a different angle (application, counter-example or reverse direction) instead of rewording it. ' +
        'Return {"questions":[{"chapter":"section title","question":"...","options":["A","B","C","D"],"answer":0,"explanation":"...","difficulty":"' + difficulty + '","sourceRef":"section title","skill":"Conceptual"}]}. ' +
        'answer is the zero-based index of the correct option.\n\n' + source,
      maxTokens,
      json: true,
    });
    const parsed = parseAiJson<{ questions?: Array<{ chapter?: string; question?: string; options?: string[]; answer?: number; explanation?: string; difficulty?: string; sourceRef?: string; skill?: string }> }>(reply);
    // Anti-duplication: normalised token similarity against every recent question from
    // this book (not only exact text), with a configurable threshold.
    const threshold = numberSetting(settings, 'question_similarity_threshold');
    const seen = new Set<string>();
    const previousSets = previous.map(row => tokenSet(row.prompt));
    const valid = (parsed.questions ?? []).filter(q => {
      if (!q.question?.trim() || !Array.isArray(q.options) || q.options.length !== 4) return false;
      if (!Number.isInteger(q.answer) || (q.answer as number) < 0 || (q.answer as number) > 3) return false;
      if (!q.explanation?.trim()) return false;
      if (q.options.some(option => !String(option).trim())) return false;
      const key = normalize(q.question);
      if (!key || seen.has(key)) return false;
      const tokens = tokenSet(q.question);
      if (previousSets.some(set => questionSimilarity(tokens, set) >= threshold)) return false;
      seen.add(key);
      previousSets.push(tokens);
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
