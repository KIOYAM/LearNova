import { all, fail, one, type AppContext } from './lib';

export type Provider = 'gemini' | 'openai' | 'grok' | 'claude';

export const PROVIDERS: Provider[] = ['gemini', 'openai', 'grok', 'claude'];

export const DEFAULT_MODELS: Record<Provider, string> = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  grok: 'grok-3-mini',
  claude: 'claude-sonnet-4-5',
};

const LABELS: Record<Provider, string> = {
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  grok: 'xAI Grok',
  claude: 'Anthropic Claude',
};

export type AiSettings = {
  user_id: string;
  provider: Provider;
  model: string;
  encrypted_keys: string;
  key_last4: string;
  models: string;
  updated_at: string;
};

type ChatMessage = { role: 'user' | 'assistant'; content: string };

export type GenOpts = {
  system?: string;
  prompt?: string;
  messages?: ChatMessage[];
  maxTokens: number;
  json?: boolean;
};

/* ------------------------------------------------------------------ */
/* Key vault (AES-GCM, key derived from the AI_KEY_SECRET binding)    */
/* ------------------------------------------------------------------ */

const encoder = new TextEncoder();

function b64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}
function unb64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), ch => ch.charCodeAt(0));
}

async function vaultKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(secret));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptSecret(plain: string, secret: string): Promise<string> {
  const key = await vaultKey(secret);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(plain));
  const payload = new Uint8Array(iv.length + cipher.byteLength);
  payload.set(iv, 0);
  payload.set(new Uint8Array(cipher), iv.length);
  return b64(payload);
}

export async function decryptSecret(payload: string, secret: string): Promise<string> {
  const key = await vaultKey(secret);
  const raw = unb64(payload);
  const iv = raw.slice(0, 12);
  const body = raw.slice(12);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, body);
  return new TextDecoder().decode(plain);
}

export function vaultReady(c: AppContext): boolean {
  return Boolean(c.env.AI_KEY_SECRET && c.env.AI_KEY_SECRET.length >= 16);
}

export async function loadSettings(c: AppContext, userId: string): Promise<AiSettings | undefined> {
  return one<AiSettings>(c, 'SELECT * FROM ai_settings WHERE user_id = ?', userId);
}

export function configuredProviders(settings: AiSettings | undefined): string[] {
  if (!settings) return [];
  try {
    return Object.keys(JSON.parse(settings.encrypted_keys) as Record<string, string>);
  } catch {
    return [];
  }
}

export function last4Map(settings: AiSettings | undefined): Record<string, string> {
  if (!settings) return {};
  try {
    return JSON.parse(settings.key_last4) as Record<string, string>;
  } catch {
    return {};
  }
}

export function modelsMap(settings: AiSettings | undefined): Record<string, string> {
  if (!settings) return {};
  try {
    return JSON.parse(settings.models) as Record<string, string>;
  } catch {
    return {};
  }
}

export function aiErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error && err.message ? err.message : fallback;
  if (/no_ai_key|no key configured/i.test(raw)) {
    return 'No AI provider key is configured. Add your own Gemini, OpenAI, Grok or Claude key in Settings → AI engine to use AI features, or create questions manually.';
  }
  if (/rate limit|quota|too many requests|429/i.test(raw)) return 'The AI provider is rate-limiting requests or its quota is exhausted. Check that provider’s usage limits, or switch providers in Settings → AI engine.';
  if (/401|403|rejected.*key|invalid.*api.?key/i.test(raw)) return 'The AI provider rejected the saved API key. Check the key and its permissions in Settings → AI engine, then test the connection again.';
  if (/model.*(not found|does not exist)|404/i.test(raw)) return 'The selected model was not found by the AI provider. Check the model name in Settings → AI engine.';
  if (/timeout|timed out|network|could not reach/i.test(raw)) return 'The AI provider could not be reached in time. Check your connection and retry.';
  return raw.slice(0, 300);
}

/* ------------------------------------------------------------------ */
/* Provider calls                                                     */
/* ------------------------------------------------------------------ */

async function providerFetch(url: string, headers: Record<string, string>, body: unknown, apiKey: string) {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(55000),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'network error';
    throw new Error('Could not reach the AI provider: ' + message.split(apiKey).join('***'));
  }
  const raw = await response.text();
  if (!response.ok) {
    const detail = raw.split(apiKey).join('***').slice(0, 240);
    throw new Error('AI provider error ' + response.status + ': ' + detail);
  }
  try {
    return JSON.parse(raw) as Record<string, any>;
  } catch {
    throw new Error('The AI provider returned an unreadable response.');
  }
}

export type ActiveAi = { provider: Provider; model: string; apiKey: string };

/** Resolves the signed-in user's own key. Throws a clear 409 when none is saved. */
export async function activeAi(c: AppContext, userId: string): Promise<ActiveAi> {
  const settings = await loadSettings(c, userId);
  if (!settings) fail('No AI provider is configured. Add a Gemini, OpenAI, Grok or Claude key in Settings → AI engine.', 409);
  let keys: Record<string, string> = {};
  try { keys = JSON.parse(settings.encrypted_keys); } catch { keys = {}; }
  const encrypted = keys[settings.provider];
  if (!encrypted) fail('No AI provider key is configured for ' + LABELS[settings.provider] + '. Add a key in Settings → AI engine.', 409);
  if (!vaultReady(c)) fail('The server has no AI_KEY_SECRET configured, so saved provider keys cannot be decrypted. Ask the app owner to set that secret.', 503);
  let apiKey: string;
  try {
    apiKey = await decryptSecret(encrypted, c.env.AI_KEY_SECRET!);
  } catch {
    fail('Your saved API key could not be decrypted. Save it again in Settings → AI engine.', 409);
  }
  const model = modelsMap(settings)[settings.provider] || settings.model || DEFAULT_MODELS[settings.provider];
  return { provider: settings.provider, model, apiKey };
}

export async function generateText(c: AppContext, userId: string, opts: GenOpts): Promise<string> {
  const ai = await activeAi(c, userId);
  const messages: ChatMessage[] = opts.messages?.length ? opts.messages : [{ role: 'user', content: opts.prompt ?? '' }];
  if (ai.provider === 'gemini') {
    const data = await providerFetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(ai.model) + ':generateContent',
      { 'x-goog-api-key': ai.apiKey },
      {
        systemInstruction: opts.system ? { parts: [{ text: opts.system }] } : undefined,
        contents: messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: opts.maxTokens, ...(opts.json ? { responseMimeType: 'application/json' } : {}) },
      },
      ai.apiKey,
    );
    const parts = (data.candidates?.[0]?.content?.parts ?? []) as Array<{ text?: string }>;
    const reply = parts.map(p => p.text ?? '').join('').trim();
    if (!reply) throw new Error('Gemini returned an empty answer (it may have been blocked by a safety filter).');
    return reply;
  }
  if (ai.provider === 'openai' || ai.provider === 'grok') {
    const url = ai.provider === 'openai' ? 'https://api.openai.com/v1/chat/completions' : 'https://api.x.ai/v1/chat/completions';
    const chat = [...(opts.system ? [{ role: 'system', content: opts.system }] : []), ...messages];
    const data = await providerFetch(url, { Authorization: 'Bearer ' + ai.apiKey }, {
      model: ai.model,
      messages: chat,
      ...(ai.provider === 'openai' ? { max_completion_tokens: opts.maxTokens } : { max_tokens: opts.maxTokens }),
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
    }, ai.apiKey);
    const reply = data.choices?.[0]?.message?.content as string | undefined;
    if (!reply) throw new Error('The provider returned an empty answer.');
    return reply;
  }
  const data = await providerFetch('https://api.anthropic.com/v1/messages', {
    'x-api-key': ai.apiKey, 'anthropic-version': '2023-06-01',
  }, { model: ai.model, max_tokens: opts.maxTokens, system: opts.system, messages }, ai.apiKey);
  const blocks = (data.content ?? []) as Array<{ type: string; text?: string }>;
  const reply = blocks.filter(b => b.type === 'text').map(b => b.text ?? '').join('').trim();
  if (!reply) throw new Error('Claude returned an empty answer.');
  return reply;
}

export function parseAiJson<T>(value: string): T {
  const cleaned = value.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1)) as T;
    throw new Error('The AI returned invalid JSON.');
  }
}

export async function testConnection(c: AppContext, userId: string): Promise<{ provider: Provider; reply: string }> {
  const ai = await activeAi(c, userId);
  const reply = await generateText(c, userId, { prompt: 'Reply with exactly the word: OK', maxTokens: 20 });
  return { provider: ai.provider, reply: reply.slice(0, 40) };
}

/** Vision OCR through the user's Gemini or OpenAI key. */
export async function ocrImages(c: AppContext, userId: string, images: Array<{ data: string; mimeType: string }>): Promise<string[]> {
  const ai = await activeAi(c, userId);
  const instruction = 'Transcribe each supplied page faithfully in the original order. Preserve headings and lists. Separate the transcription of each image with the exact delimiter [[PAGE_BREAK]]. Do not summarise or invent missing text.';
  if (ai.provider === 'gemini') {
    const data = await providerFetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(ai.model) + ':generateContent',
      { 'x-goog-api-key': ai.apiKey },
      {
        contents: [{ role: 'user', parts: [{ text: instruction }, ...images.map(image => ({ inline_data: { mime_type: image.mimeType, data: image.data } }))] }],
        generationConfig: { maxOutputTokens: 8192 },
      },
      ai.apiKey,
    );
    const parts = (data.candidates?.[0]?.content?.parts ?? []) as Array<{ text?: string }>;
    const text = parts.map(p => p.text ?? '').join('');
    return text.split('[[PAGE_BREAK]]').map(value => value.trim());
  }
  if (ai.provider === 'openai') {
    const data = await providerFetch('https://api.openai.com/v1/chat/completions', { Authorization: 'Bearer ' + ai.apiKey }, {
      model: ai.model,
      max_tokens: 8192,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: instruction },
          ...images.map(image => ({ type: 'image_url', image_url: { url: 'data:' + image.mimeType + ';base64,' + image.data } })),
        ],
      }],
    }, ai.apiKey);
    const text = String(data.choices?.[0]?.message?.content ?? '');
    return text.split('[[PAGE_BREAK]]').map(value => value.trim());
  }
  fail('OCR needs a Gemini or OpenAI key. Add one in Settings → AI engine.', 409);
}

/** Cheap keyword retrieval used to ground tutor answers in the learner's library. */
export function rankByKeywords(query: string, rows: Array<{ title: string; text: string }>): Array<{ title: string; text: string; score: number }> {
  const terms = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])].slice(0, 12);
  return rows
    .map(row => {
      const haystack = (row.title + ' ' + row.text).toLowerCase();
      let score = 0;
      for (const term of terms) {
        const hits = haystack.split(term).length - 1;
        if (hits) score += Math.min(hits, 5);
      }
      return { ...row, score };
    })
    .sort((a, b) => b.score - a.score);
}

export async function userBooks(c: AppContext, userId: string) {
  return all<{ id: string; title: string; subject: string }>(c, 'SELECT id, title, subject FROM books WHERE owner_id = ? ORDER BY created_at DESC', userId);
}
