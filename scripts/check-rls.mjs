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

    // Storage: a member may only write in their own folder ({user_id}/...), including the
    // per-book subfolders used when adding books ({user_id}/{book_id}/cover.jpg).
    const someone = randomUUID();
    const ownUpload = await attempt(`insert into storage.objects (bucket_id, name, owner) values ('covers', $1, $2)`, [`${adminId}/${randomUUID()}/cover.jpg`, adminId]);
    check(ownUpload === 'allowed', `can upload into own folder: ${ownUpload}`);
    const otherUpload = await attempt(`insert into storage.objects (bucket_id, name, owner) values ('covers', $1, $2)`, [`${someone}/${randomUUID()}/cover.jpg`, adminId]);
    check(otherUpload.startsWith('blocked'), `cannot upload into someone else's folder: ${otherUpload}`);
    const rootUpload = await attempt(`insert into storage.objects (bucket_id, name, owner) values ('covers', 'loose.jpg', $1)`, [adminId]);
    check(rootUpload.startsWith('blocked'), `cannot upload outside any folder: ${rootUpload}`);
  });

  // Someone else's files can't be changed or deleted by a member (checked with a real file
  // owned by a made-up user, created inside this rolled-back transaction).
  console.log(`\n— Member vs. someone else's files`);
  const strangerPath = `${randomUUID()}/${randomUUID()}/cover.jpg`;
  await client.query('begin');
  try {
    await client.query(`insert into storage.objects (bucket_id, name) values ('covers', $1)`, [strangerPath]);
    const myPath = `${adminId}/${randomUUID()}/cover.jpg`;
    await client.query(`insert into storage.objects (bucket_id, name) values ('covers', $1)`, [myPath]);
    // Supabase blocks direct SQL deletes from Storage by default (use the API); allow it for
    // this rolled-back test so the security rules are what decide.
    await client.query(`set local storage.allow_delete_query = 'true'`);
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: adminId, role: 'authenticated', aud: 'authenticated' })]);
    await client.query('set local role authenticated');
    const del = await client.query(`delete from storage.objects where bucket_id = 'covers' and name = $1`, [strangerPath]);
    check(del.rowCount === 0, `cannot delete someone else's cover file (rows deleted: ${del.rowCount})`);
    const upd = await client.query(`update storage.objects set name = name where bucket_id = 'covers' and name = $1`, [strangerPath]);
    check(upd.rowCount === 0, `cannot overwrite someone else's cover file (rows changed: ${upd.rowCount})`);
    const mine = await client.query(`delete from storage.objects where bucket_id = 'covers' and name = $1`, [myPath]);
    check(mine.rowCount === 1, `can delete own cover file (rows deleted: ${mine.rowCount})`);
    const bookDel = await client.query(`delete from public.books where owner_id <> $1`, [adminId]);
    check(bookDel.rowCount === 0, `cannot delete anyone else's books (rows deleted: ${bookDel.rowCount})`);
  } finally {
    await client.query('rollback');
  }
  // Phase 4: the AI reading limit lives in ai_reads, which only the Edge Function may touch.
  await as('authenticated', adminId, async () => {
    const reads = await count('select count(*) as n from public.ai_reads');
    check(String(reads).startsWith('error'), `cannot read the AI usage log (got ${reads})`);
    const addRead = await attempt('insert into public.ai_reads (user_id) values ($1)', [adminId]);
    check(addRead.startsWith('blocked'), `cannot write to the AI usage log: ${addRead}`);
    const claim = await attempt('select public.claim_ai_read($1)', [adminId]);
    check(claim.startsWith('blocked'), `cannot call the rate-limit function directly: ${claim}`);
  });
}

// ---------------------------------------------------------------------------
// Phase 5: invites and members. One transaction (rolled back at the end) with made-up accounts:
// a non-admin member, two newcomers (A, B) and an anonymous visitor.
// ---------------------------------------------------------------------------
if (adminId) {
  console.log('\n— Phase 5: invites and members (made-up accounts, rolled back)');
  const memberId = randomUUID(), newA = randomUUID(), newB = randomUUID();
  // Switch who we are inside the one transaction: 'postgres' (setup), or a role + user id.
  const become = async (role, sub) => {
    await client.query('reset role');
    if (role === 'postgres') return;
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(sub ? { sub, role, aud: 'authenticated' } : { role })]);
    await client.query(`set local role ${role}`);
  };
  const value = async (sql, params = []) => {
    await client.query('savepoint v');
    try { const r = await client.query(sql, params); await client.query('release savepoint v'); return r.rows[0] ? Object.values(r.rows[0])[0] : null; }
    catch (e) { await client.query('rollback to savepoint v'); return `blocked (${e.message})`; }
  };
  await client.query('begin');
  try {
    // Setup as postgres: three made-up Google accounts, one of them a (non-admin) member.
    for (const [id, email, name] of [[memberId, 'member@check.test', 'Member Check'], [newA, 'newa@check.test', 'Χρυσάνθη Δοκιμή'], [newB, 'newb@check.test', 'B Check']]) {
      await client.query(`insert into auth.users (id, email, raw_user_meta_data, aud, role) values ($1, $2, $3, 'authenticated', 'authenticated')`, [id, email, { full_name: name }]);
    }
    await client.query(`insert into public.members (user_id) values ($1)`, [memberId]);
    await client.query(`insert into public.profiles (id, display_name, shelf_title_el, shelf_title_en) values ($1, 'Member', 'Η βιβλιοθήκη μου', 'My bookshelf')`, [memberId]);

    // Admin: create an invite.
    await become('authenticated', adminId);
    const token = await value(`select token from public.create_invite('Για τον έλεγχο')`);
    check(typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token), `admin can create an invite (43-character URL-safe token)`);
    check(Number(await value('select count(*) from public.invites')) >= 1, 'admin can read invites');

    // Any member can invite and sees only their own invitations; managing members is admin-only.
    await become('authenticated', memberId);
    const memberToken = await value(`select token from public.create_invite('x')`);
    check(/^[A-Za-z0-9_-]{43}$/.test(String(memberToken)), 'member (not admin) can create an invite');
    check(Number(await value('select count(*) from public.invites')) === 1, "member sees only their own invites");
    check(Number(await value('select count(*) from public.invites where token = $1', [token])) === 0, "member cannot read someone else's invite");
    check(String(await value('select public.revoke_invite($1)', [token])).startsWith('blocked'), 'nobody can revoke invites (no such function)');
    check(String(await value(`insert into public.invites (created_by) values ($1) returning token`, [memberId])).startsWith('blocked'), 'member cannot write invites directly');
    check(String(await value('select count(*) from public.list_members()')).startsWith('blocked'), 'member (not admin) cannot list members');
    check(String(await value('insert into public.members (user_id) values ($1) returning user_id', [newB])).startsWith('blocked'), 'member (not admin) cannot add members directly');
    check(String(await value('delete from public.members where user_id = $1 returning user_id', [adminId])).startsWith('blocked') || (await value('select count(*) from public.members where user_id = $1', [adminId])) === '1', 'member (not admin) cannot remove members directly');

    // Anonymous visitor: may only ask who sent a link and whether it works.
    await become('anon');
    const info = await value(`select status || ' / ' || coalesce(inviter, '') from public.invite_info($1)`, [token]);
    check(String(info).startsWith('valid / '), `anyone with the link sees it is valid and who sent it (${info})`);
    check(String(await value(`select status from public.invite_info('not-a-real-token')`)) === 'unknown', 'a made-up link shows as unknown');
    check(String(await value('select public.redeem_invite($1)', [token])).startsWith('blocked'), 'not signed in: cannot redeem');
    check(String(await value(`select token from public.create_invite('x')`)).startsWith('blocked'), 'not signed in: cannot create invites');
    check(String(await value('select count(*) from public.invites')).startsWith('blocked'), 'not signed in: cannot read invites');

    // Newcomer A joins with the link.
    await become('authenticated', newA);
    check(await value('select public.redeem_invite($1)', [token]) === 'joined', 'newcomer A can join with the link');
    check(await value('select public.is_member()') === true, 'newcomer A is now a member');
    check(await value('select display_name from public.profiles where id = $1', [newA]) === 'Χρυσάνθη', 'A got a starting profile from their Google first name');
    check(await value('select onboarded_at from public.profiles where id = $1', [newA]) === null, 'A still has to see the welcome screen');

    // Newcomer B can't reuse it.
    await become('authenticated', newB);
    check(await value('select public.redeem_invite($1)', [token]) === 'used', 'newcomer B cannot use the same link again');
    check(await value('select public.is_member()') === false, 'newcomer B is not a member');

    // Already a member: let in, invite not used up.
    await become('authenticated', adminId);
    check(Number(await value('select count(*) from public.invites where token = $1', [memberToken])) === 0, "admin doesn't see other members' invites either");
    const token2 = await value(`select token from public.create_invite(null)`);
    check(await value('select public.redeem_invite($1)', [token2]) === 'already_member', 'a member opening a link is just let in');
    check(await value('select used_at from public.invites where token = $1', [token2]) === null, '…and the link is not used up');
    check(await value('select used_by::text from public.invites where token = $1', [token]) === newA, 'the used link shows who used it');

    // Expired links.
    await become('postgres');
    const token3 = await value(`insert into public.invites (created_by, expires_at) values ($1, now() - interval '1 minute') returning token`, [adminId]);
    await become('authenticated', newB);
    check(await value('select public.redeem_invite($1)', [token3]) === 'expired', 'an expired link cannot be used');

    // At most 20 pending invites.
    await become('authenticated', adminId);
    let made = 0;
    for (let i = 0; i < 25; i++) if (!String(await value(`select token from public.create_invite(null)`)).startsWith('blocked')) made++;
    const pendingNow = Number(await value(`select count(*) from public.invites where used_at is null and revoked_at is null and expires_at > now()`));
    check(pendingNow === 20, `no more than 20 pending invites (${pendingNow} pending after trying 25 more)`);

    // A removed member's books disappear for everyone.
    await become('authenticated', newA);
    await value(`insert into public.books (owner_id, title) values ($1, 'Check book') returning id`, [newA]);
    await become('authenticated', adminId);
    check(Number(await value('select count(*) from public.books where owner_id = $1', [newA])) === 1, "admin sees the new member's book");
    check(Number(await value('select count(*) from public.list_members()')) >= 3, 'admin can list members (with emails)');
    await become('postgres');
    await client.query('delete from public.members where user_id = $1', [newA]);
    await become('authenticated', adminId);
    check(Number(await value('select count(*) from public.books where owner_id = $1', [newA])) === 0, "after removal, nobody sees their books");
    await become('authenticated', newA);
    check(await value('select public.is_member()') === false, 'the removed member has no access');
  } finally {
    await client.query('rollback');
  }
}

await client.end();
console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
