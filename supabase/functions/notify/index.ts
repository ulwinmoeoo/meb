// Web Push ပို့ပေးတဲ့ function။ Database ရဲ့ trigger (call_notify) ကပဲ ခေါ်တယ်။
// သော့နဲ့ လျှို့ဝှက်စာသားက push_keys table ထဲမှာ ရှိတယ်၊ service role ကပဲ ဖတ်လို့ရတယ်။
import { allowed, newKeys, send } from './push.js';

const URL_ = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const rest = (path: string, init: RequestInit = {}) =>
  fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...init.headers } });
const rows = async (path: string, init?: RequestInit) => {
  const r = await rest(path, init);
  if (!r.ok) throw new Error(`${path.split('?')[0]} ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
};

type Sub = { id: string; lang: string; endpoint: string; p256dh: string; auth: string };
type Keys = { public_key: string | null; private_jwk: JsonWebKey | null; hook_secret: string };
type Row = Record<string, string | number | null>;
const fmt = (n: unknown) => Number(n).toLocaleString('en', { maximumFractionDigits: 2 });

const WORDS: Record<string, Record<string, string>> = {
  my: { rate: 'Rate ပြောင်းသွားပါပြီ', give: 'ဘတ်ပေးရင်', take: 'ဘတ်ပြန်ယူရင်', done: 'ငွေလွှဲပြီးပါပြီ', rejected: 'Order ပယ်ချခံရသည်', order: 'Order အသစ်' },
  en: { rate: 'Rates have changed', give: 'You give THB', take: 'You take THB', done: 'Your transfer is complete', rejected: 'Your order was rejected', order: 'New order' },
  th: { rate: 'เรทเปลี่ยนแล้ว', give: 'เมื่อคุณให้บาท', take: 'เมื่อคุณรับบาท', done: 'โอนเงินเรียบร้อยแล้ว', rejected: 'ออเดอร์ถูกปฏิเสธ', order: 'ออเดอร์ใหม่' },
  zh: { rate: '汇率已更新', give: '您付泰铢时', take: '您收泰铢时', done: '汇款已完成', rejected: '订单被拒绝', order: '新订单' },
};
const change = (a: unknown, b: unknown) => (Number(a) === Number(b) ? fmt(b) : `${fmt(a)} → ${fmt(b)}`);

function message(type: string, n: Row, o: Row | null) {
  const money = () => { const [a, b] = n.direction === 'THB_MMK' ? ['THB', 'MMK'] : ['MMK', 'THB']; return `${n.order_no} · ${fmt(n.send_amount)} ${a} → ${fmt(n.receive_amount)} ${b}`; };
  if (type === 'RATE') return { who: 'role=eq.rate', topic: 'rate', make: (w: Record<string, string>) => ({ title: w.rate, body: `${w.give}: ${change(o?.give_rate, n.give_rate)}\n${w.take}: ${change(o?.take_rate, n.take_rate)}`, tag: 'rate', url: './' }) };
  if (type === 'INSERT') return { who: 'role=eq.admin', topic: '', make: (w: Record<string, string>) => ({ title: w.order, body: money(), tag: n.id, url: './admin.html' }) };
  if (type === 'UPDATE' && (n.status === 'done' || n.status === 'rejected'))
    return { who: `role=eq.user&order_no=eq.${encodeURIComponent(String(n.order_no))}`, topic: '', make: (w: Record<string, string>) => ({ title: w[String(n.status)], body: money(), tag: n.order_no, url: './' }) };
  return null;
}

async function deliver(m: NonNullable<ReturnType<typeof message>>, keys: Keys) {
  const count: Record<string, number> = {};
  const gone: string[] = [];
  for (let from = 0; ; from += 500) {
    const subs: Sub[] = await rows(`push_subs?${m.who}&select=id,lang,endpoint,p256dh,auth&order=id&limit=500&offset=${from}`);
    for (let i = 0; i < subs.length; i += 50)
      await Promise.all(subs.slice(i, i + 50).map(async (s) => {
        let status = 0;
        try {
          if (allowed(s.endpoint)) status = await send(s, JSON.stringify(m.make(WORDS[s.lang] ?? WORDS.my)), keys, m.topic);
        } catch (e) { console.warn('push', String(e).slice(0, 200)); }
        count[status] = (count[status] ?? 0) + 1;
        // 404 နဲ့ 410 = ဖုန်းက အသိပေးချက်ကို ပိတ်လိုက်ပြီ
        if (status === 404 || status === 410) gone.push(s.id);
      }));
    if (subs.length < 500) break;
  }
  for (let i = 0; i < gone.length; i += 100) await rows(`push_subs?id=in.(${gone.slice(i, i + 100).join(',')})`, { method: 'DELETE' });
  console.info('sent', JSON.stringify(count));
  return count;
}

Deno.serve(async (req) => {
  const [keys]: Keys[] = await rows('push_keys?id=eq.1&select=public_key,private_jwk,hook_secret');
  if (!keys || req.headers.get('x-webhook-secret') !== keys.hook_secret) return new Response('no', { status: 401 });
  const { type, record, old_record } = await req.json();
  if (type === 'SETUP') {
    // သော့ကို ဒီထဲမှာပဲ ထုတ်တယ်၊ private ပိုင်းက ဘယ်တော့မှ အပြင်မထွက်ဘူး
    if (!keys.public_key) await rows('push_keys?id=eq.1&public_key=is.null', { method: 'PATCH', body: JSON.stringify(await newKeys()) });
    const [k] = await rows('push_keys?id=eq.1&select=public_key');
    return Response.json(k);
  }
  const m = message(type, record ?? {}, old_record ?? null);
  if (!m || !keys.private_jwk) return Response.json({ skipped: true });
  // Database က ၅ စက္ကန့်ပဲ စောင့်တာမို့ ချက်ချင်းပြန်ဖြေပြီး နောက်ကွယ်မှာ ဆက်ပို့တယ်
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime.waitUntil(deliver(m, keys).catch((e) => console.error('deliver', String(e).slice(0, 300))));
  return new Response(null, { status: 202 });
});
