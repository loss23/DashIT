// Checks a Firebase sign-in token: signature, project, issuer and expiry.
const JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let keys = { at: 0, map: {} }; // Google's public keys, the same for every request
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const json = s => JSON.parse(new TextDecoder().decode(bytes(s)));

async function keyFor(kid) {
  const age = Date.now() - keys.at;
  if (age > 3600e3 || (!keys.map[kid] && age > 60e3)) {
    const r = await fetch(JWKS);
    if (!r.ok) throw new Error('Could not load sign-in keys');
    keys = { at: Date.now(), map: Object.fromEntries((await r.json()).keys.map(k => [k.kid, k])) };
  }
  const k = keys.map[kid];
  return k && crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
}

export async function verify(token, projectId) {
  if (!projectId || !token) return null;
  const [h, p, s, extra] = token.split('.');
  if (!s || extra !== undefined) return null;
  let head, c;
  try { head = json(h); c = json(p); } catch { return null; }
  if (head.alg !== 'RS256' || !head.kid) return null;
  const key = await keyFor(head.kid);
  if (!key) return null;
  let ok = false;
  try { ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(s), new TextEncoder().encode(h + '.' + p)); } catch { return null; }
  const now = Date.now() / 1000;
  if (!ok || c.aud !== projectId || c.iss !== 'https://securetoken.google.com/' + projectId) return null;
  if (!(c.exp > now) || !(c.iat <= now + 60) || !(c.auth_time <= now + 60) || typeof c.sub !== 'string' || !c.sub) return null;
  return { uid: c.sub, email: c.email || '', verified: c.email_verified === true };
}
