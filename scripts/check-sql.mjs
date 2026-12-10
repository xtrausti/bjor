import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = await PGlite.create({ extensions: { pgcrypto } });
try {
  await db.exec('create role anon; create role authenticated;');
  for (const file of ['schema.sql', 'functions.sql', 'tests.sql']) {
    await db.exec(await readFile(new URL('../supabase/' + file, import.meta.url), 'utf8'));
  }
  console.log('SQL-próf á skráningu, einkunnum og heimildum stóðust.');
} finally {
  await db.close();
}
