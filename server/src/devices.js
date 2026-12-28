/* Signed-in devices: what to call one, and how it proves that a sign-in key is its own. */
const enc = new TextEncoder();
const NONCE_MS = 20 * 60000;

/* A plain name from the browser's own description. Only a label: a browser can say anything. */
export function deviceName(ua) {
  const s = String(ua || '');
  const app = [[/Telegram/, 'Telegram'], [/Instagram/, 'Instagram'], [/YaBrowser/, 'Yandex Browser'], [/Edg(e|A|iOS)?\//, 'Edge'],
    [/OPR\/|OPiOS|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox|FxiOS/, 'Firefox'],
    [/Chrome|CriOS/, 'Chrome'], [/Version\/.*Safari/, 'Safari']].find(([re]) => re.test(s));
  const on = [[/iPhone|iPod/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, /Mobile/.test(s) ? 'Android phone' : 'Android tablet'],
    [/Windows/, 'Windows'], [/CrOS/, 'Chromebook'], [/Macintosh/, 'Mac'], [/Linux/, 'Linux']].find(([re]) => re.test(s));
  if (!app && !on) return 'Unknown device';
  return app && on ? app[1] + ' on ' + on[1] : (app || on)[1];
}

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const text = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const publicKey = (pub) => crypto.subtle.importKey('raw', bytes(pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);

export async function goodPublicKey(pub) {
  if (typeof pub !== 'string' || !/^[\w-]{87}$/.test(pub)) return false;
  try { await publicKey(pub); return true; } catch { return false; }
}

export function newNonceKey() { return text(crypto.getRandomValues(new Uint8Array(32))); }
const nonceKey = (secret) => crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

/* The time, sealed by the server. A device signs it, so code that runs in the page for a moment
   cannot sign ahead for the coming days, and a wrong clock on the device does not matter. */
export async function makeNonce(secret, now = Date.now()) {
  const at = String(now);
  return at + '-' + text(await crypto.subtle.sign('HMAC', await nonceKey(secret), enc.encode(at)));
}
async function freshNonce(secret, nonce, now) {
  const m = /^(\d{1,15})-([\w-]{43})$/.exec(nonce);
  if (!m || Number(m[1]) > now || now - Number(m[1]) > NONCE_MS) return false;
  return crypto.subtle.verify('HMAC', await nonceKey(secret), bytes(m[2]), enc.encode(m[1]));
}
export async function proven(secret, pub, token, nonce, sig, now = Date.now()) {
  if (!nonce || !/^[\w-]{86}$/.test(sig || '')) return false;
  try {
    return await freshNonce(secret, nonce, now) &&
      await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await publicKey(pub), bytes(sig), enc.encode('bmu:' + nonce + ':' + token));
  } catch { return false; }
}
