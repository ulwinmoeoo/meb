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
/** At most n tries in some minutes, per address, or for everyone together. */
export async function take(c, name, n, minutes, all) {
  const now = Date.now(), k = all ? name : `${name}:${c.req.header('cf-connecting-ip') || ''}`;
  const r = await c.env.DB.prepare(`INSERT INTO hits (k, n, until) VALUES (?1, 1, ?2)
    ON CONFLICT (k) DO UPDATE SET n = CASE WHEN until < ?3 THEN 1 ELSE n + 1 END, until = CASE WHEN until < ?3 THEN ?2 ELSE until END RETURNING n`)
    .bind(k, now + minutes * 6e4, now).first();
  if (r.n > n) fail(429, 'many');
  if (Math.random() < .02) await c.env.DB.prepare('DELETE FROM hits WHERE until < ?').bind(now).run();
}
/** A photo the page sends as base64: real JPEG, PNG or WebP only, small enough for one database row. */
export function photo(s) {
  if (typeof s !== 'string' || s.length > 1_900_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) fail(400, 'photo');
  const h = Buffer.from(s.slice(0, 16), 'base64').toString('latin1');
  const ext = h.startsWith('\xff\xd8\xff') ? 'jpg' : h.startsWith('\x89PNG') ? 'png' : h.startsWith('RIFF') && h.slice(8, 12) === 'WEBP' ? 'webp' : fail(400, 'photo');
  return { ext, type: ext === 'jpg' ? 'image/jpeg' : 'image/' + ext, data: s };
}
