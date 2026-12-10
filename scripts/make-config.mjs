import { writeFile } from 'node:fs/promises';
import { publicUrl } from './env.mjs';

const { SUPABASE_URL = '', SUPABASE_ANON_KEY = '', REQUIRE_PUBLIC_CONFIG } = process.env;
if (REQUIRE_PUBLIC_CONFIG === '1' && !(SUPABASE_URL && SUPABASE_ANON_KEY && process.env.PUBLIC_BASE_URL)) {
  throw new Error('Vantar SUPABASE_URL, SUPABASE_ANON_KEY eða PUBLIC_BASE_URL.');
}
if (Boolean(SUPABASE_URL) !== Boolean(SUPABASE_ANON_KEY)) {
  throw new Error('Stilla þarf bæði SUPABASE_URL og SUPABASE_ANON_KEY.');
}
if (SUPABASE_URL) {
  const url = new URL(SUPABASE_URL);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Ógild Supabase-slóð.');
  }
}
if (SUPABASE_ANON_KEY) {
  let role;
  try {
    role = JSON.parse(Buffer.from(SUPABASE_ANON_KEY.split('.')[1], 'base64url').toString()).role;
  } catch { /* The TV REST client uses the legacy anonymous JWT. */ }
  if (role !== 'anon') throw new Error('SUPABASE_ANON_KEY verður að vera opinber anon-lykill.');
}
const config = { supabaseUrl: SUPABASE_URL, supabaseAnonKey: SUPABASE_ANON_KEY, publicBaseUrl: publicUrl().href };
const safe = JSON.stringify(config).replace(/[^\x20-\x7e]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
await writeFile('public/config.js', 'window.APP_CONFIG = ' + safe + ';\n');
