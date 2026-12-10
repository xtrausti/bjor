import { existsSync } from 'node:fs';

for (const file of ['.env.local', '.env']) {
  if (existsSync(file)) process.loadEnvFile(file);
}

export function publicUrl() {
  const url = new URL(process.env.PUBLIC_BASE_URL || 'http://localhost:5173/');
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('PUBLIC_BASE_URL verður að vera hrein HTTP(S)-vefslóð.');
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url;
}
