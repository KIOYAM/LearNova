import { Hono } from 'hono';
import {
  aiErrorMessage, configuredProviders, DEFAULT_MODELS, encryptSecret, generateText, last4Map, loadSettings, modelsMap,
  ocrImages, parseAiJson, PROVIDERS, rankByKeywords, testConnection, vaultReady, type Provider,
} from '../ai';
import {
  all, audit, currentUser, exec, fail, HttpError, notify, nowIso, one, optionsOf, text, uid, type AppEnv, type QuestionRow,
} from '../lib';
import { intSetting, loadPlatformSettings } from '../settings';

const tools = new Hono<AppEnv>();

/* ------------------------------- tutor ------------------------------- */

async function accessibleBooks(c: Parameters<typeof all>[0], userId: string, role: string) {
  if (role === 'admin') return all<{ id: string; title: string }>(c, 'SELECT id, title FROM books ORDER BY created_at DESC LIMIT 100');
  return all<{ id: string; title: string }>(c,
    `SELECT DISTINCT b.id, b.title FROM books b
     WHERE b.owner_id = ?
        OR b.owner_id IN (SELECT c.owner_id FROM memberships m JOIN classrooms c ON c.id = m.classroom_id WHERE m.user_id = ?)
     ORDER BY b.created_at DESC LIMIT 100`, userId, userId);
}

tools.post('/tutor', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as { prompt?: string; history?: Array<{ role: string; content: string }> };
  const prompt = text(body.prompt, 1800);
  if (prompt.length < 3) fail('Ask the tutor a question first.', 400);
  const books = await accessibleBooks(c, user.id, user.role);
  if (!books.length) fail('No study books are available yet. Import a book or wait for your teacher to share material.', 409);
  const ids = books.map(book => book.id);
  const sections = await all<{ title: string; text: string; book: string }>(c,
    `SELECT s.title, s.text, b.title AS book FROM book_sections s JOIN books b ON b.id = s.book_id
     WHERE s.book_id IN (${ids.map(() => '?').join(',')}) ORDER BY s.idx LIMIT 3000`, ...ids);
  const ranked = rankByKeywords(prompt, sections.map(row => ({ title: row.book + ' · ' + row.title, text: row.text }))).filter(row => row.score > 0).slice(0, 6);
  const contexts = (ranked.length ? ranked : sections.slice(0, 4).map(row => ({ title: row.book + ' · ' + row.title, text: row.text })))
    .map(row => 'SOURCE: ' + row.title + '\n' + row.text.slice(0, 2400));
  const history = (body.history ?? [])
    .filter(item => ['user', 'assistant'].includes(item.role) && typeof item.content === 'string')
    .slice(-8)
    .map(item => ({ role: item.role as 'user' | 'assistant', content: item.content.slice(0, 1200) }));
  try {
    const reply = await generateText(c, user.id, {
      system: 'You are Learnova Tutor. Answer only from the supplied source passages. Explain clearly, cite the book and section, say when evidence is insufficient, and end with one short understanding check. Never reveal assessment answer keys.',
      messages: [...history, { role: 'user', content: 'Question: ' + prompt + '\n\nPassages:\n' + contexts.join('\n\n') }],
      maxTokens: 2200,
    });
    await exec(c, 'INSERT INTO tutor_history (id, user_id, prompt, reply, source_count, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      uid('th'), user.id, prompt, reply, ranked.length, nowIso());
    return c.json({ reply, sources: (ranked.length ? ranked : []).map(row => row.title), searchedSections: sections.length });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    fail(aiErrorMessage(err, 'The tutor could not answer. Please retry.'), /quota|rate limit|429/i.test(String(err)) ? 429 : 502);
  }
});

/* ------------------------------- coach ------------------------------- */

type Mission = { title: string; bookId: string | null; chapter: string; task: string; minutes: number; difficulty: string; reason: string; goal: string };

tools.get('/missions', async c => {
  const user = currentUser(c);
  const rows = await all(c, 'SELECT * FROM missions WHERE user_id = ? ORDER BY created_at DESC LIMIT 40', user.id);
  return c.json({ missions: rows });
});

tools.post('/coach', async c => {
  const user = currentUser(c);
  const [progress, books, profile] = await Promise.all([
    all<{ chapter: string; total: number; correct: number }>(c,
      `SELECT COALESCE(NULLIF(q.chapter, ''), 'General') AS chapter, COUNT(aa.id) AS total,
        SUM(CASE WHEN aa.is_correct = 1 THEN 1 ELSE 0 END) AS correct
       FROM attempt_answers aa JOIN attempts a ON a.id = aa.attempt_id JOIN questions q ON q.id = aa.question_id
       WHERE a.student_id = ? AND a.status = 'submitted' GROUP BY chapter ORDER BY total DESC LIMIT 8`, user.id),
    accessibleBooks(c, user.id, user.role),
    one<{ grade: string; exam: string }>(c, 'SELECT grade, exam FROM profiles WHERE user_id = ?', user.id),
  ]);
  const weak = progress.filter(row => Number(row.total) > 0 && Number(row.correct) / Number(row.total) < 0.75)
    .map(row => ({ chapter: row.chapter, accuracy: Math.round((Number(row.correct) / Number(row.total)) * 100) }));
  const bookList = books.map(book => ({ id: book.id, title: book.title }));

  if (bookList.length) {
    const settings = await loadSettings(c, user.id);
    if (settings && configuredProviders(settings).includes(settings.provider)) {
      try {
        const reply = await generateText(c, user.id, {
          system: 'You are Learnova Study Coach. Build realistic daily missions from real performance data. Return valid JSON only. Never invent a book id.',
          prompt: 'Profile: ' + JSON.stringify(profile ?? {}) + '\nBooks: ' + JSON.stringify(bookList).slice(0, 3000) +
            '\nWeak topics: ' + JSON.stringify(weak) +
            '\nReturn {"headline":"...","encouragement":"...","missions":[{"title":"...","bookId":"exact id or null","chapter":"...","task":"...","minutes":10,"difficulty":"Easy|Medium|Hard","reason":"...","goal":"..."}]}. Create 3 to 4 missions.',
          maxTokens: 1400, json: true,
        });
        const plan = parseAiJson<{ headline?: string; encouragement?: string; missions?: Mission[] }>(reply);
        const valid = (plan.missions ?? []).filter(mission => mission.title && mission.task).slice(0, 4);
        if (valid.length) {
          const saved: Mission[] = [];
          for (const mission of valid) {
            const id = uid('msn');
            const bookId = bookList.some(book => book.id === mission.bookId) ? mission.bookId : null;
            await exec(c, `INSERT INTO missions (id, user_id, title, book_id, chapter, task, minutes, difficulty, reason, goal, status, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
              id, user.id, text(mission.title, 140), bookId, text(mission.chapter, 120), text(mission.task, 300),
              Math.min(120, Math.max(3, Number(mission.minutes) || 10)), text(mission.difficulty, 20) || 'Medium',
              text(mission.reason, 300), text(mission.goal, 200), nowIso());
            saved.push({ ...mission, bookId });
          }
          return c.json({ headline: plan.headline ?? 'Your next small win', encouragement: plan.encouragement ?? 'Steady practice builds confidence.', missions: saved, generatedBy: 'ai' });
        }
      } catch {
        /* A provider failure falls back to the rule-based plan below, which uses only real data. */
      }
    }
  }
  const targets = weak.length ? weak.slice(0, 3) : bookList.slice(0, 2).map(book => ({ chapter: book.title, accuracy: 0 }));
  if (!targets.length) fail('Add a book or complete an assessment before creating missions.', 409);
  const missions: Mission[] = targets.map((target, index) => ({
    title: 'Focus block ' + (index + 1) + ': ' + target.chapter,
    bookId: bookList[0]?.id ?? null,
    chapter: target.chapter,
    task: 'Re-read the section, write five key facts from memory, then attempt related practice questions.',
    minutes: 15 + index * 5,
    difficulty: target.accuracy && target.accuracy < 50 ? 'Easy' : 'Medium',
    reason: target.accuracy ? 'Accuracy in this topic is ' + target.accuracy + '%.' : 'This is your next available study source.',
    goal: 'Answer related questions with at least 80% accuracy.',
  }));
  for (const mission of missions) {
    await exec(c, `INSERT INTO missions (id, user_id, title, book_id, chapter, task, minutes, difficulty, reason, goal, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      uid('msn'), user.id, mission.title, mission.bookId, mission.chapter, mission.task, mission.minutes,
      mission.difficulty, mission.reason, mission.goal, nowIso());
  }
  return c.json({ headline: 'Missions built from your real performance', encouragement: 'Small, specific blocks beat long unfocused sessions.', missions, generatedBy: 'rules' });
});

tools.post('/missions/:id/complete', async c => {
  const user = currentUser(c);
  const mission = await one<{ id: string; user_id: string; status: string; title: string }>(c, 'SELECT id, user_id, status, title FROM missions WHERE id = ?', c.req.param('id'));
  if (!mission || mission.user_id !== user.id) fail('Mission not found.', 404);
  if (mission.status !== 'completed') {
    await exec(c, "UPDATE missions SET status = 'completed', completed_at = ? WHERE id = ?", nowIso(), mission.id);
    await audit(c, user.id, 'mission.complete', 'mission', mission.id, mission.title);
  }
  return c.json({ ok: true, mission: { ...mission, status: 'completed' } });
});

/* ------------------------------- reviews ------------------------------ */

tools.get('/reviews', async c => {
  const user = currentUser(c);
  const due = await all<{ id: string; question_id: string; due_at: string; repetitions: number; interval_days: number }>(c,
    'SELECT id, question_id, due_at, repetitions, interval_days FROM reviews WHERE user_id = ? AND due_at <= ? ORDER BY due_at LIMIT 25', user.id, nowIso());
  if (!due.length) return c.json({ dueCount: 0, reviews: [] });
  const questions = await all<QuestionRow>(c,
    `SELECT * FROM questions WHERE id IN (${due.map(() => '?').join(',')}) AND (
      owner_id = ? OR id IN (
        SELECT tq.question_id FROM test_questions tq JOIN tests t ON t.id = tq.test_id
        JOIN memberships m ON m.classroom_id = t.classroom_id WHERE m.user_id = ?
      )
    )`, ...due.map(row => row.question_id), user.id, user.id);
  const byId = new Map(questions.map(row => [row.id, row]));
  return c.json({
    dueCount: due.length,
    reviews: due.filter(row => byId.has(row.question_id)).map(row => {
      const question = byId.get(row.question_id)!;
      return {
        id: row.id, questionId: row.question_id, prompt: question.prompt, options: optionsOf(question),
        answer: Number(question.answer), explanation: question.explanation, chapter: question.chapter,
        difficulty: question.difficulty, dueAt: row.due_at, repetitions: Number(row.repetitions),
      };
    }),
  });
});

tools.post('/reviews/answer', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as { reviewId?: string; quality?: number };
  const quality = Number(body.quality);
  if (!Number.isInteger(quality) || quality < 0 || quality > 5) fail('Choose a recall rating from 0 to 5.', 400);
  const review = await one<{ id: string; user_id: string; repetitions: number; interval_days: number; ease_factor: number }>(c,
    'SELECT * FROM reviews WHERE id = ?', String(body.reviewId ?? ''));
  if (!review || review.user_id !== user.id) fail('Review card not found.', 404);
  const repetitions = quality < 3 ? 0 : Number(review.repetitions) + 1;
  const ease = Math.max(1.3, Number(review.ease_factor) + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  const interval = quality < 3 ? 1 : repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.max(1, Math.round((Number(review.interval_days) || 6) * ease));
  await exec(c, 'UPDATE reviews SET repetitions = ?, interval_days = ?, ease_factor = ?, due_at = ?, last_quality = ?, last_reviewed_at = ? WHERE id = ?',
    repetitions, interval, ease, new Date(Date.now() + interval * 86400000).toISOString(), quality, nowIso(), review.id);
  return c.json({ ok: true, nextDueAt: new Date(Date.now() + interval * 86400000).toISOString(), intervalDays: interval });
});

/* ---------------------------- achievements ---------------------------- */

tools.post('/achievements/share', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const title = text(body.title, 100);
  const detail = text(body.detail, 280);
  if (!title || !detail) fail('Achievement title and summary are required.', 400);
  const id = uid('ach');
  const score = Number.isFinite(Number(body.score)) ? Math.max(0, Math.min(100, Number(body.score))) : null;
  await exec(c, 'INSERT INTO achievements (id, owner_id, kind, title, detail, score, is_public, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
    id, user.id, ['test', 'mission', 'topic'].includes(String(body.kind)) ? String(body.kind) : 'topic', title, detail, score, nowIso());
  return c.json({ id, path: '/achievement/' + id });
});

tools.get('/public/achievements/:id', async c => {
  const row = await one<{ kind: string; title: string; detail: string; score: number | null; created_at: string; is_public: number }>(c,
    'SELECT kind, title, detail, score, created_at, is_public FROM achievements WHERE id = ?', c.req.param('id'));
  if (!row || !row.is_public) fail('This achievement link is unavailable or has been revoked.', 404);
  return c.json({ achievement: { kind: row.kind, title: row.title, detail: row.detail, score: row.score, createdAt: row.created_at } });
});

tools.delete('/achievements/share/:id', async c => {
  const user = currentUser(c);
  const row = await one<{ owner_id: string }>(c, 'SELECT owner_id FROM achievements WHERE id = ?', c.req.param('id'));
  if (!row || row.owner_id !== user.id) fail('Achievement link not found.', 404);
  await exec(c, 'UPDATE achievements SET is_public = 0 WHERE id = ?', c.req.param('id'));
  return c.json({ ok: true });
});

/* ------------------------------ reminders ----------------------------- */

tools.get('/reminders', async c => {
  const user = currentUser(c);
  const row = await one<{ frequency: string; time: string; timezone: string; push_enabled: number }>(c,
    'SELECT frequency, time, timezone, push_enabled FROM reminders WHERE user_id = ?', user.id);
  return c.json(row ? { ...row, push_enabled: Number(row.push_enabled) } : { frequency: 'Daily', time: '19:00', timezone: 'Asia/Kolkata', push_enabled: 0 });
});

tools.put('/reminders', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const frequency = ['Off', 'Daily', 'Weekdays', 'Weekly'].includes(String(body.frequency)) ? String(body.frequency) : 'Daily';
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.time)) ? String(body.time) : '19:00';
  const timezone = text(body.timezone, 60) || 'Asia/Kolkata';
  try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }); } catch { fail('Choose a valid time zone.', 400); }
  await exec(c, `INSERT INTO reminders (user_id, frequency, time, timezone, push_enabled) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET frequency = excluded.frequency, time = excluded.time, timezone = excluded.timezone, push_enabled = excluded.push_enabled`,
    user.id, frequency, time, timezone, body.pushEnabled ? 1 : 0);
  return c.json({ ok: true, frequency, time, timezone, push_enabled: body.pushEnabled ? 1 : 0 });
});

/* ----------------------------- AI settings ---------------------------- */

tools.get('/ai/settings', async c => {
  const user = currentUser(c);
  const settings = await loadSettings(c, user.id);
  const keys = configuredProviders(settings);
  const provider = (settings?.provider ?? 'gemini') as Provider;
  return c.json({
    provider,
    model: modelsMap(settings)[provider] ?? settings?.model ?? '',
    hasKey: keys.includes(provider),
    configuredProviders: keys,
    keyLast4: last4Map(settings),
    models: modelsMap(settings),
    vaultReady: vaultReady(c),
    defaultModels: DEFAULT_MODELS,
    labels: { gemini: 'Google Gemini', openai: 'OpenAI', grok: 'xAI Grok', claude: 'Anthropic Claude' },
  });
});

tools.put('/ai/settings', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const provider = String(body.provider ?? '') as Provider;
  if (!PROVIDERS.includes(provider)) fail('Choose a valid AI provider.', 400);
  const existing = await loadSettings(c, user.id);
  let keys: Record<string, string> = {};
  let last4: Record<string, string> = {};
  let models: Record<string, string> = {};
  try { keys = JSON.parse(existing?.encrypted_keys ?? '{}'); } catch { keys = {}; }
  try { last4 = JSON.parse(existing?.key_last4 ?? '{}'); } catch { last4 = {}; }
  try { models = JSON.parse(existing?.models ?? '{}'); } catch { models = {}; }
  const apiKey = text(body.apiKey, 400);
  if (apiKey) {
    if (apiKey.length < 8 || /\s/.test(apiKey)) fail('That does not look like a valid API key. Paste only the key, with no spaces.', 400);
    if (!vaultReady(c)) fail('The server has no AI_KEY_SECRET configured, so provider keys cannot be stored securely. Ask the app owner to set that secret.', 503);
    keys[provider] = await encryptSecret(apiKey, c.env.AI_KEY_SECRET!);
    last4[provider] = apiKey.slice(-4);
  } else if (!keys[provider]) {
    fail('Enter your ' + provider + ' API key to use this provider.', 400);
  }
  models[provider] = (text(body.model, 100) || DEFAULT_MODELS[provider]);
  await exec(c, `INSERT INTO ai_settings (user_id, provider, model, encrypted_keys, key_last4, models, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET provider = excluded.provider, model = excluded.model, encrypted_keys = excluded.encrypted_keys,
      key_last4 = excluded.key_last4, models = excluded.models, updated_at = excluded.updated_at`,
    user.id, provider, models[provider], JSON.stringify(keys), JSON.stringify(last4), JSON.stringify(models), nowIso());
  await audit(c, user.id, 'ai.settings', 'user', user.id, provider);
  return c.json({ ok: true, provider, hasKey: true, configuredProviders: Object.keys(keys), model: models[provider] });
});

tools.delete('/ai/settings', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as { provider?: string };
  const existing = await loadSettings(c, user.id);
  if (!existing) return c.json({ ok: true });
  let keys: Record<string, string> = {};
  let last4: Record<string, string> = {};
  try { keys = JSON.parse(existing.encrypted_keys); } catch { keys = {}; }
  try { last4 = JSON.parse(existing.key_last4); } catch { last4 = {}; }
  if (body.provider && PROVIDERS.includes(body.provider as Provider)) {
    delete keys[body.provider];
    delete last4[body.provider];
  } else {
    keys = {};
    last4 = {};
  }
  await exec(c, 'UPDATE ai_settings SET encrypted_keys = ?, key_last4 = ?, updated_at = ? WHERE user_id = ?', JSON.stringify(keys), JSON.stringify(last4), nowIso(), user.id);
  await audit(c, user.id, 'ai.key.remove', 'user', user.id, body.provider ?? 'all');
  return c.json({ ok: true, configuredProviders: Object.keys(keys) });
});

tools.post('/ai/test', async c => {
  const user = currentUser(c);
  try {
    const result = await testConnection(c, user.id);
    return c.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    fail(aiErrorMessage(err, 'The AI connection test failed.'), /rate limit|quota|429/i.test(String(err)) ? 429 : 502);
  }
});

/* -------------------------------- OCR -------------------------------- */

tools.post('/ocr', async c => {
  const user = currentUser(c);
  const body = (await c.req.json().catch(() => ({}))) as { images?: Array<{ data: string; mimeType: string }> };
  // Batch size and payload limits are administrator settings so OCR can be tuned for the
  // provider in use rather than being fixed in the worker.
  const settings = await loadPlatformSettings(c);
  const maxImages = intSetting(settings, 'ocr_batch_images');
  const maxBytes = intSetting(settings, 'ocr_batch_bytes');
  const images = Array.isArray(body.images) ? body.images.slice(0, maxImages) : [];
  if (!images.length) fail('Send one to ' + maxImages + ' page images to read.', 400);
  const bytes = images.reduce((sum, image) => sum + Math.floor(String(image.data ?? '').length * 0.75), 0);
  if (bytes > maxBytes) fail('The OCR batch is too large (' + maxImages + ' images / ' + Math.round(maxBytes / 1024 / 1024) + ' MB maximum). Reduce the page image size.', 413);
  try {
    const pages = await ocrImages(c, user.id, images.map(image => ({ data: image.data, mimeType: image.mimeType || 'image/jpeg' })));
    return c.json({ pages });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    fail(aiErrorMessage(err, 'OCR could not read these pages.'), 502);
  }
});

export default tools;
