// Owner sign-in: password (slow hash made in the browser) + 6-digit code, or a passkey.
import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { b64, fail, hash, input, take, token, un64 } from './lib.js';

const COOKIE = '__Host-meb', DAY = 864e5, te = new TextEncoder();
const A32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const SUPABASE = 'https://cegxxtfwphzpxeqsufqr.supabase.co';

const secret = () => [...crypto.getRandomValues(new Uint8Array(32))].map((x) => A32[x & 31]).join('');
function un32(s) {
  const out = []; let v = 0, n = 0;
  for (const c of s) { v = (v << 5) | A32.indexOf(c); n += 5; if (n >= 8) { n -= 8; out.push((v >> n) & 255); v &= (1 << n) - 1; } }
  return new Uint8Array(out);
}
export async function code(s, step) {
  const m = new DataView(new ArrayBuffer(8)); m.setBigUint64(0, BigInt(step));
  const k = await crypto.subtle.importKey('raw', un32(s), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const h = new DataView(await crypto.subtle.sign('HMAC', k, m.buffer));
  return String((h.getUint32(h.getUint8(19) & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
}

async function open(c, full) {
  const t = token(), db = c.env.DB, now = Date.now(), old = getCookie(c, COOKIE);
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE until < ? OR token = ?').bind(now, old ? await hash(old) : ''),
    db.prepare('INSERT INTO sessions (token, full, until) VALUES (?, ?, ?)').bind(await hash(t), full, now + (full ? 7 * DAY : 6e5)),
  ]);
  setCookie(c, COOKIE, t, { path: '/', secure: true, httpOnly: true, sameSite: 'Strict', maxAge: full ? 7 * 86400 : 600 });
}
async function level(c) {
  const t = getCookie(c, COOKIE);
  const s = t && await c.env.DB.prepare('SELECT full FROM sessions WHERE token = ? AND until > ?').bind(await hash(t), Date.now()).first();
  return s ? s.full : -1;
}
export const ownerOnly = async (c, next) => { if (await level(c) !== 1) fail(401, 'signin'); await next(); };
const owner = (c) => c.env.DB.prepare('SELECT * FROM owner WHERE id = 1').first();
const isKey = (k) => typeof k === 'string' && /^[\w-]{43}$/.test(k);
/** What the browser needs to add the account to an authenticator app; only before the first right code. */
const second = (o) => (o.totp_on ? { code: true } : { code: true, secret: o.totp, email: o.email });

async function challenge(c) {
  const v = token(), now = Date.now();
  await c.env.DB.batch([c.env.DB.prepare('DELETE FROM once WHERE until < ?').bind(now), c.env.DB.prepare('INSERT INTO once (k, until) VALUES (?, ?)').bind(v, now + 3e5)]);
  return v;
}
/** Checks what the phone signed: made for this site, for a challenge of ours that was not used yet. */
async function clientData(c, raw, type) {
  const d = JSON.parse(new TextDecoder().decode(raw));
  if (d.type !== type || d.origin !== new URL(c.req.url).origin) fail(400, 'passkey');
  const r = await c.env.DB.prepare('DELETE FROM once WHERE k = ? AND until > ?').bind(String(d.challenge), Date.now()).run();
  if (!r.meta.changes) fail(400, 'passkey');
}
async function deviceData(c, d) {
  const rp = new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(new URL(c.req.url).hostname)));
  // flags: 1 = person present, 4 = person checked by fingerprint, face or screen lock
  if (d.length < 37 || !rp.every((x, i) => x === d[i]) || (d[32] & 5) !== 5) fail(400, 'passkey');
}
/** ECDSA signature from ASN.1 to the 64 bytes WebCrypto wants */
function raw64(s) {
  const out = new Uint8Array(64); let i = 2;
  for (const end of [32, 64]) {
    const n = s[i + 1]; let v = s.subarray(i + 2, i + 2 + n); i += 2 + n;
    while (v.length > 32 && v[0] === 0) v = v.subarray(1);
    if (v.length > 32) fail(400, 'passkey');
    out.set(v, end - v.length);
  }
  return out;
}
const ALG = { '-7': { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }, '-257': { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } };
const publicKey = (alg, spki) => crypto.subtle.importKey('spki', un64(spki), ALG[alg], false, ['verify']);

export const auth = new Hono()
  .get('/me', async (c) => c.json({ in: await level(c) === 1 }))
  .get('/salt', async (c) => { const o = await owner(c); return c.json(o ? { salt: o.salt } : { empty: true }); })
  /* Once only: the signed-in owner of the old site (its token says so) makes the account here, and the rates come along. */
  .post('/claim', async (c) => {
    await take(c, 'claim', 10, 15);
    const { token: t, salt, key } = await input(c);
    if (await owner(c)) fail(409, 'claimed');
    if (!isKey(key) || !/^[\w-]{20,60}$/.test(salt) || typeof t !== 'string' || t.length > 4000) fail(400, 'bad');
    const old = c.env.OLD_SITE || SUPABASE, headers = { apikey: c.env.OLD_KEY, authorization: `Bearer ${t}`, 'content-type': 'application/json' };
    const get = (path, init) => fetch(old + path, { headers, ...init, signal: AbortSignal.timeout(10000) });
    const [yes, who, rates] = await Promise.all([get('/rest/v1/rpc/is_admin', { method: 'POST', body: '{}' }), get('/auth/v1/user'), get('/rest/v1/rates?id=eq.1')]);
    if (!yes.ok || await yes.json() !== true || !who.ok) fail(403, 'claim');
    if (!rates.ok) fail(502, 'claim');
    const [r] = await rates.json(), email = String((await who.json()).email).toLowerCase(), db = c.env.DB, todo = [];
    for (const k of ['qr_thb', 'qr_mmk']) {
      if (!r[k]) continue;
      const f = await get('/storage/v1/object/public/qr/' + encodeURIComponent(r[k]));
      if (!f.ok) fail(502, 'claim');
      todo.push(db.prepare("INSERT OR REPLACE INTO files (kind, name, type, data) VALUES ('qr', ?, ?, ?)").bind(r[k], f.headers.get('content-type') || 'image/jpeg', Buffer.from(await f.arrayBuffer()).toString('base64')));
    }
    const cols = ['give_rate', 'take_rate', 'border_rate', 'min_mmk', 'pay_thb', 'pay_mmk', 'qr_thb', 'qr_mmk', 'rules', 'updated_at', 'rate_updated_at'];
    todo.push(db.prepare(`INSERT OR REPLACE INTO rates (id, ${cols}) VALUES (1, ${cols.map(() => '?')})`).bind(...cols.map((k) => r[k] ?? null)));
    const totp = secret();
    todo.push(db.prepare('INSERT INTO owner (id, email, salt, pw_hash, totp) VALUES (1, ?, ?, ?, ?)').bind(email, salt, await hash(key), totp));
    await db.batch(todo);
    await open(c, 0);
    return c.json(second({ totp, email }));
  })
  .post('/login', async (c) => {
    await take(c, 'login', 10, 15);
    const { email, key } = await input(c), o = await owner(c);
    if (!o || !isKey(key) || String(email).trim().toLowerCase() !== o.email || await hash(key) !== o.pw_hash) fail(401, 'login');
    await open(c, 0);
    return c.json(second(o));
  })
  .post('/code', async (c) => {
    if (await level(c) < 0) fail(401, 'signin');
    await take(c, 'code', 10, 15, true);
    const given = String((await input(c)).code), o = await owner(c), now = Math.floor(Date.now() / 30000);
    let step = 0;
    for (const s of [now, now - 1, now + 1]) if (await code(o.totp, s) === given) step = s;
    // a code works once
    const r = step && await c.env.DB.prepare('UPDATE owner SET totp_on = 1, totp_step = ?1 WHERE id = 1 AND totp_step < ?1').bind(step).run();
    if (!r || !r.meta.changes) fail(401, 'code');
    await open(c, 1);
    return c.json({ in: true });
  })
  .post('/logout', async (c) => {
    const t = getCookie(c, COOKIE);
    if (t) await c.env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(await hash(t)).run();
    deleteCookie(c, COOKIE, { path: '/', secure: true });
    return c.json({});
  })
  .post('/passkey/options', async (c) => { await take(c, 'passkey', 60, 15); return c.json({ challenge: await challenge(c) }); })
  .post('/passkey/login', async (c) => {
    await take(c, 'passkey', 60, 15);
    const p = await input(c), k = await c.env.DB.prepare('SELECT * FROM passkeys WHERE id = ?').bind(String(p.id)).first();
    if (!k) fail(401, 'gone');
    const client = un64(p.client), data = un64(p.data), sig = un64(p.signature);
    await clientData(c, client, 'webauthn.get');
    await deviceData(c, data);
    const signed = Buffer.concat([data, new Uint8Array(await crypto.subtle.digest('SHA-256', client))]);
    if (!await crypto.subtle.verify(ALG[k.alg], await publicKey(k.alg, k.spki), k.alg === -7 ? raw64(sig) : sig, signed)) fail(401, 'passkey');
    await open(c, 1);
    return c.json({ in: true });
  })
  .post('/passkey/add', ownerOnly, async (c) => {
    const p = await input(c);
    if (!ALG[p.alg] || !/^[\w-]{16,1400}$/.test(p.id)) fail(400, 'passkey');
    await clientData(c, un64(p.client), 'webauthn.create');
    await deviceData(c, un64(p.data));
    await publicKey(p.alg, p.spki);
    await c.env.DB.prepare('INSERT INTO passkeys (id, alg, spki) VALUES (?, ?, ?)').bind(p.id, p.alg, p.spki).run();
    return c.json({});
  })
  .get('/passkey/list', ownerOnly, async (c) => c.json((await c.env.DB.prepare('SELECT id FROM passkeys').all()).results.map((x) => x.id)));
