import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const TOKEN_KEY = 'learnova.token';
const BASE_KEY = 'learnova.base';

/**
 * Where the app talks to the API.
 *
 * `EXPO_PUBLIC_API_URL` (inlined by Expo at build time, see .env.example) wins, so a release
 * build can point at the deployed worker without editing source. Without it we fall back to
 * the local dev worker: Android emulators reach the host machine through 10.0.2.2, the iOS
 * simulator through loopback. Users can still override it at runtime from Settings.
 */
const CONFIGURED_BASE = (process.env.EXPO_PUBLIC_API_URL ?? '').trim();

export const DEFAULT_BASE = CONFIGURED_BASE
  || (Platform.OS === 'android' ? 'http://10.0.2.2:8787' : 'http://127.0.0.1:8787');

let baseUrl = DEFAULT_BASE;
let token: string | null = null;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function getBaseUrl(): string {
  return baseUrl;
}

export function getToken(): string | null {
  return token;
}

/**
 * SecureStore has no web implementation. The web build is a preview surface, so
 * it falls back to localStorage there; native builds keep the keychain/keystore.
 */
type WebStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };
const webStorage = (globalThis as { localStorage?: WebStorage }).localStorage;

async function readKey(key: string): Promise<string | null> {
  if (Platform.OS !== 'web') return SecureStore.getItemAsync(key);
  try { return webStorage?.getItem(key) ?? null; } catch { return null; }
}

async function writeKey(key: string, value: string): Promise<void> {
  if (Platform.OS !== 'web') { await SecureStore.setItemAsync(key, value); return; }
  try { webStorage?.setItem(key, value); } catch { /* private mode */ }
}

async function removeKey(key: string): Promise<void> {
  if (Platform.OS !== 'web') { await SecureStore.deleteItemAsync(key); return; }
  try { webStorage?.removeItem(key); } catch { /* private mode */ }
}

export async function restoreSession(): Promise<{ token: string; baseUrl: string } | null> {
  try {
    const savedToken = await readKey(TOKEN_KEY);
    const savedBase = await readKey(BASE_KEY);
    if (!savedToken) return null;
    token = savedToken;
    baseUrl = savedBase || DEFAULT_BASE;
    return { token: savedToken, baseUrl };
  } catch {
    return null;
  }
}

export async function saveSession(nextBase: string, nextToken: string): Promise<void> {
  baseUrl = normalizeBase(nextBase);
  token = nextToken;
  await writeKey(TOKEN_KEY, nextToken);
  await writeKey(BASE_KEY, baseUrl);
}

export async function clearSession(): Promise<void> {
  token = null;
  try {
    await removeKey(TOKEN_KEY);
  } catch {
    /* the token is gone even if the store is unavailable */
  }
}

export function normalizeBase(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_BASE;
  return /^https?:\/\//i.test(trimmed) ? trimmed : 'http://' + trimmed;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(normalizeBase(baseUrl) + path, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(init.headers ?? {}),
    },
  });
  const raw = await response.text();
  let data: unknown = null;
  if (raw) {
    try { data = JSON.parse(raw); } catch { data = null; }
  }
  if (!response.ok) {
    const message = (data as { error?: string } | null)?.error ?? 'Request failed (' + response.status + ').';
    throw new ApiError(message, response.status);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body ?? {}) }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(body ?? {}) }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

export async function login(base: string, email: string, password: string, portal: 'student' | 'teacher' | 'admin' = 'student') {
  baseUrl = normalizeBase(base);
  const result = await request<{ token: string; user: import('./types').User }>('/api/auth/login', {
    method: 'POST', body: JSON.stringify({ email: email.trim(), password, portal }),
  });
  await saveSession(baseUrl, result.token);
  return result;
}

export async function register(base: string, name: string, email: string, password: string, role: 'student' | 'teacher', portal: 'student' | 'teacher' | 'admin' = role) {
  baseUrl = normalizeBase(base);
  const result = await request<{ token: string; user: import('./types').User }>('/api/auth/register', {
    method: 'POST', body: JSON.stringify({ name: name.trim(), email: email.trim(), password, role, portal }),
  });
  await saveSession(baseUrl, result.token);
  return result;
}

export async function downloadMaterial(materialId: string, fileName: string, mimeType: string): Promise<string> {
  const FileSystem = await import('expo-file-system/legacy');
  const safeName = (fileName || 'material').replace(/[^A-Za-z0-9._-]/g, '_');
  const directory = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
  if (!directory) throw new Error('No writable storage is available on this device.');
  const target = directory + Date.now() + '-' + safeName;
  const result = await FileSystem.downloadAsync(normalizeBase(baseUrl) + '/api/materials/' + materialId + '/download', target, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  });
  if (result.status !== 200) throw new Error('This material could not be downloaded (' + result.status + ').');
  return result.uri;
}
