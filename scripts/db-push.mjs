// Applies the SQL migrations in supabase/migrations/ to the Supabase database.
// Usage: npm run db:push   (reads SUPABASE_DB_URL from .env; already-applied migrations are skipped)
import { spawnSync } from 'node:child_process';

process.loadEnvFile('.env');
const dbUrl = process.env.SUPABASE_DB_URL;
if (!dbUrl || dbUrl.includes('[YOUR-PASSWORD]')) {
  console.error('SUPABASE_DB_URL is missing in .env (or still contains [YOUR-PASSWORD]).');
  process.exit(1);
}

const win = process.platform === 'win32'; // npx is a .cmd on Windows, which needs a shell (and quoting)
const result = spawnSync('npx', ['supabase', 'db', 'push', '--db-url', win ? `"${dbUrl}"` : dbUrl, '--yes'], {
  stdio: 'inherit',
  shell: win,
});
process.exit(result.status ?? 1);
