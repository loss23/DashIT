import { firebaseConfig } from '../public/config.js';
import { CATS, SERVICES, WHEN, ETAS } from '../public/catalog.js';
import { verify } from './auth.js';

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
const stop = (message, status = 400) => { throw new Fail(status, message); };
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
const text = (v, max, label) => { const s = typeof v === 'string' ? v.trim() : ''; if (!s && label) stop(`Enter ${label}.`); if (s.length > max) stop(`Keep ${label || 'that'} under ${max} characters.`); return s; };
const money = v => { const n = Math.round(Number(v) * 100) / 100; if (!(n >= 1 && n <= 100000)) stop('Enter a price between $1 and $100,000.'); return n; };
const DAY = 864e5, CHANGED = 'This order just changed. The latest version is shown.';

const isAdmin = (me, env) => me.verified && !!me.email && (env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).includes(me.email.toLowerCase());
const accountsOf = async (db, uid) => (await db.prepare('SELECT * FROM accounts WHERE uid = ? AND closed = 0').bind(uid).all()).results;
const PRO_SQL = `SELECT a.id, a.role, a.name, a.area, a.rate, a.skills, a.bio, a.online, a.closed, json_array_length(a.team) AS size,
  (SELECT COUNT(*) FROM orders o WHERE o.pro = a.id AND o.status = 'done') AS done,
  (SELECT COUNT(rating) FROM orders o WHERE o.pro = a.id) AS ratings,
  (SELECT AVG(rating) FROM orders o WHERE o.pro = a.id) AS avg FROM accounts a `;
// What other people may see. No email, login id or team names.
const pub = a => a.closed ? { id: a.id, role: a.role, name: 'Closed account', closed: true } : a.role === 'client' ? { id: a.id, role: a.role, name: a.name }
  : { id: a.id, role: a.role, name: a.name, area: a.area, rate: a.rate, skills: JSON.parse(a.skills), bio: a.bio, online: !!a.online, size: a.size, done: a.done, ratings: a.ratings, avg: a.avg };
const own = a => ({ ...pub(a), area: a.area, team: JSON.parse(a.team), online: !!a.online });
const listed = async db => (await db.prepare(PRO_SQL + "WHERE a.online = 1 AND a.closed = 0 AND a.role != 'client' AND a.uid NOT IN (SELECT uid FROM suspended) ORDER BY avg DESC LIMIT 200").all()).results.map(pub);

async function state(db, me, env) {
  const mine = await accountsOf(db, me.uid), ids = mine.map(a => a.id), pros = mine.filter(a => a.role !== 'client');
  const base = { user: { email: me.email, verified: me.verified, admin: isAdmin(me, env) }, people: await listed(db), orders: [] };
  if (!ids.length) return { ...base, mine: [] };
  const J = JSON.stringify(ids), P = JSON.stringify(pros.map(a => a.id)), R = JSON.stringify(['any', ...pros.map(a => a.role)]);
  const [a, b] = await db.batch([
    db.prepare('SELECT * FROM orders WHERE client IN (SELECT value FROM json_each(?1)) OR pro IN (SELECT value FROM json_each(?1)) ORDER BY created DESC LIMIT 150').bind(J),
    db.prepare(`SELECT o.* FROM orders o JOIN accounts c ON c.id = o.client WHERE o.status = 'open' AND c.uid != ?1
      AND (o.to_pro IN (SELECT value FROM json_each(?2)) OR (o.to_pro IS NULL AND json_array_length(?2) > 0 AND o.who IN (SELECT value FROM json_each(?3))))
      AND c.uid NOT IN (SELECT uid FROM suspended) ORDER BY o.created DESC LIMIT 150`).bind(me.uid, P, R),
  ]);
  const rows = [...a.results, ...b.results.filter(o => !a.results.some(x => x.id === o.id))], K = JSON.stringify(rows.map(o => o.id));
  const [offers, declined, msgs] = (await db.batch([
    db.prepare('SELECT f.* FROM offers f JOIN orders o ON o.id = f.order_id WHERE f.order_id IN (SELECT value FROM json_each(?1)) AND (o.client IN (SELECT value FROM json_each(?2)) OR f.pro IN (SELECT value FROM json_each(?2)))').bind(K, J),
    db.prepare('SELECT * FROM declined WHERE order_id IN (SELECT value FROM json_each(?1)) AND pro IN (SELECT value FROM json_each(?2))').bind(K, J),
    db.prepare('SELECT m.* FROM messages m JOIN orders o ON o.id = m.order_id WHERE m.order_id IN (SELECT value FROM json_each(?1)) AND m.pro = o.pro AND (o.client IN (SELECT value FROM json_each(?2)) OR o.pro IN (SELECT value FROM json_each(?2))) ORDER BY m.at').bind(K, J),
  ])).map(r => r.results);
  const orders = rows.map(o => {
    const isClient = ids.includes(o.client), isPro = ids.includes(o.pro);
    const v = { id: o.id, client: o.client, status: o.status, items: JSON.parse(o.items), fee: o.fee, price: o.price, list: o.list, when: o.rush, at: o.at, where: o.place, area: o.area, notes: o.notes, who: o.who, to: o.to_pro || '', created: o.created, offers: {}, declined: {}, msgs: {} };
    if (isClient || isPro) Object.assign(v, { pro: o.pro || '', tech: o.tech || '', eta: o.eta || '', fix: o.fix || '', rating: o.rating || 0, doneAt: o.done_at });
    // The street address is only for the client and the pro on an active job
    if (isClient || (isPro && ['accepted', 'enroute', 'working'].includes(o.status))) v.address = o.address;
    return v;
  });
  const by = Object.fromEntries(orders.map(o => [o.id, o]));
  for (const f of offers) by[f.order_id].offers[f.pro] = { price: f.price, eta: f.eta, note: f.note };
  for (const d of declined) by[d.order_id].declined[d.pro] = true;
  for (const m of msgs) by[m.order_id].msgs[m.id] = { by: m.sender, text: m.text, at: m.at };
  const have = new Set(base.people.map(p => p.id)), need = [...new Set(orders.flatMap(o => [o.client, o.pro, o.to, ...Object.keys(o.offers)]).filter(x => x && !have.has(x)))];
  const extra = need.length ? (await db.prepare(PRO_SQL + 'WHERE a.id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(need)).all()).results.map(pub) : [];
  return { ...base, mine: mine.map(own), people: [...base.people, ...extra], orders };
}

async function saveAccount(db, me, b) {
  if (!['client', 'msp', 'tech'].includes(b.role)) stop('Choose an account type.');
  const pro = b.role !== 'client', name = text(b.name, 60, 'a name'), area = text(b.area, 80, 'an area');
  const skills = pro ? [...new Set(Array.isArray(b.skills) ? b.skills : [])].filter(s => CATS.some(c => c.id === s)) : [];
  if (pro && !skills.length) stop('Pick at least one kind of work.');
  const rate = pro ? Number(b.rate) : null; if (pro && !(rate >= 1 && rate <= 1000)) stop('Enter an hourly rate between $1 and $1,000.');
  const team = b.role === 'msp' ? [...new Set((Array.isArray(b.team) ? b.team : []).map(t => text(t, 60)).filter(Boolean))].slice(0, 50) : [];
  const v = [name, area, rate, JSON.stringify(skills), pro ? text(b.bio, 500) : '', JSON.stringify(team)];
  const r = await db.prepare('UPDATE accounts SET name=?, area=?, rate=?, skills=?, bio=?, team=?, email=? WHERE uid=? AND role=? AND closed=0').bind(...v, me.email, me.uid, b.role).run();
  if (!r.meta.changes) await db.prepare('INSERT INTO accounts (id, uid, email, role, name, area, rate, skills, bio, team, created) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(), me.uid, me.email, b.role, ...v, Date.now()).run();
}

async function closeAccount(db, me, b) {
  const a = (await accountsOf(db, me.uid)).find(x => x.role === b.role) || stop('That account is already closed.');
  const busy = await db.prepare("SELECT 1 FROM orders WHERE (client = ?1 OR pro = ?1) AND status NOT IN ('done','cancelled') LIMIT 1").bind(a.id).first();
  if (busy) stop('Finish or cancel your active orders before you close this account.');
  await db.batch([
    db.prepare("UPDATE accounts SET closed = 1, online = 0, name = 'Closed account', email = '', area = '', bio = '', team = '[]' WHERE id = ?").bind(a.id),
    db.prepare('DELETE FROM offers WHERE pro = ?').bind(a.id),
    db.prepare("UPDATE orders SET address = '' WHERE client = ?").bind(a.id),
  ]);
}

async function placeOrder(db, me, b) {
  const a = (await accountsOf(db, me.uid)).find(x => x.role === 'client') || stop('Create a client account first.');
  const recent = await db.prepare('SELECT COUNT(*) n FROM orders WHERE client = ? AND created > ?').bind(a.id, Date.now() - DAY).first();
  if (recent.n >= 20) stop('You’ve placed 20 orders in the last day. Try again tomorrow.', 429);
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 40) stop('Add at least one service.');
  const seen = new Set, items = b.items.map(x => {
    const s = Object.hasOwn(SERVICES, x?.id) ? SERVICES[x.id] : stop('One of those services is no longer offered.');
    if (seen.has(s.id)) stop('A service is listed twice.'); seen.add(s.id);
    if (!Number.isInteger(x.q) || x.q < 1 || x.q > 20) stop('Choose between 1 and 20 of each service.');
    return { id: s.id, n: s.n, p: s.p, q: x.q, c: s.cat };
  });
  if (!Object.hasOwn(WHEN, b.when)) stop('Choose when you need help.');
  let at = null;
  if (b.when === 'sched') { const t = Date.parse(b.at); if (!(t > Date.now() - 6e4 && t < Date.now() + 180 * DAY)) stop('Pick a time in the next 6 months.'); at = new Date(t).toISOString(); }
  if (!['onsite', 'remote'].includes(b.where)) stop('Choose on-site or remote.');
  const on = b.where === 'onsite', area = on ? text(b.area, 80, 'a neighborhood or ZIP code') : '', address = on ? text(b.address, 200, 'a street address') : '', notes = text(b.notes, 1500, 'a description');
  let to = null;
  if (b.to) { const p = await db.prepare("SELECT id, uid FROM accounts WHERE id = ? AND closed = 0 AND online = 1 AND role != 'client' AND uid NOT IN (SELECT uid FROM suspended)").bind(String(b.to)).first(); if (!p) stop('That pro isn’t taking jobs right now. Pick someone else.'); if (p.uid === me.uid) stop('You can’t request yourself.'); to = p.id; }
  const fee = WHEN[b.when][1], price = items.reduce((s, x) => s + x.p * x.q, fee), id = crypto.randomUUID();
  if (b.total !== price) stop('Prices have changed. Reload the page to see the new total.', 409);
  await db.prepare('INSERT INTO orders (id, client, items, fee, price, list, rush, at, place, area, address, notes, who, to_pro, created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, a.id, JSON.stringify(items), fee, price, price, b.when, at, b.where, area, address, notes, ['msp', 'tech'].includes(b.who) ? b.who : 'any', to, Date.now()).run();
}

// Every change names the state it expects in its WHERE, so two people can't both win.
async function orderAction(db, me, id, act, b) {
  const mine = await accountsOf(db, me.uid), o = await db.prepare('SELECT o.*, c.uid AS client_uid FROM orders o JOIN accounts c ON c.id = o.client WHERE o.id = ?').bind(id).first();
  const gone = () => stop('That order isn’t available.', 404);
  if (!o) gone();
  const run = async (sql, ...v) => { const r = await db.prepare(sql).bind(...v).run(); if (!r.meta.changes) stop(CHANGED, 409); };
  const client = mine.find(a => a.id === o.client), worker = mine.find(a => a.id === o.pro);
  if (['accept', 'offer', 'decline'].includes(act)) {
    const a = mine.find(x => x.id === b.as && x.role !== 'client');
    if (!a || o.client_uid === me.uid || (o.to_pro ? o.to_pro !== a.id : !['any', a.role].includes(o.who))) gone();
    if (o.status !== 'open') stop('Another pro already has this job.', 409);
    if (act === 'decline') { if (o.to_pro !== a.id) gone(); await run("UPDATE orders SET to_pro = NULL WHERE id = ? AND status = 'open' AND to_pro = ?", id, a.id); await db.prepare('INSERT OR IGNORE INTO declined VALUES (?, ?)').bind(id, a.id).run(); return; }
    const eta = ETAS.includes(b.eta) ? b.eta : stop('Choose an arrival time.');
    if (act === 'accept') return run("UPDATE orders SET status = 'accepted', pro = ?1, eta = ?2 WHERE id = ?3 AND status = 'open' AND (to_pro IS NULL OR to_pro = ?1)", a.id, eta, id);
    return run("INSERT INTO offers (order_id, pro, price, eta, note, at) SELECT ?1, ?2, ?3, ?4, ?5, ?6 FROM orders WHERE id = ?1 AND status = 'open' ON CONFLICT DO UPDATE SET price = excluded.price, eta = excluded.eta, note = excluded.note, at = excluded.at", id, a.id, money(b.price), eta, text(b.note, 300), Date.now());
  }
  if (!client && !worker) gone();
  if (client && act === 'take') return run(`UPDATE orders SET status = 'accepted', pro = f.pro, price = f.price, eta = f.eta FROM (SELECT f.* FROM offers f JOIN accounts a ON a.id = f.pro WHERE f.order_id = ?1 AND f.pro = ?2 AND f.price = ?3 AND a.closed = 0 AND a.uid NOT IN (SELECT uid FROM suspended)) f WHERE orders.id = ?1 AND orders.status = 'open'`, id, String(b.pro), Number(b.price));
  if (client && act === 'cancel') return run("UPDATE orders SET status = 'cancelled' WHERE id = ? AND status IN ('open','accepted')", id);
  if (client && act === 'rate') { if (!Number.isInteger(b.rating) || b.rating < 1 || b.rating > 5) stop('Rate from 1 to 5.'); return run("UPDATE orders SET rating = ? WHERE id = ? AND status = 'done' AND rating IS NULL", b.rating, id); }
  if (worker && act === 'next') return b.to === 'enroute' ? run("UPDATE orders SET status = 'enroute' WHERE id = ? AND status = 'accepted' AND pro = ?", id, worker.id) : b.to === 'working' ? run("UPDATE orders SET status = 'working' WHERE id = ? AND status = 'enroute' AND pro = ?", id, worker.id) : stop('Unknown step.');
  if (worker && act === 'finish') return run("UPDATE orders SET status = 'done', fix = ?, done_at = ? WHERE id = ? AND status = 'working' AND pro = ?", text(b.fix, 1000, 'what you did'), Date.now(), id, worker.id);
  if (worker && act === 'assign') { const t = text(b.tech, 60); if (t && !JSON.parse(worker.team).includes(t)) stop('That technician isn’t on your team.'); return run("UPDATE orders SET tech = ? WHERE id = ? AND pro = ? AND status IN ('accepted','enroute','working')", t, id, worker.id); }
  if (worker && act === 'release') { await run("UPDATE orders SET status = 'open', pro = NULL, tech = NULL, eta = NULL, to_pro = NULL, price = list WHERE id = ? AND status = 'accepted' AND pro = ?", id, worker.id); await db.prepare('DELETE FROM offers WHERE order_id = ? AND pro = ?').bind(id, worker.id).run(); return; }
  if (act === 'message') {
    const s = client || worker; if (!o.pro || o.status === 'cancelled') stop('Messages open once a pro has the job.');
    const t = text(b.text, 600, 'a message'), n = await db.prepare('SELECT COUNT(*) n FROM messages WHERE sender = ? AND at > ?').bind(s.id, Date.now() - 36e5).first();
    if (n.n >= 100) stop('You’re sending messages too fast. Try again later.', 429);
    return run('INSERT INTO messages SELECT ?, id, pro, ?, ?, ? FROM orders WHERE id = ? AND pro = ?', crypto.randomUUID(), s.id, t, Date.now(), id, o.pro);
  }
  gone();
}

async function api(req, env, path) {
  const db = env.DB;
  if (req.method === 'GET' && path === 'pros') return { people: await listed(db) };
  const me = await verify((req.headers.get('Authorization') || '').replace(/^Bearer /, ''), firebaseConfig.projectId);
  if (!me) stop('Sign in to continue.', 401);
  const admin = isAdmin(me, env);
  if (req.method === 'GET') {
    if (path === 'state') return state(db, me, env);
    if (path === 'admin' && admin) {
      const [a, o] = await db.batch([db.prepare('SELECT a.id, a.uid, a.email, a.role, a.name, a.area, a.created, s.uid IS NOT NULL AS suspended FROM accounts a LEFT JOIN suspended s ON s.uid = a.uid WHERE a.closed = 0 ORDER BY a.created DESC LIMIT 300'), db.prepare('SELECT status, COUNT(*) n, SUM(price) value FROM orders GROUP BY status')]);
      return { accounts: a.results, totals: o.results };
    }
    stop('Not found.', 404);
  }
  if (req.method !== 'POST') stop('Not allowed.', 405);
  if (Number(req.headers.get('Content-Length') || 0) > 20000) stop('That’s too long.', 413);
  const raw = await req.text(); if (raw.length > 20000) stop('That’s too long.', 413);
  let b; try { b = JSON.parse(raw || '{}'); } catch { stop('Bad request.'); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) stop('Bad request.');
  if (path === 'admin/suspend' && admin) { if (b.uid === me.uid) stop('You can’t suspend yourself.'); await (b.on ? db.prepare('INSERT OR IGNORE INTO suspended VALUES (?, ?)').bind(String(b.uid), Date.now()) : db.prepare('DELETE FROM suspended WHERE uid = ?').bind(String(b.uid))).run(); return { ok: true }; }
  if (await db.prepare('SELECT 1 FROM suspended WHERE uid = ?').bind(me.uid).first()) stop('This account is suspended. Contact DashIT.', 403);
  if (path === 'account/close') await closeAccount(db, me, b);
  else if (!me.verified) stop('Confirm your email first. Check your inbox for the link.', 403);
  else if (path === 'account') await saveAccount(db, me, b);
  else if (path === 'account/online') await db.prepare('UPDATE accounts SET online = ? WHERE uid = ? AND role = ? AND closed = 0').bind(b.on ? 1 : 0, me.uid, String(b.role)).run();
  else if (path === 'orders') await placeOrder(db, me, b);
  else { const m = path.match(/^orders\/([\w-]{1,64})\/([a-z]+)$/); if (!m) stop('Not found.', 404); await orderAction(db, me, m[1], m[2], b); }
  return state(db, me, env);
}

// The GitHub Pages copy of the site calls this API from another address
const PAGES = 'https://loss23.github.io';
const cors = (req, res) => {
  if (req.headers.get('Origin') === PAGES) { res.headers.set('Access-Control-Allow-Origin', PAGES); res.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type'); res.headers.set('Access-Control-Max-Age', '86400'); }
  res.headers.append('Vary', 'Origin');
  return res;
};

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (!pathname.startsWith('/api/')) return Response.redirect(PAGES + '/DashIT/', 302);
    if (req.method === 'OPTIONS') return cors(req, new Response(null, { status: 204 }));
    try { return cors(req, reply(await api(req, env, pathname.slice(5)))); }
    catch (e) {
      if (e instanceof Fail) return cors(req, reply({ error: e.message }, e.status));
      console.error(JSON.stringify({ message: 'request failed', path: pathname, error: e?.message, stack: e?.stack }));
      return cors(req, reply({ error: 'Something went wrong on our side. Try again.' }, 500));
    }
  },
};
