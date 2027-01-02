import { HTTPException } from 'hono/http-exception';

/** Stops with a short code; the pages turn it into words. */
export const fail = (status, code) => { throw new HTTPException(status, { message: code }); };
export const b64 = (b) => Buffer.from(b).toString('base64url');
export const un64 = (s) => { if (typeof s !== 'string') fail(400, 'bad'); return new Uint8Array(Buffer.from(s, 'base64url')); };
export const token = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export const hash = async (s) => b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
export async function input(c) {
  const v = await c.req.json().catch(() => null);
  return v && typeof v === 'object' && !Array.isArray(v) ? v : fail(400, 'bad');
}
/** Who is asking. One IPv6 customer owns a whole /64, so the rest of the address is ignored. */
export function from(c) {
  const ip = c.req.header('cf-connecting-ip') || '';
  if (!ip.includes(':')) return ip;
  const [a, b] = ip.split('::'), head = a ? a.split(':') : [], tail = b ? b.split(':') : [];
  return (b === undefined ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail]).slice(0, 4).join(':');
}
/** A quick lid per address and minute that costs no database write; the counts are approximate. */
export async function lid(c, name) {
  if (!(await c.env[name].limit({ key: from(c) })).success) fail(429, 'many');
}
/** At most n tries in some minutes, per address, or for everyone together. */
export async function take(c, name, n, minutes, all) {
  const now = Date.now(), k = all ? name : `${name}:${from(c)}`;
  const r = await c.env.DB.prepare(`INSERT INTO hits (k, n, until) VALUES (?1, 1, ?2)
    ON CONFLICT (k) DO UPDATE SET n = CASE WHEN until < ?3 THEN 1 ELSE n + 1 END, until = CASE WHEN until < ?3 THEN ?2 ELSE until END RETURNING n`)
    .bind(k, now + minutes * 6e4, now).first();
  if (r.n > n) fail(429, 'many');
  if (Math.random() < .02) await c.env.DB.prepare('DELETE FROM hits WHERE until < ?').bind(now).run();
}
/** Asks Cloudflare whether the page's "are you human" box was passed. A token works once, for 5 minutes. Without an answer nobody gets through. */
export async function human(c, t) {
  if (typeof t !== 'string' || !t || t.length > 2048) fail(403, 'human');
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ secret: c.env.TURNSTILE_SECRET, response: t, remoteip: c.req.header('cf-connecting-ip') }),
  }).then((x) => x.json()).catch((e) => ({ 'error-codes': [String(e).slice(0, 100)] }));
  if (r.success !== true) { console.warn('human', JSON.stringify(r['error-codes'])); fail(403, 'human'); }
}
/** Only text that fits the pattern: a list like ["x"] would pass a bare test(). */
export const fits = (re, v) => typeof v === 'string' && re.test(v);
/** A photo the page sends as base64: real JPEG, PNG or WebP only. The pages shrink photos to about 120 KB (400 KB for the owner's payment QR), so bigger ones are not from them. */
export function photo(s) {
  if (typeof s !== 'string' || s.length > 1_200_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) fail(400, 'photo');
  const h = Buffer.from(s.slice(0, 16), 'base64').toString('latin1');
  const ext = h.startsWith('\xff\xd8\xff') ? 'jpg' : h.startsWith('\x89PNG') ? 'png' : h.startsWith('RIFF') && h.slice(8, 12) === 'WEBP' ? 'webp' : fail(400, 'photo');
  return { ext, type: ext === 'jpg' ? 'image/jpeg' : 'image/' + ext, data: s };
}
/** The slips of one payment: a bank's limit can split it over several transfers. Older pages send one as `slip`. */
export function photos(v, min) {
  const a = Array.isArray(v.slips) ? v.slips : v.slip ? [v.slip] : [];
  return a.length >= min && a.length <= 10 ? a.map(photo) : fail(400, 'photo');
}
