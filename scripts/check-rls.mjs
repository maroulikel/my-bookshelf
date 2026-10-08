// Checks the invite-only rules against the real database (not the UI).
//
// Usage:  npm run check:rls                     (anonymous + a made-up non-member + the admin)
//         npm run check:rls -- someone@gmail.com (also checks that signed-in account)
//
// Each check runs inside a transaction that is rolled back, impersonating the user the
// same way Supabase does for API requests (role + JWT claims), so nothing is changed.
import pg from 'pg';
import { randomUUID } from 'node:crypto';

process.loadEnvFile('.env');
const { SUPABASE_DB_URL, ADMIN_EMAIL, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } = process.env;
const extraEmail = process.argv[2];

const client = new pg.Client({ connectionString: SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await client.connect();

let failures = 0;
const check = (ok, label) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`); if (!ok) failures++; };

async function as(role, sub, fn) {
  await client.query('begin');
  try {
    if (sub) {
      await client.query(`select set_config('request.jwt.claims', $1, true)`,
        [JSON.stringify({ sub, role, aud: 'authenticated' })]);
    }
    await client.query(`set local role ${role}`);
    return await fn();
  } finally {
    await client.query('rollback');
  }
}
async function count(sql) {
  // Savepoint: a refused query aborts the transaction, so roll back just this query.
  await client.query('savepoint c');
  try { const n = Number((await client.query(sql)).rows[0].n); await client.query('release savepoint c'); return n; }
  catch (e) { await client.query('rollback to savepoint c'); return `error: ${e.message}`; }
}
async function attempt(sql, params = []) {
  await client.query('savepoint s');
  try { await client.query(sql, params); await client.query('release savepoint s'); return 'allowed'; }
  catch (e) { await client.query('rollback to savepoint s'); return `blocked (${e.message})`; }
}
const userId = async (email) =>
  (await client.query('select id from auth.users where lower(email) = lower($1)', [email])).rows[0]?.id;

async function expectLockedOut(label, role, sub) {
  console.log(`\n— ${label}`);
  await as(role, sub, async () => {
    for (const t of ['books', 'profiles', 'invites']) {
      const n = await count(`select count(*) as n from public.${t}`);
      check(n === 0 || String(n).startsWith('error'), `cannot read ${t} (got ${n})`);
    }
    const covers = await count(`select count(*) as n from storage.objects where bucket_id = 'covers'`);
    check(covers === 0 || String(covers).startsWith('error'), `cannot list cover images (got ${covers})`);
    const ins = await attempt(`insert into public.books (owner_id, title) values ($1, 'test')`, [sub ?? randomUUID()]);
    check(ins.startsWith('blocked'), `cannot add a book: ${ins}`);
  });
}

// 1. Not signed in at all (through the public API, like a browser would)
console.log('— Not signed in, via the public API');
const res = await fetch(`${VITE_SUPABASE_URL}/rest/v1/books?select=id`, { headers: { apikey: VITE_SUPABASE_PUBLISHABLE_KEY } });
const body = await res.text();
check(res.status >= 400 || body === '[]', `GET /rest/v1/books → ${res.status} ${body.slice(0, 80)}`);
await expectLockedOut('Not signed in, in the database (role anon)', 'anon', null);

// 2. A signed-in Google account that is not a member
await expectLockedOut('Signed in but not a member (made-up account)', 'authenticated', randomUUID());

if (extraEmail) {
  const id = await userId(extraEmail);
  if (!id) console.log(`\n(${extraEmail} has never signed in, skipped)`);
  else {
    const member = (await client.query('select 1 from public.members where user_id = $1', [id])).rowCount > 0;
    if (member) console.log(`\n(${extraEmail} IS a member, skipped the lock-out check)`);
    else await expectLockedOut(`Signed in as ${extraEmail} (not a member)`, 'authenticated', id);
  }
}

// 3. The admin member
const adminId = await userId(ADMIN_EMAIL);
if (adminId) {
  console.log(`\n— Member: ${ADMIN_EMAIL}`);
  await as('authenticated', adminId, async () => {
    const n = await count('select count(*) as n from public.books');
    check(typeof n === 'number' && n > 0, `can read books (${n})`);
    const covers = await count(`select count(*) as n from storage.objects where bucket_id = 'covers'`);
    check(typeof covers === 'number' && covers > 0, `can read cover images (${covers})`);
    const own = await attempt(`insert into public.books (owner_id, title) values ($1, 'test')`, [adminId]);
    check(own === 'allowed', `can add own book: ${own}`);
    const other = await attempt(`insert into public.books (owner_id, title) values ($1, 'test')`, [randomUUID()]);
    check(other.startsWith('blocked'), `cannot add a book for someone else: ${other}`);
    const adminFlag = await attempt(`update public.profiles set is_admin = true where id = $1`, [adminId]);
    check(adminFlag.startsWith('blocked'), `cannot change is_admin directly: ${adminFlag}`);
  });
}

await client.end();
console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
