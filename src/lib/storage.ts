import type { Guest, Rating } from './api';

const scope = 'jolabjor:' + location.pathname.replace(/index\.html$/, '');
const key = (name: string) => scope + ':' + name;
export type Pending = Record<string, { rating: Rating; error?: string }>;

export function read<T>(name: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key(name)) ?? 'null') as T ?? fallback; }
  catch { return fallback; }
}

export function write(name: string, value: unknown) {
  try { localStorage.setItem(key(name), JSON.stringify(value)); return true; }
  catch { return false; }
}

export function readGuest() {
  const guest = read<Guest | null>('guest', null);
  return guest && typeof guest.participant_id === 'string' && /^[0-9a-f]{64}$/.test(guest.token) ? guest : null;
}

export function deviceToken() {
  const existing = read<string>('device', '');
  if (/^[0-9a-f]{64}$/.test(existing)) return existing;
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), value => value.toString(16).padStart(2, '0')).join('');
  if (!write('device', token)) throw new Error('Vafrinn þarf að geta vistað skráninguna í þessu tæki.');
  return token;
}
