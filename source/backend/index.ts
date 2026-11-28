import { router, json, error, requireAuth, db, ai, storage, secrets, notifications } from '@appdeploy/sdk';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

type Profile = { name?: string; grade?: string; exam?: string; language?: string; subjects?: string[] };
type BookRecord = { id: string; ownerId: string; title: string; subject: string; exam: string; grade: string; language: string; chapters: string[]; chapterIds?: string[]; createdAt: string };
type ImportJob = { bookId?: string; ownerId: string; title: string; subject: string; exam: string; grade: string; language: string; totalCharacters: number; nextIndex: number; chunkIds: string[]; status: string; createdAt: string; updatedAt: string };
type OcrJob = { ownerId: string; fingerprint: string; fileName: string; pageCount: number; nextPage: number; status: string; createdAt: string; updatedAt: string };
type Provider = 'managed' | 'gemini' | 'openai' | 'grok' | 'claude';
type PersonalProvider = Exclude<Provider, 'managed'>;
type AiSettings = { ownerId: string; provider: Provider; model: string; keyProvider?: Provider; encryptedKey?: string; keyLast4?: string; encryptedKeys?: Partial<Record<PersonalProvider, string>>; keyLast4ByProvider?: Partial<Record<PersonalProvider, string>>; models?: Partial<Record<PersonalProvider, string>>; updatedAt: string };
type ChatMessage = { role: 'user' | 'assistant'; content: string };
type GenOpts = { system?: string; prompt?: string; messages?: ChatMessage[]; maxTokens: number; thinkingMode?: 'FAST' | 'DEEP'; json?: boolean };

const PROVIDERS: Provider[] = ['managed', 'gemini', 'openai', 'grok', 'claude'];
const DEFAULT_MODELS: Record<Exclude<Provider, 'managed'>, string> = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  grok: 'grok-3-mini',
  claude: 'claude-sonnet-5-5',
};
const VAULT_SECRET = 'LEARNOVA_VAULT_SECRET';

function safeKey(value: string) { return value.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 100); }
function tableFor(userId: string, suffix: string) { return 'u_' + safeKey(userId) + '_' + suffix; }
function parseJson(text: string) { return JSON.parse(text.replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\s*\x60\x60\x60$/, '').trim()); }
function errMessage(err: unknown, fallback: string) { return err instanceof Error && err.message ? err.message : fallback; }
function aiErrorMessage(err: unknown, fallback: string) {
  const raw = errMessage(err, fallback);
  if (/ai_usage_limit_exceeded|AI usage limit exceeded|daily.*quota/i.test(raw)) {
    const reset = raw.match(/"daily":"([^"]+)"/);
    const resetText = reset?.[1] ? ' It is expected to reset at ' + new Date(reset[1]).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' (India time).' : '';
    return 'Learnova managed AI has reached its daily usage limit.' + resetText + ' Add your own Gemini, OpenAI, Grok or Claude key in Settings → AI engine, or try again after the limit resets.';
  }
  if (/rate limit|quota exceeded|too many requests/i.test(raw)) return 'The selected AI provider is rate-limiting requests or its quota is exhausted. Check that provider’s usage and billing limits, or switch providers in Settings → AI engine.';
  if (/401|403|invalid.*api.?key|rejected.*key/i.test(raw)) return 'The AI provider rejected the saved API key. Check the key and its permissions in Settings → AI engine, then test the connection again.';
  if (/model.*(not found|does not exist)|404/i.test(raw)) return 'The selected model was not found by the AI provider. Check the model name in Settings → AI engine.';
  if (/timeout|timed out|network|could not reach/i.test(raw)) return 'The AI provider could not be reached in time. Check your connection and retry; if it continues, test another provider in Settings → AI engine.';
  return raw;
}

/* ---------- Encrypted per-user API-key vault ---------- */
async function vaultSecret(): Promise<string | null> {
  try {
    const value = await secrets.readSecret(VAULT_SECRET);
    return value && value.length >= 16 ? value : null;
  } catch { return null; }
}
function encryptKey(plain: string, secret: string) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', scryptSync(secret, salt, 32), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return Buffer.concat([salt, iv, cipher.getAuthTag(), body]).toString('base64');
}
function decryptKey(payload: string, secret: string) {
  const raw = Buffer.from(payload, 'base64');
  const salt = raw.subarray(0, 16);
  const iv = raw.subarray(16, 28);
  const tag = raw.subarray(28, 44);
  const body = raw.subarray(44);
  const decipher = createDecipheriv('aes-256-gcm', scryptSync(secret, salt, 32), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
}
async function loadSettings(uid: string) {
  const result = await db.list<AiSettings>(tableFor(uid, 'ai_settings'), { limit: 1 });
  return result.items[0] as (AiSettings & { id: string }) | undefined;
}

/* ---------- AI router: managed AI or the user's own provider key ---------- */
async function providerFetch(url: string, init: { headers: Record<string, string>; body: unknown }, apiKey: string) {
  let response: Response;
  try {
    response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...init.headers }, body: JSON.stringify(init.body), signal: AbortSignal.timeout(55000) });
  } catch (err) {
    throw new Error('Could not reach the AI provider: ' + errMessage(err, 'network error').split(apiKey).join('***'));
  }
  const text = await response.text();
  if (!response.ok) {
    const detail = text.split(apiKey).join('***').slice(0, 300);
    if (response.status === 401 || response.status === 403) throw new Error('The AI provider rejected your API key (' + response.status + '). Check the key and its permissions. ' + detail);
    if (response.status === 404) throw new Error('The AI provider could not find this model name. Check the model in Settings. ' + detail);
    if (response.status === 429) throw new Error('The AI provider rate limit or quota was reached. ' + detail);
    throw new Error('AI provider error ' + response.status + ': ' + detail);
  }
  try { return JSON.parse(text); } catch { throw new Error('The AI provider returned an unreadable response.'); }
}

async function generateText(uid: string, opts: GenOpts): Promise<string> {
  const settings = await loadSettings(uid);
  const messages: ChatMessage[] = opts.messages?.length ? opts.messages : [{ role: 'user', content: opts.prompt ?? '' }];
  const provider = settings?.provider ?? 'managed';
  const legacyKey = settings?.keyProvider === provider ? settings.encryptedKey : undefined;
  const encryptedKey = provider === 'managed' ? undefined : settings?.encryptedKeys?.[provider] ?? legacyKey;
  if (provider === 'managed' || !encryptedKey) {
    const result = await ai.generate({ system: opts.system, messages: opts.messages?.length ? opts.messages : undefined, prompt: opts.messages?.length ? undefined : opts.prompt, maxTokens: opts.maxTokens, thinkingMode: opts.thinkingMode ?? 'FAST' });
    return result.text;
  }
  const secret = await vaultSecret();
  if (!secret) throw new Error('The secure API-key vault is not configured yet. Use AppDeploy managed AI for now; personal keys will be available after the app owner completes the secure vault setup.');
  let apiKey: string;
  try { apiKey = decryptKey(encryptedKey, secret); } catch { throw new Error('Your saved API key could not be decrypted. Please save it again in Settings.'); }
  const model = settings?.models?.[provider] || settings?.model || DEFAULT_MODELS[provider];
  if (provider === 'gemini') {
    const data = await providerFetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
      headers: { 'x-goog-api-key': apiKey },
      body: {
        systemInstruction: opts.system ? { parts: [{ text: opts.system }] } : undefined,
        contents: messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: opts.maxTokens, ...(opts.json ? { responseMimeType: 'application/json' } : {}) },
      },
    }, apiKey);
    const parts = (data.candidates?.[0]?.content?.parts ?? []) as Array<{ text?: string }>;
    const text = parts.map(p => p.text ?? '').join('');
    if (!text) throw new Error('Gemini returned no text (it may have been blocked by a safety filter).');
    return text;
  }
  if (provider === 'openai' || provider === 'grok') {
    const url = provider === 'openai' ? 'https://api.openai.com/v1/chat/completions' : 'https://api.x.ai/v1/chat/completions';
    const chat = [...(opts.system ? [{ role: 'system', content: opts.system }] : []), ...messages];
    const data = await providerFetch(url, {
      headers: { Authorization: 'Bearer ' + apiKey },
      body: {
        model, messages: chat,
        ...(provider === 'openai' ? { max_completion_tokens: opts.maxTokens } : { max_tokens: opts.maxTokens }),
        ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
      },
    }, apiKey);
    const text = data.choices?.[0]?.message?.content as string | undefined;
    if (!text) throw new Error('The provider returned an empty answer.');
    return text;
  }
  const data = await providerFetch('https://api.anthropic.com/v1/messages', {
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: { model, max_tokens: opts.maxTokens, system: opts.system, messages },
  }, apiKey);
  const blocks = (data.content ?? []) as Array<{ type: string; text?: string }>;
  const text = blocks.filter(b => b.type === 'text').map(b => b.text ?? '').join('');
  if (!text) throw new Error('Claude returned an empty answer.');
  return text;
}

/* ---------- Data helpers (consistent reads) ---------- */
async function getBook(uid: string, id: string) {
  const [book] = await db.get<BookRecord>(tableFor(uid, 'books'), [id], { consistent: true });
  if (!book || book.ownerId !== uid) return undefined;
  return { ...book, id } as BookRecord;
}
async function getMany<T>(table: string, ids: string[]) {
  const out: Array<T | null> = [];
  for (let i = 0; i < ids.length; i += 400) out.push(...await db.get<T>(table, ids.slice(i, i + 400), { consistent: true }));
  return out;
}
async function getChunks(uid: string, book: BookRecord, indices: number[]) {
  if (book.chapterIds?.length) {
    const ids = [...new Set(indices)].filter(index => index >= 0 && index < book.chapterIds!.length).map(index => book.chapterIds![index]);
    const rows = await getMany<{ text: string; title: string; index: number }>(tableFor(uid, 'book_chunks'), ids);
    return rows.filter((row): row is { text: string; title: string; index: number } => Boolean(row));
  }
  return indices.map(index => ({ text: book.chapters[index] ?? '', title: 'Section ' + (index + 1), index }));
}

export const reminderCronHandler = async () => {
  const page = await db.list<{ userId: string; frequency: string; time: string; timezone: string; pushEnabled: boolean; lastSentDate: string }>('learnova_reminders', { limit: 100 });
  const now = new Date();
  for (const reminder of page.items) {
    if (!reminder.pushEnabled || reminder.frequency === 'Off') continue;
    try {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: reminder.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(now);
      const value = (type: string) => parts.find(part => part.type === type)?.value ?? '';
      const localDate = value('year') + '-' + value('month') + '-' + value('day');
      const localTime = value('hour') + ':' + value('minute');
      const weekday = value('weekday');
      if (localTime !== reminder.time || reminder.lastSentDate === localDate) continue;
      if (reminder.frequency === 'Weekdays' && ['Sat', 'Sun'].includes(weekday)) continue;
      if (reminder.frequency === 'Weekly' && weekday !== 'Mon') continue;
      const sent = await notifications.send({ userIds: [reminder.userId], notification: { title: 'A little Learnova progress today?', body: 'Your next focused study session is ready when you are.', url: '/' }, data: { kind: 'study-reminder' }, ttlSeconds: 3600 });
      if (sent.sent > 0) await db.update('learnova_reminders', [{ id: reminder.id, record: { ...reminder, lastSentDate: localDate } }]);
    } catch { /* A device without a valid push subscription is skipped. */ }
  }
  return { statusCode: 200 };
};

export const handler = router({
  'GET /api/data': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const [profiles, books, attempts] = await Promise.all([
      db.list(tableFor(uid, 'profile'), { limit: 1 }),
      db.list(tableFor(uid, 'books'), { limit: 100 }),
      db.list(tableFor(uid, 'attempts'), { limit: 100 }),
    ]);
    return json({ profile: profiles.items[0] ?? null, books: books.items, attempts: attempts.items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) });
  }],
  'PUT /api/profile': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as Profile;
    if (!body.name?.trim()) return error('Your name is required.', 400);
    const table = tableFor(uid, 'profile');
    const profile = { ownerId: uid, name: body.name.trim(), grade: body.grade ?? '', exam: body.exam ?? '', language: body.language ?? 'English', subjects: body.subjects ?? [] };
    const existing = await db.list(table, { limit: 1 });
    if (existing.items[0]?.id) {
      const [ok] = await db.update(table, [{ id: existing.items[0].id, record: profile }]);
      if (!ok) return error('Could not save profile.', 500);
      return json({ ok: true });
    }
    const [id] = await db.add(table, [profile]);
    if (!id) return error('Could not save profile.', 500);
    return json({ ok: true, id });
  }],

  /* ----- AI settings & encrypted key vault ----- */
  'GET /api/ai/settings': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const [settings, secret] = await Promise.all([loadSettings(uid), vaultSecret()]);
    const provider = settings?.provider ?? 'managed';
    const legacyKeys = settings?.encryptedKey && settings.keyProvider && settings.keyProvider !== 'managed' ? { [settings.keyProvider]: settings.encryptedKey } : {};
    const encryptedKeys = { ...legacyKeys, ...(settings?.encryptedKeys ?? {}) };
    const keyLast4ByProvider = { ...(settings?.keyLast4 ? { [settings.keyProvider as PersonalProvider]: settings.keyLast4 } : {}), ...(settings?.keyLast4ByProvider ?? {}) };
    const last4 = keyLast4ByProvider[provider as PersonalProvider] ?? null;
    return json({
      provider,
      model: settings?.models?.[provider as PersonalProvider] ?? settings?.model ?? '',
      hasKey: provider !== 'managed' && Boolean(encryptedKeys[provider as PersonalProvider]),
      keyProvider: provider !== 'managed' && encryptedKeys[provider as PersonalProvider] ? provider : null,
      keyLast4: last4,
      keyLast4ByProvider,
      configuredProviders: Object.keys(encryptedKeys),
      models: settings?.models ?? {},
      vaultReady: Boolean(secret),
      defaultModels: DEFAULT_MODELS,
    });
  }],
  'PUT /api/ai/settings': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as { provider?: string; model?: string; apiKey?: string };
    if (!body.provider || !PROVIDERS.includes(body.provider as Provider)) return error('Choose a valid AI provider.', 400);
    const provider = body.provider as Provider;
    const existing = await loadSettings(uid);
    const legacyKeys = existing?.encryptedKey && existing.keyProvider && existing.keyProvider !== 'managed' ? { [existing.keyProvider]: existing.encryptedKey } : {};
    const encryptedKeys: Partial<Record<PersonalProvider, string>> = { ...legacyKeys, ...(existing?.encryptedKeys ?? {}) };
    const keyLast4ByProvider: Partial<Record<PersonalProvider, string>> = { ...(existing?.keyLast4 ? { [existing.keyProvider as PersonalProvider]: existing.keyLast4 } : {}), ...(existing?.keyLast4ByProvider ?? {}) };
    const models: Partial<Record<PersonalProvider, string>> = { ...(existing?.models ?? {}) };
    const newKey = (body.apiKey ?? '').trim();
    if (provider !== 'managed') {
      if (newKey) {
        if (newKey.length < 8 || newKey.length > 400 || /\s/.test(newKey)) return error('That does not look like a valid API key. Paste only the key, with no spaces.', 400);
        const secret = await vaultSecret();
        if (!secret) return error('The secure API-key vault is not ready yet. The app owner must complete the one-time secure vault setup before personal keys can be saved. Managed AI remains available.', 503);
        encryptedKeys[provider] = encryptKey(newKey, secret);
        keyLast4ByProvider[provider] = newKey.slice(-4);
      } else if (!encryptedKeys[provider]) {
        return error('Enter your ' + provider + ' API key to use this provider, or choose AppDeploy managed AI.', 400);
      }
      models[provider] = (body.model ?? '').trim().slice(0, 100) || DEFAULT_MODELS[provider];
    }
    const record: AiSettings = { ownerId: uid, provider, model: provider === 'managed' ? '' : models[provider as PersonalProvider] ?? '', encryptedKeys, keyLast4ByProvider, models, updatedAt: new Date().toISOString() };
    const table = tableFor(uid, 'ai_settings');
    if (existing?.id) {
      const [ok] = await db.update(table, [{ id: existing.id, record: record as unknown as Record<string, unknown> }]);
      if (!ok) return error('Settings could not be saved. Please retry.', 500);
    } else {
      const [id] = await db.add(table, [record as unknown as Record<string, unknown>]);
      if (!id) return error('Settings could not be saved. Please retry.', 500);
    }
    return json({ ok: true, provider, hasKey: provider !== 'managed' && Boolean(encryptedKeys[provider as PersonalProvider]), keyProvider: provider !== 'managed' && encryptedKeys[provider as PersonalProvider] ? provider : null, keyLast4: provider !== 'managed' ? keyLast4ByProvider[provider as PersonalProvider] ?? null : null, configuredProviders: Object.keys(encryptedKeys) });
  }],
  'DELETE /api/ai/settings': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as { provider?: string };
    const existing = await loadSettings(uid);
    if (existing?.id) {
      const legacyKeys = existing.encryptedKey && existing.keyProvider && existing.keyProvider !== 'managed' ? { [existing.keyProvider]: existing.encryptedKey } : {};
      const encryptedKeys: Partial<Record<PersonalProvider, string>> = { ...legacyKeys, ...(existing.encryptedKeys ?? {}) };
      const last4: Partial<Record<PersonalProvider, string>> = { ...(existing.keyLast4 ? { [existing.keyProvider as PersonalProvider]: existing.keyLast4 } : {}), ...(existing.keyLast4ByProvider ?? {}) };
      const target = body.provider as PersonalProvider | undefined;
      if (target && target !== 'managed' && PROVIDERS.includes(target)) { delete encryptedKeys[target]; delete last4[target]; }
      else { for (const key of Object.keys(encryptedKeys) as PersonalProvider[]) { delete encryptedKeys[key]; delete last4[key]; } }
      const nextProvider = target && target !== 'managed' && existing.provider === target ? 'managed' : existing.provider;
      const [ok] = await db.update(tableFor(uid, 'ai_settings'), [{ id: existing.id, record: { ownerId: uid, provider: nextProvider, model: '', encryptedKeys, keyLast4ByProvider: last4, models: existing.models ?? {}, updatedAt: new Date().toISOString() } }]);
      if (!ok) return error('Could not remove the key. Please retry.', 500);
    }
    return json({ ok: true });
  }],
  'POST /api/ai/test': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    try {
      const reply = await generateText(uid, { prompt: 'Reply with exactly the word: OK', maxTokens: 30, thinkingMode: 'FAST' });
      const settings = await loadSettings(uid);
      return json({ ok: true, provider: settings?.provider ?? 'managed', reply: reply.slice(0, 80) });
    } catch (err) {
      return error(aiErrorMessage(err, 'The AI connection test failed.'), /rate limit|quota|usage limit/i.test(errMessage(err, '')) ? 429 : 502);
    }
  }],

  /* ----- OCR ----- */
  'POST /api/ocr/start': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as { fingerprint?: string; fileName?: string; pageCount?: number };
    if (!body.fingerprint || !body.fileName || !Number.isInteger(body.pageCount) || (body.pageCount ?? 0) < 1 || (body.pageCount ?? 0) > 20000) return error('Valid PDF identity and page count are required.', 400);
    const table = tableFor(uid, 'ocr_jobs');
    const existing = await db.list<OcrJob>(table, { limit: 100 });
    const match = existing.items.find(item => item.fingerprint === body.fingerprint && item.status === 'processing');
    if (match) return json({ jobId: match.id, nextPage: match.nextPage, pageCount: match.pageCount, resumed: true });
    const record: OcrJob = { ownerId: uid, fingerprint: body.fingerprint, fileName: body.fileName, pageCount: body.pageCount!, nextPage: 1, status: 'processing', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const [jobId] = await db.add(table, [record]);
    if (!jobId) return error('Could not start the OCR job.', 500);
    return json({ jobId, nextPage: 1, pageCount: body.pageCount, resumed: false });
  }],
  'POST /api/ocr/batch': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as { jobId?: string; firstPage?: number; images?: Array<{ data: string; mimeType: string }> };
    if (!body.jobId || !Number.isInteger(body.firstPage) || !Array.isArray(body.images) || body.images.length < 1 || body.images.length > 5) return error('OCR batch requires a job, first page and one to five images.', 400);
    const table = tableFor(uid, 'ocr_jobs');
    const [job] = await db.get<OcrJob>(table, [body.jobId], { consistent: true });
    if (!job || job.ownerId !== uid || job.status !== 'processing') return error('Active OCR job not found.', 404);
    if (body.firstPage !== job.nextPage || body.firstPage! + body.images.length - 1 > job.pageCount) return error('OCR page checkpoint mismatch. Refresh the job status before continuing.', 409);
    const bytes = body.images.reduce((sum, item) => sum + Math.floor(item.data.length * 0.75), 0);
    if (bytes > 6 * 1024 * 1024) return error('OCR batch is too large. Reduce page image size.', 413);
    const result = await ai.ocr({ images: body.images.map(item => ({ data: item.data, mimeType: item.mimeType })), prompt: 'Transcribe each supplied page faithfully in original order. Preserve headings and lists. Separate each image transcription with exact delimiter [[PAGE_BREAK]]. Do not summarize or invent missing text.', maxTokens: 8192, thinkingMode: 'FAST' });
    const pages = result.text.split('[[PAGE_BREAK]]').map(value => value.trim());
    if (pages.length !== body.images.length) return error('OCR did not return one result per page. Retry this page batch.', 502);
    const batchIndex = Math.floor((body.firstPage! - 1) / 5);
    const path = 'ocr/' + safeKey(uid) + '/' + body.jobId + '/' + batchIndex + '.txt';
    const content = pages.map((value, index) => '[Page ' + (body.firstPage! + index) + ']\n' + value).join('\n\n');
    const [stored] = await storage.write([{ path, content, contentType: 'text/plain; charset=utf-8' }]);
    if (!stored) return error('OCR text could not be checkpointed. Retry this batch.', 500);
    const nextPage = body.firstPage! + body.images.length;
    const [updated] = await db.update(table, [{ id: body.jobId, record: { ...job, nextPage, updatedAt: new Date().toISOString() } }]);
    if (!updated) return error('OCR output is stored but its checkpoint could not be updated. Refresh status before retrying.', 500);
    return json({ nextPage, pageCount: job.pageCount, savedPages: pages.length });
  }],
  'GET /api/ocr/status': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const jobId = ctx.query.jobId;
    if (!jobId) return error('OCR job ID is required.', 400);
    const [job] = await db.get<OcrJob>(tableFor(uid, 'ocr_jobs'), [jobId], { consistent: true });
    if (!job || job.ownerId !== uid) return error('OCR job not found.', 404);
    return json({ pageCount: job.pageCount, nextPage: job.nextPage, status: job.status });
  }],
  'GET /api/ocr/result': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const jobId = ctx.query.jobId;
    const batchIndex = Number(ctx.query.batchIndex);
    if (!jobId || !Number.isInteger(batchIndex) || batchIndex < 0) return error('OCR job and batch index are required.', 400);
    const [job] = await db.get<OcrJob>(tableFor(uid, 'ocr_jobs'), [jobId], { consistent: true });
    if (!job || job.ownerId !== uid || batchIndex * 5 + 1 >= job.nextPage) return error('Completed OCR batch not found.', 404);
    const path = 'ocr/' + safeKey(uid) + '/' + jobId + '/' + batchIndex + '.txt';
    const [file] = await storage.read([path]);
    if (!file?.content) return error('Saved OCR batch is unavailable.', 404);
    return json({ text: file.content });
  }],
  'POST /api/ocr': [requireAuth(), async ctx => {
    const body = (ctx.body ?? {}) as { images?: Array<{ data: string; mimeType: string }> };
    if (!Array.isArray(body.images) || body.images.length < 1 || body.images.length > 5) return error('OCR accepts one to five page images per batch.', 400);
    const bytes = body.images.reduce((sum, image) => sum + Math.floor(image.data.length * 0.75), 0);
    if (bytes > 6 * 1024 * 1024) return error('OCR batch is too large. Reduce page image size.', 413);
    const result = await ai.ocr({
      images: body.images.map(item => ({ data: item.data, mimeType: item.mimeType })),
      prompt: 'Transcribe each supplied page faithfully in the original order. Preserve headings and lists. Separate the transcription of each image with the exact delimiter [[PAGE_BREAK]]. Do not summarize or invent missing text.',
      maxTokens: 8192, thinkingMode: 'FAST',
    });
    const pages = result.text.split('[[PAGE_BREAK]]').map(value => value.trim()).filter(Boolean);
    return json({ text: result.text, pages: body.images.map((_, index) => pages[index] ?? result.text) });
  }],

  /* ----- Book import (checkpointed) ----- */
  'POST /api/books/import-start': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as { title?: string; subject?: string; exam?: string; grade?: string; language?: string; totalCharacters?: number };
    if (!body.title?.trim() || !body.subject?.trim() || !Number.isFinite(body.totalCharacters) || (body.totalCharacters ?? 0) < 1) return error('Book title, subject and document content are required.', 400);
    if ((body.totalCharacters ?? 0) > 12000000) return error('This import exceeds the 12 MB extracted-text limit. Split the source into separate volumes.', 413);
    const record: ImportJob = { ownerId: uid, title: body.title.trim(), subject: body.subject.trim(), exam: body.exam || 'Personal learning', grade: body.grade || 'Not applicable', language: body.language || 'English', totalCharacters: body.totalCharacters!, nextIndex: 0, chunkIds: [], status: 'processing', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const [jobId] = await db.add(tableFor(uid, 'import_jobs'), [record]);
    if (!jobId) return error('Could not start the import job.', 500);
    return json({ jobId, nextIndex: 0, status: 'processing' });
  }],
  'GET /api/books/import-status': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const jobId = ctx.query.jobId;
    if (!jobId) return error('Import job ID is required.', 400);
    const [job] = await db.get<ImportJob>(tableFor(uid, 'import_jobs'), [jobId], { consistent: true });
    if (!job || job.ownerId !== uid) return error('Import job not found.', 404);
    return json({ nextIndex: job.nextIndex, status: job.status, totalCharacters: job.totalCharacters });
  }],
  'POST /api/books/import-batch': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as { jobId?: string; startIndex?: number; sections?: string[] };
    if (!body.jobId || !Array.isArray(body.sections) || body.sections.length < 1 || body.sections.length > 8 || !Number.isInteger(body.startIndex)) return error('A batch must contain one to eight sections and a valid checkpoint.', 400);
    const jobTable = tableFor(uid, 'import_jobs');
    const [job] = await db.get<ImportJob>(jobTable, [body.jobId], { consistent: true });
    if (!job || job.ownerId !== uid || job.status !== 'processing') return error('Active import job not found.', 404);
    if (body.startIndex! < job.nextIndex) return json({ nextIndex: job.nextIndex, saved: 0 });
    if (body.startIndex !== job.nextIndex) return error('Import checkpoint mismatch. Reload the job status and resume from the saved section.', 409);
    if (body.sections.some(section => typeof section !== 'string' || !section.trim() || section.length > 8500)) return error('Each section must contain between 1 and 8500 characters.', 400);
    const start = job.nextIndex;
    const records = body.sections.map((section, offset) => ({ ownerId: uid, bookTitle: job.title, importJobId: body.jobId, index: start + offset, title: (section.split('\n').find(line => line.trim()) ?? 'Section ' + (start + offset + 1)).trim().slice(0, 80), text: section, createdAt: new Date().toISOString() }));
    const ids = await db.add(tableFor(uid, 'book_chunks'), records);
    let confirmedPrefix = 0;
    while (confirmedPrefix < ids.length && ids[confirmedPrefix]) confirmedPrefix += 1;
    const saved = ids.slice(0, confirmedPrefix) as string[];
    const updated: ImportJob = { ...job, chunkIds: [...job.chunkIds, ...saved], nextIndex: start + saved.length, updatedAt: new Date().toISOString() };
    if (saved.length) {
      const [ok] = await db.update(jobTable, [{ id: body.jobId, record: updated }]);
      if (!ok) return error('Sections were stored but the checkpoint update failed. Press Import again to resume.', 500);
    }
    if (saved.length !== records.length) return error('A section batch was only partially saved. Press Import again to resume from the last saved section.', 500);
    return json({ nextIndex: updated.nextIndex, saved: saved.length });
  }],
  'POST /api/books/import-finish': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as { jobId?: string };
    if (!body.jobId) return error('Import job ID is required.', 400);
    const jobTable = tableFor(uid, 'import_jobs');
    const [job] = await db.get<ImportJob>(jobTable, [body.jobId], { consistent: true });
    if (!job || job.ownerId !== uid) return error('Import job not found.', 404);
    if (job.status === 'complete' && job.bookId) {
      const existing = await getBook(uid, job.bookId);
      if (existing) return json({ book: existing });
    }
    if (!job.chunkIds.length || job.nextIndex < 1) return error('No sections have been saved yet.', 409);
    const chunks = await getMany<{ index: number; title: string }>(tableFor(uid, 'book_chunks'), job.chunkIds);
    if (chunks.some(chunk => !chunk)) return error('Some saved sections are unavailable. Press Import again to retry.', 500);
    const record = { ownerId: uid, title: job.title, subject: job.subject, exam: job.exam, grade: job.grade, language: job.language, chapters: chunks.map((chunk, index) => chunk?.title ?? 'Section ' + (index + 1)), chapterIds: job.chunkIds, createdAt: job.createdAt };
    const [bookId] = await db.add(tableFor(uid, 'books'), [record]);
    if (!bookId) return error('Book metadata could not be finalized. Your imported sections remain saved.', 500);
    await db.update(jobTable, [{ id: body.jobId, record: { ...job, status: 'complete', bookId, updatedAt: new Date().toISOString() } }]);
    return json({ book: { ...record, id: bookId } });
  }],

  /* ----- AI features ----- */
  'GET /api/books/:bookId/questions': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const book = await getBook(uid, ctx.params.bookId);
    if (!book) return error('Book not found in your library.', 404);
    const page = await db.list<{ ownerId: string; bookId: string; batchId?: string; question: string; options: string[]; answer: number; explanation: string; chapter: string; difficulty: string; sourceRef?: string; skill?: string; createdAt: string }>(tableFor(uid, 'questions'), { limit: 500 });
    const questions = page.items
      .filter(item => item.ownerId === uid && item.bookId === book.id)
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      .map(item => ({ ...item, id: item.id }));
    return json({ questions });
  }],
  'POST /api/generate': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as { bookId?: string; mode?: string; difficulty?: string; count?: number; language?: string; chapterIndex?: number };
    if (!body.bookId) return error('Choose a book first.', 400);
    const book = await getBook(uid, body.bookId);
    if (!book) return error('Book not found in your library.', 404);
    const chapterCount = book.chapterIds?.length ?? book.chapters.length;
    if (!chapterCount) return error('This book has no readable sections.', 422);
    const language = body.language || book.language;
    try {
      if (body.mode === 'summary') {
        const summaryCount = Math.min(24, chapterCount);
        const summaryIndices = Array.from({ length: summaryCount }, (_, index) => Math.round(index * (chapterCount - 1) / Math.max(1, summaryCount - 1)));
        const selected = await getChunks(uid, book, [...new Set(summaryIndices)]);
        const excerpts = selected.map(chunk => chunk.title + '\n' + chunk.text.slice(0, 2400)).join('\n\n');
        const text = await generateText(uid, {
          system: 'You are a precise competitive-exam study coach. Use only supplied source material. Do not invent facts. Respond in the requested language.',
          prompt: 'Create chapter-organized revision notes in ' + language + '. Include key concepts, definitions, facts, dates, formulas, comparisons, memory cues and likely exam traps. Cite the section title.\n\n' + excerpts,
          maxTokens: 6000, thinkingMode: 'DEEP',
        });
        return json({ keyPoints: [text] });
      }
      const count = Math.max(5, Math.min(30, Number(body.count) || 10));
      const chapterIndex = Number.isInteger(body.chapterIndex) && (body.chapterIndex as number) >= 0 ? body.chapterIndex as number : Math.floor(Date.now() / 86400000) % chapterCount;
      const chunks = await getChunks(uid, book, [chapterIndex]);
      if (!chunks.length) return error('That section could not be read. Try another chapter.', 404);
      const source = chunks.map(chunk => 'SOURCE: ' + chunk.title + '\n' + chunk.text.slice(0, 7800)).join('\n\n');
      const previousRows = await db.list<{ bookId: string; question: string }>(tableFor(uid, 'questions'), { limit: 200 });
      const previousQuestions = previousRows.items.filter(item => item.bookId === book.id).slice(-60).map(item => item.question.slice(0, 180));
      const text = await generateText(uid, {
        system: 'Create rigorous competitive exam MCQs. Use only supplied source. Exactly four plausible options, one correct answer, explanation, sourceRef and skill. Return valid JSON only.',
        prompt: 'Create exactly ' + count + ' original ' + (body.difficulty || 'Medium') + ' MCQs in ' + language + ' for ' + book.exam + '. Avoid near duplicates and do not repeat these previously generated questions: ' + JSON.stringify(previousQuestions) + '. Use fresh angles, applications and inference. Return JSON {"questions":[{"chapter":"section title","question":"...","options":["A","B","C","D"],"answer":0,"explanation":"...","difficulty":"...","sourceRef":"...","skill":"..."}]}. answer is zero-based. Source:\n' + source,
        maxTokens: 8192, thinkingMode: 'DEEP', json: true,
      });
      let parsed: { questions?: Array<{ chapter?: string; question?: string; options?: string[]; answer?: number; explanation?: string; difficulty?: string; sourceRef?: string; skill?: string }> };
      try { parsed = parseJson(text); } catch { return error('The AI returned an invalid question set. Please retry.', 502); }
      const seenQuestions = new Set<string>();
      const valid = (parsed.questions ?? []).filter(q => {
        if (!q.question?.trim() || !Array.isArray(q.options) || q.options.length !== 4 || !Number.isInteger(q.answer) || q.answer! < 0 || q.answer! >= 4 || !q.explanation?.trim()) return false;
        const key = q.question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
        if (seenQuestions.has(key)) return false;
        seenQuestions.add(key);
        return true;
      }).slice(0, count);
      if (valid.length < Math.min(5, count)) return error('Too few valid questions were generated. Try again.', 502);
      const batchId = randomBytes(10).toString('hex');
      const createdAt = new Date().toISOString();
      const records = valid.map(q => ({ ownerId: uid, bookId: book.id, batchId, chapter: q.chapter || chunks[0]?.title || 'Section ' + (chapterIndex + 1), question: q.question, options: q.options, answer: q.answer, explanation: q.explanation, difficulty: q.difficulty || body.difficulty || 'Medium', sourceRef: q.sourceRef || chunks[0]?.title, skill: q.skill || 'Conceptual', createdAt }));
      const ids = await db.add(tableFor(uid, 'questions'), records);
      if (ids.some(value => !value)) return error('Could not save all generated questions. Please retry.', 500);
      return json({ questions: records.map((q, index) => ({ ...q, id: ids[index] })) });
    } catch (err) {
      const message = aiErrorMessage(err, 'AI generation failed. Please retry.');
      const status = /usage limit|quota|rate limit/i.test(message) ? 429 : 502;
      return error(message, status);
    }
  }],
  'POST /api/attempts': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as { bookId?: string; title?: string; difficulty?: string; questionIds?: string[]; answers?: Record<string, number> };
    if (!body.bookId || !Array.isArray(body.questionIds) || !body.questionIds.length || body.questionIds.length > 100 || !body.answers || body.questionIds.some(id => !Number.isInteger(body.answers?.[id]))) return error('A complete answer for every question is required.', 400);
    const rows = await getMany<{ ownerId: string; bookId: string; chapter: string; answer: number }>(tableFor(uid, 'questions'), body.questionIds);
    if (rows.some(row => !row || row.ownerId !== uid || row.bookId !== body.bookId)) return error('Invalid question set.', 400);
    const valid = rows as Array<{ ownerId: string; bookId: string; chapter: string; answer: number }>;
    const correct = valid.reduce((sum, row, index) => sum + (body.answers?.[body.questionIds![index]] === row.answer ? 1 : 0), 0);
    const total = valid.length;
    const accuracy = Math.round(correct / total * 100);
    const chapterBreakdown: Record<string, { total: number; correct: number }> = {};
    valid.forEach((row, index) => {
      const chapter = row.chapter || 'General';
      chapterBreakdown[chapter] ??= { total: 0, correct: 0 };
      chapterBreakdown[chapter].total += 1;
      if (body.answers?.[body.questionIds![index]] === row.answer) chapterBreakdown[chapter].correct += 1;
    });
    const attempt = { ownerId: uid, bookId: body.bookId, title: body.title || 'Practice session', total, correct, accuracy, difficulty: body.difficulty || 'Medium', questionIds: [...body.questionIds], chapterBreakdown, createdAt: new Date().toISOString() };
    const [id] = await db.add(tableFor(uid, 'attempts'), [attempt]);
    if (!id) return error('Could not save your result.', 500);
    const reviewTable = tableFor(uid, 'reviews');
    const reviewIds = body.questionIds.map(questionId => 'r_' + safeKey(questionId));
    const existingReviews = await db.get(reviewTable, reviewIds, { consistent: true });
    const reviewRecords = valid.map((row, index) => ({
      id: reviewIds[index], ownerId: uid, questionId: body.questionIds![index], bookId: body.bookId!, chapter: row.chapter || 'General',
      repetitions: 0, intervalDays: 0, easeFactor: 2.5,
      dueAt: new Date(Date.now() + (body.answers![body.questionIds![index]] === row.answer ? 3 : 1) * 86400000).toISOString(),
      createdAt: new Date().toISOString(),
    }));
    const newReviews = reviewRecords.filter((_, index) => !existingReviews[index]);
    if (newReviews.length) await db.tx.add(reviewTable, newReviews);
    return json({ attempt: { ...attempt, id }, xpEarned: correct * 10 + (accuracy === 100 ? 25 : 0) });
  }],
  'POST /api/tutor': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as { prompt?: string; language?: string; history?: Array<{ role: string; content: string }> };
    if (!body.prompt?.trim()) return error('Ask the tutor a question first.', 400);
    const library = await db.list(tableFor(uid, 'books'), { limit: 100 });
    if (!library.items.length) return error('Import a book to start your cross-book tutor.', 409);
    const terms = [...new Set(body.prompt.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])];
    const candidates: Array<{ title: string; text: string; score: number; index: number }> = [];
    let nextToken: string | undefined;
    let pages = 0;
    do {
      const page = await db.list<{ ownerId: string; bookTitle: string; title: string; text: string; index: number }>(tableFor(uid, 'book_chunks'), { limit: 100, nextToken });
      for (const chunk of page.items) {
        if (chunk.ownerId !== uid || !chunk.text) continue;
        const haystack = (chunk.bookTitle + ' ' + chunk.title + ' ' + chunk.text).toLowerCase();
        let score = 0;
        for (const term of terms) {
          const hits = haystack.split(term).length - 1;
          if (hits) score += Math.min(hits, 5) * (chunk.bookTitle.toLowerCase().includes(term) ? 4 : 1);
        }
        candidates.push({ title: chunk.bookTitle + ' · ' + chunk.title, text: chunk.text, score, index: chunk.index ?? 0 });
      }
      nextToken = page.nextToken;
      pages += 1;
    } while (nextToken && pages < 100);
    if (!candidates.length) return error('No saved book sections were found.', 404);
    candidates.sort((a, b) => b.score - a.score || a.index - b.index);
    const selected = candidates.slice(0, 8);
    const contexts = selected.map(item => 'SOURCE: ' + item.title + '\n' + item.text.slice(0, 2600));
    const history: ChatMessage[] = (body.history ?? []).filter(item => ['user', 'assistant'].includes(item.role) && typeof item.content === 'string').slice(-8).map(item => ({ role: item.role as 'user' | 'assistant', content: item.content.slice(0, 1500) }));
    const prior = history.length && history[history.length - 1].role === 'user' ? history.slice(0, -1) : history;
    try {
      const reply = await generateText(uid, {
        system: 'You are Learnova Whole-book Tutor. Answer only from the retrieved passages across the learner library. Explain clearly, compare sources when useful, cite exact book and section names, say when evidence is insufficient, and end with one understanding-check question. Reply in ' + (body.language || 'English') + '.',
        messages: [...prior, { role: 'user', content: 'Question: ' + body.prompt.slice(0, 1800) + '\n\nRanked library passages:\n' + contexts.join('\n\n') }],
        maxTokens: 2600, thinkingMode: 'DEEP',
      });
      await db.add(tableFor(uid, 'tutor_history'), [{ ownerId: uid, prompt: body.prompt.slice(0, 1800), reply, sourceCount: selected.length, createdAt: new Date().toISOString() }]);
      return json({ reply, sources: selected.map(item => item.title), searchedSections: candidates.length, searchMode: 'whole-library ranked keyword retrieval (up to 10,000 sections)' });
    } catch (err) {
      return error(aiErrorMessage(err, 'The tutor could not answer. Please retry.'), /usage limit|quota|rate limit/i.test(errMessage(err, '')) ? 429 : 502);
    }
  }],
  'POST /api/coach': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const [attempts, books, profileRows] = await Promise.all([
      db.list(tableFor(uid, 'attempts'), { limit: 50 }),
      db.list(tableFor(uid, 'books'), { limit: 100 }),
      db.list(tableFor(uid, 'profile'), { limit: 1 }),
    ]);
    const history = attempts.items.slice(0, 20).map(item => ({ title: item.title, accuracy: item.accuracy, difficulty: item.difficulty, chapterBreakdown: item.chapterBreakdown, createdAt: item.createdAt }));
    const library = books.items.map(item => ({ id: item.id, title: item.title, subject: item.subject, chapters: Array.isArray(item.chapters) ? item.chapters.slice(0, 60) : [] }));
    if (!library.length) return error('Add a study book before creating missions.', 409);
    try {
      const text = await generateText(uid, {
        system: 'You are Learnova Adaptive Learning Coach. Build realistic, encouraging daily study missions from actual test history and weak chapters. Never shame learners. Return valid JSON only.',
        prompt: 'Profile: ' + JSON.stringify(profileRows.items[0] ?? {}) + '\nBooks: ' + JSON.stringify(library).slice(0, 8000) + '\nRecent tests: ' + JSON.stringify(history).slice(0, 8000) + '\nReturn JSON {"headline":"...","encouragement":"...","missions":[{"title":"...","bookId":"exact book id","chapter":"chapter","task":"action","minutes":10,"difficulty":"Easy|Medium|Hard","reason":"why","goal":"measurable target"}]}. Create 3 to 5 missions. Never invent a bookId.',
        maxTokens: 1800, thinkingMode: 'DEEP', json: true,
      });
      let plan: { headline?: string; encouragement?: string; missions?: Array<{ title: string; bookId: string; chapter: string; task: string; minutes: number; difficulty: string; reason: string; goal: string }> };
      try { plan = parseJson(text); } catch { return error('Could not validate the study plan. Please retry.', 502); }
      const validMissions = (plan.missions ?? []).filter(mission => library.some(book => book.id === mission.bookId) && mission.title && mission.task && mission.goal).slice(0, 5);
      const records = validMissions.map(mission => ({ ...mission, ownerId: uid, status: 'pending', createdAt: new Date().toISOString(), completedAt: null }));
      const ids = records.length ? await db.add(tableFor(uid, 'missions'), records) : [];
      if (ids.some(value => !value)) return error('The study plan was generated but could not be saved. Please retry.', 500);
      return json({ headline: plan.headline || 'Your next small win', encouragement: plan.encouragement || 'A little practice today builds lasting confidence.', missions: records.map((mission, index) => ({ ...mission, id: ids[index] })) });
    } catch (err) {
      return error(aiErrorMessage(err, 'Your study plan could not be created yet.'), /usage limit|quota|rate limit/i.test(errMessage(err, '')) ? 429 : 502);
    }
  }],
  'GET /api/reviews': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const result = await db.list<{ ownerId: string; questionId: string; bookId: string; chapter: string; dueAt: string; repetitions: number; intervalDays: number; easeFactor: number }>(tableFor(uid, 'reviews'), { limit: 100 });
    const due = result.items.filter(item => item.ownerId === uid && Date.parse(item.dueAt) <= Date.now()).sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt)).slice(0, 30);
    const questions = await getMany<{ question: string; options: string[]; answer: number; explanation: string; sourceRef?: string; difficulty?: string }>(tableFor(uid, 'questions'), due.map(item => item.questionId));
    return json({ dueCount: result.items.filter(item => item.ownerId === uid && Date.parse(item.dueAt) <= Date.now()).length, reviews: due.map((item, index) => ({ ...item, id: item.id, ...(questions[index] ?? {}) })) });
  }],
  'POST /api/reviews/answer': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as { reviewId?: string; quality?: number };
    if (!body.reviewId || !Number.isInteger(body.quality) || body.quality! < 0 || body.quality! > 5) return error('A review card and recall rating from 0 to 5 are required.', 400);
    const table = tableFor(uid, 'reviews');
    const [review] = await db.get<{ ownerId: string; questionId: string; bookId: string; chapter: string; repetitions: number; intervalDays: number; easeFactor: number; dueAt: string }>(table, [body.reviewId], { consistent: true });
    if (!review || review.ownerId !== uid) return error('Review card not found.', 404);
    const quality = body.quality!;
    const repetitions = quality < 3 ? 0 : (review.repetitions ?? 0) + 1;
    const easeFactor = Math.max(1.3, (review.easeFactor ?? 2.5) + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
    const intervalDays = quality < 3 ? 1 : repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.max(1, Math.round((review.intervalDays || 6) * easeFactor));
    const now = new Date().toISOString();
    const updated = { ...review, repetitions, intervalDays, easeFactor, lastQuality: quality, lastReviewedAt: now, dueAt: new Date(Date.now() + intervalDays * 86400000).toISOString() };
    const [ok] = await db.update(table, [{ id: body.reviewId, record: updated }]);
    if (!ok) return error('The review schedule could not be saved. Please retry.', 500);
    return json({ ok: true, review: updated });
  }],
  'GET /api/missions': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const result = await db.list(tableFor(uid, 'missions'), { limit: 50 });
    return json({ missions: result.items.filter(item => item.ownerId === uid).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) });
  }],
  'POST /api/missions/:id/complete': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const id = ctx.params.id;
    const table = tableFor(uid, 'missions');
    const [mission] = await db.get<{ ownerId: string; status: string; title: string; [key: string]: unknown }>(table, [id], { consistent: true });
    if (!mission || mission.ownerId !== uid) return error('Mission not found.', 404);
    if (mission.status === 'completed') return json({ ok: true, mission: { ...mission, id } });
    const updated = { ...mission, status: 'completed', completedAt: new Date().toISOString() };
    const [ok] = await db.update(table, [{ id, record: updated }]);
    if (!ok) return error('Mission completion could not be saved.', 500);
    return json({ ok: true, mission: { ...updated, id } });
  }],
  'POST /api/achievements/share': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as { kind?: string; title?: string; detail?: string; score?: number };
    if (!body.title?.trim() || !body.detail?.trim()) return error('Achievement title and summary are required.', 400);
    const id = randomBytes(20).toString('hex');
    const record = { id, ownerId: uid, kind: ['test', 'mission', 'topic'].includes(body.kind ?? '') ? body.kind : 'topic', title: body.title.trim().slice(0, 100), detail: body.detail.trim().slice(0, 280), score: Number.isFinite(body.score) ? Math.max(0, Math.min(100, Number(body.score))) : null, createdAt: new Date().toISOString(), isPublic: true };
    const [saved] = await db.tx.add('public_achievements', [record]);
    if (!saved) return error('Your share link could not be created. Please retry.', 500);
    return json({ id, path: '/achievement/' + id });
  }],
  'GET /api/public/achievements/:id': [async ctx => {
    const [record] = await db.get<{ kind: string; title: string; detail: string; score: number | null; createdAt: string; isPublic: boolean }>('public_achievements', [ctx.params.id], { consistent: true });
    if (!record || !record.isPublic) return error('This achievement link is unavailable or has been revoked.', 404);
    return json({ achievement: { kind: record.kind, title: record.title, detail: record.detail, score: record.score, createdAt: record.createdAt } });
  }],
  'DELETE /api/achievements/share/:id': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const [record] = await db.get<{ ownerId: string; isPublic: boolean }>('public_achievements', [ctx.params.id], { consistent: true });
    if (!record || record.ownerId !== uid) return error('Achievement link not found.', 404);
    const [ok] = await db.update('public_achievements', [{ id: ctx.params.id, record: { ...record, isPublic: false } }]);
    if (!ok) return error('The share link could not be revoked.', 500);
    return json({ ok: true });
  }],
  'GET /api/reminders': [requireAuth(), async ctx => {
    const id = 'u_' + safeKey(ctx.user!.userId);
    const [saved] = await db.get<{ frequency: string; time: string; timezone: string; pushEnabled: boolean }>('learnova_reminders', [id], { consistent: true });
    return json(saved ?? { frequency: 'Daily', time: '19:00', timezone: 'Asia/Kolkata', pushEnabled: false });
  }],
  'PUT /api/reminders': [requireAuth(), async ctx => {
    const uid = ctx.user!.userId;
    const body = (ctx.body ?? {}) as { frequency?: string; time?: string; timezone?: string; pushEnabled?: boolean };
    if (!['Off', 'Daily', 'Weekdays', 'Weekly'].includes(body.frequency ?? '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.time ?? '')) return error('Choose a valid reminder frequency and time.', 400);
    const timezone = body.timezone || 'Asia/Kolkata';
    try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }); } catch { return error('Choose a valid time zone.', 400); }
    const id = 'u_' + safeKey(uid);
    const record = { ownerId: uid, userId: uid, frequency: body.frequency!, time: body.time!, timezone, pushEnabled: Boolean(body.pushEnabled), lastSentDate: '' };
    const [existing] = await db.get('learnova_reminders', [id], { consistent: true });
    if (existing) {
      const [ok] = await db.update('learnova_reminders', [{ id, record: { ...record, lastSentDate: (existing as { lastSentDate?: string }).lastSentDate ?? '' } }]);
      if (!ok) return error('Reminder preferences could not be saved.', 500);
    } else {
      const [saved] = await db.tx.add('learnova_reminders', [{ id, ...record }]);
      if (!saved) return error('Reminder preferences could not be created.', 500);
    }
    return json({ ok: true, ...record });
  }],
});
