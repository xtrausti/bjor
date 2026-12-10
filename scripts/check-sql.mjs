import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = await PGlite.create({ extensions: { pgcrypto } });
try {
  await db.exec('create role anon; create role authenticated;');
  const setup = await readFile(new URL('../public/prufuuppsetning.json', import.meta.url), 'utf8');
  await db.query("select set_config('test.phase_c_setup', $1, false)", [setup]);
  for (const file of ['schema.sql', 'functions.sql', 'tests.sql', 'phase-b.sql', 'tests-phase-b.sql',
    'open-dashboard.sql', 'tests-open-dashboard.sql', 'phase-c.sql', 'tests-phase-c.sql', 'photo-ballots.sql', 'tests-photo-ballots.sql',
    'tasting-results.sql', 'tests-tasting-results.sql', 'late-registration.sql', 'tests-late-registration.sql',
    'tv-star-winners.sql', 'tests-tv-star-winners.sql']) {
    try {
      await db.exec(await readFile(new URL('../supabase/' + file, import.meta.url), 'utf8'));
    } catch (error) {
      console.error(file + ': ' + error.message);
      if (error.where) console.error(error.where);
      process.exitCode = 1;
      break;
    }
  }
  if (!process.exitCode) console.log('SQL-próf á leikflæði, gagnainnflutningi, hreinsun og prufugögnum stóðust.');
} finally {
  await db.close();
}
