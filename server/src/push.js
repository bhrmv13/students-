/* Web Push: how a phone gets a notification while the portal is closed. The browser's own push
   service (Google, Apple, Mozilla, Microsoft) carries it, but cannot read it: the text is encrypted
   for one device (RFC 8291) and the sender is proven with a signature (RFC 8292). */
const enc = new TextEncoder();
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

const cat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
export const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64url = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/* Only real push services: the server must not be talked into calling any other address.
   testOrigin is for the tests and is never set on Cloudflare. */
export function goodSubscription(sub, testOrigin) {
  try {
    const url = new URL(sub.endpoint);
    const known = url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((h) => h.test(url.hostname));
    if (!known && !(testOrigin && url.origin === testOrigin)) return null;
    if (url.href.length > 1000) return null;
    const p256dh = unb64url(sub.keys.p256dh), auth = unb64url(sub.keys.auth);
    if (p256dh.length !== 65 || p256dh[0] !== 4 || auth.length !== 16) return null;
    return { endpoint: url.href, p256dh: b64url(p256dh), auth: b64url(auth) };
  } catch { return null; }
}

const EC = { name: 'ECDH', namedCurve: 'P-256' };
async function hkdf(salt, secret, info, length) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}
/* fixed: the salt and key pair, only so that a test can compare with the RFC's example */
export async function encrypt(text, sub, fixed = {}) {
  const theirs = unb64url(sub.p256dh);
  const pair = fixed.pair || await crypto.subtle.generateKey(EC, true, ['deriveBits']);
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, EC, false, []) }, pair.privateKey, 256));
  const secret = await hkdf(unb64url(sub.auth), shared, cat(enc.encode('WebPush: info\0'), theirs, ours), 32);
  const salt = fixed.salt || crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, secret, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, secret, enc.encode('Content-Encoding: nonce\0'), 12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, cat(enc.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, sealed);
}

const SIGN = { name: 'ECDSA', namedCurve: 'P-256' };
export async function newPushKey() {
  const pair = await crypto.subtle.generateKey(SIGN, true, ['sign']);
  return { pub: b64url(await crypto.subtle.exportKey('raw', pair.publicKey)), jwk: await crypto.subtle.exportKey('jwk', pair.privateKey) };
}
async function proof(endpoint, key, contact) {
  const part = (o) => b64url(enc.encode(JSON.stringify(o)));
  const head = part({ typ: 'JWT', alg: 'ES256' }) + '.' +
    part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contact });
  const priv = await crypto.subtle.importKey('jwk', key.jwk, SIGN, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, enc.encode(head));
  return 'vapid t=' + head + '.' + b64url(sig) + ', k=' + key.pub;
}
/* 'sent', 'gone' when the device no longer wants it, 'later' when it is worth another try, or 'failed' */
export async function sendPush(sub, text, key, contact, urgency = 'normal') {
  try {
    const res = await fetch(sub.endpoint, {
      method: 'POST', redirect: 'manual', body: await encrypt(text, sub), signal: AbortSignal.timeout(8000),
      headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '43200',
        Urgency: urgency, Authorization: await proof(sub.endpoint, key, contact) },
    });
    await res.body?.cancel();
    if (res.ok) return 'sent';
    if (res.status === 404 || res.status === 410) return 'gone';
    return res.status === 429 || res.status >= 500 ? 'later' : 'failed';
  } catch { return 'later'; }
}
