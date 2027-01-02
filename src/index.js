import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { auth, ownerOnly } from './auth.js';
import { Hub, pushKeys } from './hub.js';
import { fail, fits, human, input, lid, photo, photos, take } from './lib.js';
import { allowed } from './push.js';
import '../public/check.js'; // the page's own check of phone and account numbers, as globalThis.Check
export { Hub };

const hub = (c) => c.env.HUB.get(c.env.HUB.idFromName('meb'));
const text = (v, max, min = 0) => (typeof v === 'string' && v.trim().length >= min && v.trim().length <= max ? v.trim() : fail(400, 'bad'));
const num = (v, min, max) => (typeof v === 'number' && v >= min && v <= max ? v : fail(400, 'bad'));
// The number is the only key to an order, so a short one that could be guessed is refused
const NO = /^TM-[A-Z2-9]{8,12}$/;
const rates = (c) => c.env.DB.prepare('SELECT * FROM rates WHERE id = 1').first();
const keep = (c, kind, name, p) => c.env.DB.prepare('INSERT INTO files (kind, name, type, data) VALUES (?, ?, ?, ?)').bind(kind, name, p.type, p.data);
const rnd = () => Buffer.from(crypto.getRandomValues(new Uint8Array(12))).toString('hex');

const app = new Hono();
// Same as public/_headers, which covers only the files Cloudflare serves without this Worker
const SAFE = { 'strict-transport-security': 'max-age=31536000', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' };
app.use(async (c, next) => {
  const u = new URL(c.req.url);
  if (u.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(u.hostname)) { u.protocol = 'https:'; return c.redirect(u.href, 301); }
  await next();
  if (c.res.status !== 101) for (const [k, v] of Object.entries(SAFE)) c.header(k, v);
});
app.use('/api/*', async (c, next) => {
  // Only our own pages may change something
  if (c.req.method !== 'GET' && c.req.header('origin') !== new URL(c.req.url).origin) fail(403, 'origin');
  if (c.req.method !== 'GET') await lid(c, 'WRITES');
  await next();
  if (c.res.status !== 101) c.header('cache-control', 'no-store');
});
// Ten slips and a QR, shrunk by the page
app.use('/api/*', bodyLimit({ maxSize: 4_000_000, onError: () => fail(413, 'bad') }));
app.onError((e, c) => {
  if (e instanceof HTTPException) return c.json({ code: e.message }, e.status);
  console.error(e.stack || String(e));
  return c.json({ code: 'server' }, 500);
});

/* ---------- customers ---------- */
app.get('/api/rates', async (c) => c.json(await rates(c)));
app.get('/api/live', (c) => (c.req.header('upgrade') === 'websocket' ? hub(c).fetch('https://hub/live', { headers: { upgrade: 'websocket' } }) : fail(426, 'bad')));
app.post('/api/orders', async (c) => {
  await take(c, 'order', 20, 10);
  const v = await input(c), db = c.env.DB, r = await rates(c);
  if (!r) fail(503, 'norate');
  if (!fits(NO, v.order_no) || !['THB_MMK', 'MMK_THB'].includes(v.direction)) fail(400, 'bad');
  const give = v.direction === 'THB_MMK', amount = num(v.send_amount, .01, 1e9), rate = give ? r.give_rate : r.take_rate;
  // The amount always comes from the rate kept here, never from the page
  const get = give ? Math.round(amount / rate * 1e5) : Math.round(amount / 1e5 * rate * 100) / 100;
  if ((give ? get : amount) < r.min_mmk) fail(400, 'min');
  const atm = !give && v.receive_method === 'ATM';
  // Thai cash machines give whole hundreds (a hair over comes from rounding the kyat up)
  if (atm && (get < 100 || get % 100 > .02)) fail(400, 'hundred');
  const o = { id: crypto.randomUUID(), order_no: v.order_no, direction: v.direction, send_amount: amount, receive_amount: get, rate, name: text(v.name, 100, 1), phone: Check.phone(text(v.phone, 30, 1)) || fail(400, 'phone'),
    receive_method: text(v.receive_method, 40, 1), receive_account: text(v.receive_account, 100), created_at: new Date().toISOString() };
  const was = await db.prepare('SELECT phone, send_amount FROM orders WHERE order_no = ?').bind(o.order_no).first();
  // The same order again after a lost answer is fine
  if (was) return was.phone === o.phone && was.send_amount === amount ? c.json({}) : fail(409, 'duplicate');
  const slips = photos(v, 1), qr = v.qr ? photo(v.qr) : null;
  if (!qr && !o.receive_account && !atm) fail(400, 'bad');
  if (!qr && o.receive_account && !Check.account(o.receive_account, o.receive_method)) fail(400, 'account');
  await human(c, v.human);
  const files = slips.map((p, i) => `${o.order_no}${i ? '-' + (i + 1) : ''}.${p.ext}`);
  // Several names are kept as one text with commas
  o.slip_path = files.join(); o.recv_qr_path = qr && `${o.order_no}-qr.${qr.ext}`;
  const cols = Object.keys(o);
  // A double tap makes one order: the check and the insert are one statement
  const made = await db.prepare(`INSERT INTO orders (${cols}) SELECT ${cols.map(() => '?')} WHERE NOT EXISTS
    (SELECT 1 FROM orders WHERE phone = ? AND direction = ? AND send_amount = ? AND receive_account = ? AND created_at > ?)`)
    .bind(...Object.values(o), o.phone, o.direction, amount, o.receive_account, new Date(Date.now() - 12e4).toISOString()).run();
  if (!made.meta.changes) fail(409, 'duplicate');
  try { await db.batch([...slips.map((p, i) => keep(c, 'slips', files[i], p)), ...(qr ? [keep(c, 'slips', o.recv_qr_path, qr)] : [])]); }
  catch (e) { await db.prepare('DELETE FROM orders WHERE id = ?').bind(o.id).run(); throw e; }
  c.executionCtx.waitUntil(hub(c).push({ type: 'admin', now: { id: o.id, order_no: o.order_no, direction: o.direction, send_amount: amount, receive_amount: get } }));
  return c.json({});
});
app.get('/api/orders/:no', async (c) => {
  await lid(c, 'LOOKUPS');
  const no = c.req.param('no');
  return c.json(fits(NO, no) ? await c.env.DB.prepare('SELECT status, note, direction, send_amount, receive_amount, payout_slip_path, atm FROM orders WHERE order_no = ?').bind(no).first() : null);
});
app.get('/file/:kind{payouts|qr}/:name', file);
app.get('/file/:kind{slips}/:name', ownerOnly, file);
async function file(c) {
  const { kind, name } = c.req.param(), f = await c.env.DB.prepare('SELECT type, data FROM files WHERE kind = ? AND name = ?').bind(kind, name).first();
  return f ? c.body(Buffer.from(f.data, 'base64'), 200, { 'content-type': f.type, 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=31536000, immutable' }) : c.notFound();
}

/* ---------- the Admin app's own line ---------- */
// The app (android/) makes a random key and the signed-in owner's page registers it. All the key gives is the word
// that a new order came, never what is in it. Kept as hashes, for the 5 phones added last
const APP_KEY = /^[\w-]{43}$/;
const digest = async (s) => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('base64url');
const appKeys = async (c) => JSON.parse((await c.env.DB.prepare("SELECT v FROM meta WHERE k = 'app_keys'").first())?.v ?? '[]');
app.get('/api/app', async (c) => {
  if (c.req.header('upgrade') !== 'websocket') fail(426, 'bad');
  await lid(c, 'LOOKUPS');
  const key = (c.req.header('authorization') || '').replace(/^Bearer /, '');
  if (!fits(APP_KEY, key) || !(await appKeys(c)).includes(await digest(key))) fail(401, 'signin');
  const r = new Request(c.req.raw); r.headers.set('x-line', 'app');
  return hub(c).fetch(r);
});

/* ---------- push ---------- */
app.get('/api/push/key', async (c) => c.json({ key: (await pushKeys(c.env.DB)).public_key }));
app.post('/api/push/on', async (c) => {
  await take(c, 'push', 60, 10);
  const v = await input(c), user = v.role === 'user';
  if (!user && v.role !== 'rate' && v.role !== 'admin') fail(400, 'bad');
  if (v.role === 'admin') await ownerOnly(c, async () => {});
  const list = user ? v.order_nos : [''];
  if (!Array.isArray(list) || !list.length || list.length > 10 || user && !list.every((x) => fits(NO, x))) fail(400, 'bad');
  if (typeof v.endpoint !== 'string' || v.endpoint.length > 1000 || !allowed(v.endpoint) || !fits(/^[\w-]{80,100}$/, v.p256dh) || !fits(/^[\w-]{20,30}$/, v.auth) || !['my', 'en', 'th', 'zh'].includes(v.lang)) fail(400, 'bad');
  await c.env.DB.batch(list.map((no) => c.env.DB.prepare(`INSERT INTO push_subs (role, order_no, lang, endpoint, p256dh, auth) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (endpoint, role, order_no) DO UPDATE SET lang = excluded.lang, p256dh = excluded.p256dh, auth = excluded.auth`).bind(v.role, no, v.lang, v.endpoint, v.p256dh, v.auth)));
  return c.json({});
});
app.post('/api/push/off', async (c) => {
  await take(c, 'push', 60, 10);
  const v = await input(c);
  await c.env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND role = ?').bind(String(v.endpoint), String(v.role)).run();
  return c.json({});
});

/* ---------- owner ---------- */
app.route('/api/auth', auth);
app.use('/api/admin/*', ownerOnly);
app.post('/api/admin/app', async (c) => {
  const v = await input(c);
  if (!fits(APP_KEY, v.key)) fail(400, 'bad');
  const mine = await digest(v.key), list = (await appKeys(c)).filter((k) => k !== mine);
  await c.env.DB.prepare("INSERT INTO meta (k, v) VALUES ('app_keys', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(JSON.stringify([...list, mine].slice(-5))).run();
  return c.json({});
});
app.get('/api/admin/orders', async (c) => {
  const { status, from, to } = c.req.query(), when = [], v = [];
  if (status) { when.push('status = ?'); v.push(status); }
  if (from) { when.push('created_at >= ? AND created_at < ?'); v.push(from, to); }
  return c.json((await c.env.DB.prepare(`SELECT * FROM orders ${when.length ? 'WHERE ' + when.join(' AND ') : ''} ORDER BY created_at DESC LIMIT ${from ? 1000 : 100}`).bind(...v).all()).results);
});
app.get('/api/admin/counts', async (c) => {
  const n = { pending: 0, done: 0, rejected: 0 };
  for (const r of (await c.env.DB.prepare('SELECT status, count(*) n FROM orders GROUP BY status').all()).results) n[r.status] = r.n;
  return c.json(n);
});
app.post('/api/admin/orders/:id/:what{done|rejected}', async (c) => {
  const v = await input(c), { id, what } = c.req.param(), note = text(v.note ?? '', 300) || null, db = c.env.DB;
  const o = await db.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first();
  // Withdrawal codes run out, so an ATM order can be given a new one after it is done
  const atm = what === 'done' && o?.direction === 'MMK_THB' && o.receive_method === 'ATM';
  if (!o || o.status !== 'pending' && !(atm && o.status === 'done')) fail(409, 'settled');
  const pay = atm ? JSON.stringify({ bank: text(v.atm?.bank ?? '', 40), phone: text(v.atm?.phone, 20, 9), code: text(v.atm?.code, 12, 4) }) : null;
  const slips = what === 'done' ? photos(v, atm ? 0 : 1) : [], files = slips.map((p) => `${o.order_no}-${rnd()}.${p.ext}`), path = files.join() || o.payout_slip_path;
  const drop = (names) => db.prepare("DELETE FROM files WHERE kind = 'payouts' AND name IN (SELECT value FROM json_each(?))").bind(JSON.stringify(names)).run();
  if (files.length) await db.batch(slips.map((p, i) => keep(c, 'payouts', files[i], p)));
  const r = await db.prepare("UPDATE orders SET status = ?, note = ?, payout_slip_path = ?, atm = ?, done_at = ? WHERE id = ? AND status = ?").bind(what, note, path, pay, new Date().toISOString(), id, o.status).run();
  if (!r.meta.changes) { await drop(files); fail(409, 'settled'); }
  if (o.payout_slip_path && o.payout_slip_path !== path) await drop(o.payout_slip_path.split(','));
  c.executionCtx.waitUntil(hub(c).push({ type: 'user', now: { order_no: o.order_no, direction: o.direction, send_amount: o.send_amount, receive_amount: o.receive_amount, status: what } }));
  return c.json({});
});
app.post('/api/admin/rates', async (c) => {
  const v = await input(c), old = await rates(c), now = new Date().toISOString(), db = c.env.DB;
  const n = { give_rate: num(v.give_rate, .01, 1e7), take_rate: num(v.take_rate, .01, 1e7), border_rate: num(v.border_rate, 0, 1e7), min_mmk: num(v.min_mmk, 0, 1e9),
    pay_thb: text(v.pay_thb, 1000), pay_mmk: text(v.pay_mmk, 1000), rules: text(v.rules, 3000) || null, updated_at: now };
  const moved = !old || ['give_rate', 'take_rate'].some((k) => n[k] !== old[k]);
  n.rate_updated_at = moved || n.border_rate !== old.border_rate ? now : old.rate_updated_at;
  const cols = Object.keys(n);
  await db.prepare(`INSERT INTO rates (id, ${cols}) VALUES (1, ${cols.map(() => '?')}) ON CONFLICT (id) DO UPDATE SET ${cols.map((k) => `${k} = excluded.${k}`)}`).bind(...Object.values(n)).run();
  c.executionCtx.waitUntil((async () => { await hub(c).rates(); if (v.notify === true && old && moved) await hub(c).push({ type: 'rate', now: n, old }); })());
  return c.json(await rates(c));
});
app.post('/api/admin/qr/:k{thb|mmk}', async (c) => {
  const k = 'qr_' + c.req.param('k'), p = photo((await input(c)).photo), name = `${c.req.param('k')}-${rnd()}.${p.ext}`, old = await rates(c), db = c.env.DB;
  if (!old) fail(503, 'norate');
  await db.batch([keep(c, 'qr', name, p), db.prepare(`UPDATE rates SET ${k} = ?, updated_at = ? WHERE id = 1`).bind(name, new Date().toISOString()), db.prepare("DELETE FROM files WHERE kind = 'qr' AND name = ?").bind(old[k] || '')]);
  c.executionCtx.waitUntil(hub(c).rates());
  return c.json(await rates(c));
});
app.get('/', (c) => c.env.ASSETS.fetch(new URL('/index.html', c.req.url)));
app.get('/admin', (c) => c.redirect('/admin.html'));
app.all('/api/*', () => fail(404, 'none'));
app.notFound((c) => c.env.ASSETS.fetch(c.req.raw));
export default app;
