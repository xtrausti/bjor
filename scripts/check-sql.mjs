import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = await PGlite.create({ extensions: { pgcrypto } });
try {
  await db.exec('create role anon; create role authenticated;');
  for (const file of ['schema.sql', 'functions.sql', 'tests.sql', 'phase-b.sql', 'tests-phase-b.sql', 'open-dashboard.sql', 'tests-open-dashboard.sql']) {
    try {
      await db.exec(await readFile(new URL('../supabase/' + file, import.meta.url), 'utf8'));
    } catch (error) {
      console.error(file + ': ' + error.message);
      if (error.where) console.error(error.where);
      process.exitCode = 1;
      break;
    }
  }
  if (!process.exitCode) console.log('SQL-próf á skráningu, einkunnum, stjórnanda, sjónvarpi og spurningum stóðust.');
} finally {
  await db.close();
}
