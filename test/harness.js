// Runs the real Worker and database locally, with a stand-in for Google's sign-in keys.
import { Miniflare, Response as MFResponse } from 'miniflare';
import { build } from 'esbuild';
import { readFileSync, readdirSync } from 'node:fs';
import { webcrypto as c } from 'node:crypto';
export const PROJECT = 'demo-dashit';
const root = new URL('..', import.meta.url).pathname, alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const b64 = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
export async function start(opts = {}) {
  const pair = await c.subtle.generateKey({ ...alg, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']);
  const jwk = { ...await c.subtle.exportKey('jwk', pair.publicKey), kid: 'k1' };
  const out = await build({ entryPoints: [root + 'server/worker.js'], bundle: true, format: 'esm', write: false, plugins: [{ name: 'cfg', setup(b) { b.onLoad({ filter: /public\/config\.js$/ }, () => ({ contents: `export const firebaseConfig={projectId:'${PROJECT}'}` })); } }] });
  const mf = new Miniflare({ ...opts, modules: true, script: out.outputFiles[0].text, compatibilityDate: '2026-08-01', d1Databases: { DB: 'db' }, bindings: { ADMIN_EMAILS: 'boss@x.test' }, outboundService: () => MFResponse.json({ keys: [jwk] }) });
  const db = await mf.getD1Database('DB');
  for (const f of readdirSync(root + 'migrations').sort()) for (const q of readFileSync(root + 'migrations/' + f, 'utf8').replace(/^--.*$/gm, '').split(';')) if (q.trim()) await db.prepare(q.replace(/\n/g, ' ')).run();
  const token = async (uid, over = {}, head = {}) => { const now = Math.floor(Date.now() / 1000), p = b64({ alg: 'RS256', kid: 'k1', ...head }) + '.' + b64({ sub: uid, aud: PROJECT, iss: 'https://securetoken.google.com/' + PROJECT, iat: now, auth_time: now, exp: now + 3600, email: uid + '@x.test', email_verified: true, ...over }); return p + '.' + Buffer.from(await c.subtle.sign(alg, pair.privateKey, Buffer.from(p))).toString('base64url'); };
  const call = async (uid, path, body, tok) => { const r = await mf.dispatchFetch('http://localhost/api/' + path, { method: body ? 'POST' : 'GET', headers: uid || tok ? { Authorization: 'Bearer ' + (tok || await token(uid)) } : {}, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  return { mf, db, token, call, stop: () => mf.dispose() };
}
