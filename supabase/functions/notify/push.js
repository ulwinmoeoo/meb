// Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID) ကို WebCrypto နဲ့ပဲ ရေးထားတယ်။
const te = new TextEncoder();
const un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const join = (...a) => { const r = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { r.set(x, i); i += x.length; } return r; };
const EC = { name: 'ECDH', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', namedCurve: 'P-256' };

// လူတိုင်း စာရင်းသွင်းလို့ရတာမို့ browser တွေရဲ့ push server အစစ်ကိုပဲ ပို့တယ်
export function allowed(endpoint) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && /^(fcm\.googleapis\.com|web\.push\.apple\.com|[\w.-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com)$/.test(u.hostname);
  } catch { return false; }
}

export async function newKeys() {
  const k = await crypto.subtle.generateKey(SIG, true, ['sign', 'verify']);
  return { public_key: b64(await crypto.subtle.exportKey('raw', k.publicKey)), private_jwk: await crypto.subtle.exportKey('jwk', k.privateKey) };
}

async function hkdf(salt, ikm, info, bytes) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, bytes * 8));
}

export async function seal(sub, text) {
  const theirs = un64(sub.p256dh), me = await crypto.subtle.generateKey(EC, true, ['deriveBits']);
  const mine = new Uint8Array(await crypto.subtle.exportKey('raw', me.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, EC, false, []) }, me.privateKey, 256));
  const ikm = await hkdf(un64(sub.auth), shared, join(te.encode('WebPush: info\0'), theirs, mine), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(te.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, body);
}

export async function vapid(endpoint, keys) {
  const part = (o) => b64(te.encode(JSON.stringify(o)));
  const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://ulwinmoeoo.github.io/meb/' })}`;
  const key = await crypto.subtle.importKey('jwk', keys.private_jwk, SIG, false, ['sign']);
  return `vapid t=${text}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(text)))}, k=${keys.public_key}`;
}

export async function send(sub, text, keys, topic) {
  const headers = { Authorization: await vapid(sub.endpoint, keys), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '43200', Urgency: 'high' };
  if (topic) headers.Topic = topic;
  const r = await fetch(sub.endpoint, { method: 'POST', headers, body: await seal(sub, text), redirect: 'manual', signal: AbortSignal.timeout(10000) });
  if (r.status >= 400) console.warn('push', new URL(sub.endpoint).hostname, r.status, (await r.text()).slice(0, 150)); else await r.body?.cancel();
  return r.status;
}
