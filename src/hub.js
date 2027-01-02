// One object for the whole site: tells open pages about new rates at once, and sends the push messages.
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
function message({ type, now: n, old: o }, w) {
  if (type === 'rate') return { title: w.rate, body: `${w.give}: ${change(o.give_rate, n.give_rate)}\n${w.take}: ${change(o.take_rate, n.take_rate)}`, tag: 'rate', url: './' };
  const [a, b] = n.direction === 'THB_MMK' ? ['THB', 'MMK'] : ['MMK', 'THB'], body = `${n.order_no} · ${fmt(n.send_amount)} ${a} → ${fmt(n.receive_amount)} ${b}`;
  return type === 'admin' ? { title: w.order, body, tag: n.id, url: './admin.html' } : { title: w[n.status], body, tag: n.order_no, url: './' };
}

export async function pushKeys(db) {
  const read = () => db.prepare("SELECT v FROM meta WHERE k = 'push'").first('v');
  let v = await read();
  if (!v) { await db.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('push', ?)").bind(JSON.stringify(await newKeys())).run(); v = await read(); }
  return JSON.parse(v);
}

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS jobs (id INTEGER PRIMARY KEY, job TEXT NOT NULL, after INTEGER NOT NULL DEFAULT 0)');
  }
  fetch() {
    const [theirs, ours] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ours);
    return new Response(null, { status: 101, webSocket: theirs });
  }
  webSocketClose(ws) { try { ws.close(); } catch { /* already closed */ } }
  /** job: { type: 'rate' | 'admin' | 'user', now, old } */
  async push(job) {
    this.ctx.storage.sql.exec('INSERT INTO jobs (job) VALUES (?)', JSON.stringify(job));
    await this.ctx.storage.setAlarm(Date.now());
  }
  rates() { for (const ws of this.ctx.getWebSockets()) try { ws.send('rates'); } catch { /* gone */ } }
  async alarm() {
    const sql = this.ctx.storage.sql, [row] = sql.exec('SELECT * FROM jobs ORDER BY id LIMIT 1').toArray();
    if (!row) return;
    const job = JSON.parse(row.job), db = this.env.DB;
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
