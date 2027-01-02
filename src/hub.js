// One object for the whole site: tells open pages about new rates at once, and sends the push messages.
// It also deletes old photos every hour; the account has no cron trigger left for that (Free plan: 5).
// Free plan: at most 50 outside requests per run, so messages go in groups of 40, one alarm each.
import { DurableObject } from 'cloudflare:workers';
import { newKeys, send } from './push.js';

const fmt = (n) => Number(n).toLocaleString('en', { maximumFractionDigits: 2 });
const WORDS = {
  my: { rate: 'Rate ပြောင်းသွားပါပြီ', give: 'ဘတ်ပေးရင်', take: 'ဘတ်ပြန်ယူရင်', done: 'ငွေလွှဲပြီးပါပြီ', rejected: 'Order ပယ်ချခံရသည်', order: 'Order အသစ်' },
  en: { rate: 'Rates have changed', give: 'You give THB', take: 'You take THB', done: 'Your transfer is complete', rejected: 'Your order was rejected', order: 'New order' },
  th: { rate: 'เรทเปลี่ยนแล้ว', give: 'เมื่อคุณให้บาท', take: 'เมื่อคุณรับบาท', done: 'โอนเงินเรียบร้อยแล้ว', rejected: 'ออเดอร์ถูกปฏิเสธ', order: 'ออเดอร์ใหม่' },
  zh: { rate: '汇率已更新', give: '您付泰铢时', take: '您收泰铢时', done: '汇款已完成', rejected: '订单被拒绝', order: '新订单' },
};
const change = (a, b) => (Number(a) === Number(b) ? fmt(b) : `${fmt(a)} → ${fmt(b)}`);
// The Admin app (android/) knows a new order by its `order:` tag and shows it on its loud channel
function message({ type, now: n, old: o }, w) {
  if (type === 'rate') return { title: w.rate, body: `${w.give}: ${change(o.give_rate, n.give_rate)}\n${w.take}: ${change(o.take_rate, n.take_rate)}`, tag: 'rate', url: './' };
  const [a, b] = n.direction === 'THB_MMK' ? ['THB', 'MMK'] : ['MMK', 'THB'], body = `${n.order_no} · ${fmt(n.send_amount)} ${a} → ${fmt(n.receive_amount)} ${b}`;
  return type === 'admin' ? { title: w.order, body, tag: `order:${n.id}`, url: './admin.html', ring: true } : { title: w[n.status], body, tag: n.order_no, url: './' };
}

export async function pushKeys(db) {
  const read = () => db.prepare("SELECT v FROM meta WHERE k = 'push'").first('v');
  let v = await read();
  if (!v) { await db.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('push', ?)").bind(JSON.stringify(await newKeys())).run(); v = await read(); }
  return JSON.parse(v);
}

const HOUR = 36e5, KEEP_DAYS = 7;
// A new order the owner has not settled is announced again every 30 seconds, 10 times
const AGAIN = 3e4, TIMES = 10;
/** Photos of orders settled more than 7 days ago. The order itself stays; waiting orders and the payment QRs are never touched. */
export async function clean(db) {
  const { results: old } = await db.prepare(`SELECT id, slip_path, recv_qr_path, payout_slip_path FROM orders WHERE done_at < ?
    AND (slip_path IS NOT NULL OR recv_qr_path IS NOT NULL OR payout_slip_path IS NOT NULL) LIMIT 500`).bind(new Date(Date.now() - KEEP_DAYS * 24 * HOUR).toISOString()).all();
  if (!old.length) return;
  const all = (...cols) => JSON.stringify(old.flatMap((o) => cols.flatMap((k) => (o[k] ? o[k].split(',') : []))));
  const drop = (kind, list) => db.prepare('DELETE FROM files WHERE kind = ? AND name IN (SELECT value FROM json_each(?))').bind(kind, list);
  // One transaction: a photo and the order's note of it go together
  await db.batch([drop('slips', all('slip_path', 'recv_qr_path')), drop('payouts', all('payout_slip_path')),
    db.prepare('UPDATE orders SET slip_path = NULL, recv_qr_path = NULL, payout_slip_path = NULL WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(old.map((o) => o.id)))]);
  console.info('cleaned', old.length);
}

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS jobs (id INTEGER PRIMARY KEY, job TEXT NOT NULL, after INTEGER NOT NULL DEFAULT 0)');
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS rings (id TEXT PRIMARY KEY, now TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL)');
    // Starts the hourly cleaning the first time, and again if it ever stopped
    ctx.blockConcurrencyWhile(async () => { if (await ctx.storage.getAlarm() === null) await ctx.storage.setAlarm(Date.now() + 1000); });
  }
  fetch(req) {
    const [theirs, ours] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ours, [req.headers.get('x-line') === 'app' ? 'app' : 'page']);
    return new Response(null, { status: 101, webSocket: theirs });
  }
  webSocketClose(ws) { try { ws.close(); } catch { /* already closed */ } }
  /** job: { type: 'rate' | 'admin' | 'user', now, old } */
  async push(job) {
    this.ctx.storage.sql.exec('INSERT INTO jobs (job) VALUES (?)', JSON.stringify(job));
    if (job.type === 'admin') this.ctx.storage.sql.exec('INSERT OR IGNORE INTO rings (id, now, at) VALUES (?, ?, ?)', job.now.id, JSON.stringify(job.now), Date.now() + AGAIN);
    await this.ctx.storage.setAlarm(Date.now());
  }
  tell(who, what) { const all = this.ctx.getWebSockets(who); for (const ws of all) try { ws.send(what); } catch { /* gone */ } return all.length; }
  rates() { this.tell('page', 'rates'); }
  async alarm() {
    const due = await this.ctx.storage.get('clean') ?? 0;
    if (due <= Date.now()) {
      await this.ctx.storage.put('clean', Date.now() + HOUR);
      await clean(this.env.DB).catch((e) => console.error('clean', String(e)));
    }
    await this.again().catch((e) => console.error('again', String(e)));
    const ring = this.ctx.storage.sql.exec('SELECT min(at) at FROM rings').one().at ?? Infinity;
    // Set before the messages go out, so a failure there can't stop the cleaning
    await this.ctx.storage.setAlarm(Math.max(Date.now(), Math.min(ring, await this.ctx.storage.get('clean'))));
    await this.messages();
  }
  /** Puts the announcements that are due again in line, and drops those of settled orders. */
  async again() {
    const sql = this.ctx.storage.sql, due = sql.exec('SELECT * FROM rings WHERE at <= ?', Date.now()).toArray();
    if (!due.length) return;
    // Moved on first: when the database fails, one announcement is missed and nothing loops
    for (const r of due) {
      if (r.n + 1 >= TIMES) sql.exec('DELETE FROM rings WHERE id = ?', r.id);
      else sql.exec('UPDATE rings SET n = n + 1, at = ? WHERE id = ?', Date.now() + AGAIN, r.id);
    }
    const { results } = await this.env.DB.prepare("SELECT id FROM orders WHERE status = 'pending' AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(due.map((r) => r.id))).all();
    const open = new Set(results.map((x) => x.id));
    for (const r of due) {
      if (open.has(r.id)) sql.exec('INSERT INTO jobs (job) VALUES (?)', JSON.stringify({ type: 'admin', now: JSON.parse(r.now) }));
      else sql.exec('DELETE FROM rings WHERE id = ?', r.id);
    }
  }
  async messages() {
    const sql = this.ctx.storage.sql, [row] = sql.exec('SELECT * FROM jobs ORDER BY id LIMIT 1').toArray();
    if (!row) return;
    const job = JSON.parse(row.job), db = this.env.DB;
    if (job.type === 'admin' && !row.after) console.info('rang', this.tell('app', `order ${job.now.id}`));
    const { results } = await db.prepare('SELECT * FROM push_subs WHERE role = ? AND order_no = ? AND id > ? ORDER BY id LIMIT 40')
      .bind(job.type, job.type === 'user' ? job.now.order_no : '', row.after).all();
    // Moved on before sending: a failure can drop a message, never repeat one.
    if (results.length < 40) sql.exec('DELETE FROM jobs WHERE id = ?', row.id);
    else sql.exec('UPDATE jobs SET after = ? WHERE id = ?', results.at(-1).id, row.id);
    if (sql.exec('SELECT 1 FROM jobs LIMIT 1').toArray().length) await this.ctx.storage.setAlarm(Date.now() + 200);
    if (!results.length) return;
    const keys = await pushKeys(db), gone = [], count = {};
    await Promise.all(results.map(async (s) => {
      const status = await send(s, JSON.stringify(message(job, WORDS[s.lang] || WORDS.my)), keys, job.type === 'rate' ? 'rate' : '').catch((e) => { console.warn('push', String(e).slice(0, 200)); return 0; });
      count[status] = (count[status] || 0) + 1;
      if (status === 404 || status === 410) gone.push(s.id);
    }));
    console.info('sent', job.type, JSON.stringify(count));
    if (gone.length) await db.prepare('DELETE FROM push_subs WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(gone)).run();
  }
}
