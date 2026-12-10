import { readFileSync } from 'node:fs';
import { parse } from 'acorn';

const html = readFileSync('public/tv.html', 'utf8');
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
const expected = [/^\.\/config\.js$/, /^\.\/tv\.js(?:\?v=[\w-]+)?$/];
if (scripts.length !== 2 || !expected.every((file, i) =>
  file.test(scripts[i][1].match(/\bsrc="([^"]+)"/)?.[1] ?? '') && !scripts[i][2].trim() && !/\btype=/.test(scripts[i][1]))) {
  throw new Error('Sjónvarpssíðan verður að hlaða tveimur venjulegum, staðbundnum ES5-skrám.');
}
const source = readFileSync('public/tv.js', 'utf8');
parse(source, { ecmaVersion: 5, sourceType: 'script' });
if (/\b(fetch|Promise|WebSocket)\b/.test(source)) throw new Error('Óstudd vafratækni í tv.js.');
if (/\bdisplay\s*:\s*(inline-)?grid\b/i.test(readFileSync('public/tv.css', 'utf8'))) throw new Error('CSS grid er ekki leyft á sjónvarpssíðunni.');
console.log('Sjónvarpsskrár standast ES5-prófið.');
