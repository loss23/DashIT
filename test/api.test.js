import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, PROJECT } from './harness.js';
let h, call; const id = {};
const order = (o = {}) => ({ items: [{ id: 'wifi0', q: 1 }], when: 'today', where: 'onsite', area: '78704', address: '12 Secret St', notes: 'No Wi-Fi', who: 'any', total: 135, ...o });
const ok = r => { assert.equal(r.status, 200, r.error); return r; };
const place = async (o, who = 'cli') => ok(await call(who, 'orders', order(o))).orders[0].id;
const find = (r, i) => r.orders.find(o => o.id === i);
before(async () => {
  h = await start(); call = h.call;
  for (const [u, role] of [['cli', 'client'], ['cli2', 'client'], ['sam', 'tech'], ['ann', 'tech'], ['msp', 'msp']]) id[u] = ok(await call(u, 'account', { role, name: u, area: 'Austin', rate: 90, skills: ['wifi'], team: ['Dana', 'Lee'] })).mine[0].id;
});
after(() => h?.stop());

test('rejects bad sign-ins', async () => {
  assert.equal((await call(null, 'state')).status, 401);
  for (const [over, head] of [[{ aud: 'other' }], [{ iss: 'x' }], [{ exp: 1 }], [{ sub: '' }], [{}, { alg: 'none' }], [{}, { kid: 'zz' }]]) assert.equal((await call(null, 'state', null, await h.token('cli', over, head))).status, 401);
  const t = (await h.token('cli')).split('.'), forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(t[1], 'base64url')), sub: 'sam' })).toString('base64url');
  assert.equal((await call(null, 'state', null, [t[0], forged, t[2]].join('.'))).status, 401);
  assert.equal((await call(null, 'account', { role: 'client' }, await h.token('new', { email_verified: false }))).status, 403);
});
test('address, quotes and messages stay private', async () => {
  const o = await place();
  const seen = find(ok(await call('sam', 'state')), o);
  assert.ok(seen); assert.ok(!JSON.stringify(seen).includes('Secret'));
  assert.equal(find(ok(await call('cli2', 'state')), o), undefined);
  ok(await call('sam', `orders/${o}/offer`, { as: id.sam, price: 200, eta: 'Tomorrow', note: 'x' }));
  assert.deepEqual(find(ok(await call('ann', 'state')), o).offers, {});
  assert.equal(find(ok(await call('cli', 'state')), o).offers[id.sam].price, 200);
  const won = find(ok(await call('ann', `orders/${o}/accept`, { as: id.ann, eta: 'Tomorrow' })), o);
  assert.equal(won.address, '12 Secret St');
  ok(await call('ann', `orders/${o}/message`, { text: 'private hello' }));
  assert.equal((await call('sam', `orders/${o}/message`, { text: 'hi' })).status, 404);
  assert.equal(find(ok(await call('sam', 'state')), o), undefined);
  ok(await call('ann', `orders/${o}/release`, {}));
  const s2 = find(ok(await call('sam', `orders/${o}/accept`, { as: id.sam, eta: 'Tomorrow' })), o);
  assert.deepEqual(s2.msgs, {});
  ok(await call('sam', `orders/${o}/next`, { to: 'enroute' })); ok(await call('sam', `orders/${o}/next`, { to: 'working' }));
  assert.equal(find(ok(await call('sam', `orders/${o}/finish`, { fix: 'done' })), o).address, undefined);
  for (const r of [await call('sam', 'state'), await call(null, 'pros')]) assert.ok(!/@x\.test|"uid"|Dana/.test(JSON.stringify({ ...r, user: 0, mine: 0 })));
});
test('only one pro can win a job', async () => {
  for (let i = 0; i < 5; i++) {
    const o = await place();
    const r = await Promise.all([['sam'], ['ann'], ['msp']].map(([u]) => call(u, `orders/${o}/accept`, { as: id[u], eta: 'Tomorrow' })));
    assert.deepEqual(r.map(x => x.status).sort(), [200, 409, 409]);
  }
});
test('server sets the price', async () => {
  assert.equal((await call('cli', 'orders', order({ total: 1 }))).status, 409);
  assert.equal((await call('cli', 'orders', order({ items: [{ id: 'constructor', q: 1 }] }))).status, 400);
  assert.equal((await call('cli', 'orders', order({ items: [{ id: 'wifi0', q: -5 }] }))).status, 400);
  const o = await place(); ok(await call('sam', `orders/${o}/offer`, { as: id.sam, price: 99.5, eta: 'Tomorrow' }));
  assert.equal((await call('cli', `orders/${o}/take`, { pro: id.sam, price: 1 })).status, 409);
  assert.equal(find(ok(await call('cli', `orders/${o}/take`, { pro: id.sam, price: 99.5 })), o).price, 99.5);
});
test('roles, requests and steps are enforced', async () => {
  const o = await place({ who: 'msp' });
  assert.equal((await call('sam', `orders/${o}/accept`, { as: id.sam, eta: 'Tomorrow' })).status, 404);
  assert.equal((await call('sam', `orders/${o}/accept`, { as: id.msp, eta: 'Tomorrow' })).status, 404);
  ok(await call('msp', `orders/${o}/accept`, { as: id.msp, eta: 'Tomorrow' }));
  assert.equal((await call('msp', `orders/${o}/assign`, { tech: 'Nobody' })).status, 400);
  assert.equal(find(ok(await call('msp', `orders/${o}/assign`, { tech: 'Dana' })), o).tech, 'Dana');
  assert.equal((await call('msp', `orders/${o}/next`, { to: 'working' })).status, 409);
  assert.equal((await call('cli2', `orders/${o}/cancel`, {})).status, 404);
  assert.equal((await call('cli', `orders/${o}/rate`, { rating: 5 })).status, 409);
  const t = await place({ to: id.ann }); assert.equal(find(ok(await call('sam', 'state')), t), undefined);
  ok(await call('ann', `orders/${t}/decline`, { as: id.ann })); assert.ok(find(ok(await call('sam', 'state')), t));
  ok(await call('cli', `orders/${t}/cancel`, {}));
});
test('you can’t take or rate your own work', async () => {
  const mine = ok(await call('cli', 'account', { role: 'tech', name: 'me', area: 'A', rate: 5, skills: ['pc'] })).mine.find(a => a.role === 'tech').id;
  const o = await place(); assert.equal((await call('cli', `orders/${o}/accept`, { as: mine, eta: 'Tomorrow' })).status, 404);
  ok(await call('cli', `orders/${o}/cancel`, {})); ok(await call('cli', 'account/close', { role: 'tech' }));
});
test('admin can suspend, others can’t', async () => {
  assert.equal((await call('sam', 'admin')).status, 404);
  assert.equal((await call('sam', 'admin/suspend', { uid: 'ann', on: true })).status, 404);
  assert.ok(ok(await call('boss', 'admin')).accounts.length >= 5);
  ok(await call('boss', 'admin/suspend', { uid: 'cli2', on: true }));
  assert.equal((await call('cli2', 'orders', order())).status, 403);
  ok(await call('boss', 'admin/suspend', { uid: 'ann', on: true }));
  assert.ok(!ok(await call(null, 'pros')).people.some(p => p.id === id.ann));
});
test('bad input gets a clear error', async () => {
  const r = await h.mf.dispatchFetch('http://localhost/api/orders', { method: 'POST', headers: { Authorization: 'Bearer ' + await h.token('cli') }, body: '[1]' }); assert.equal(r.status, 400); await r.text();
  assert.equal((await call('cli', 'orders', order({ address: '' }))).status, 400);
  assert.equal((await call('cli', 'orders', order({ notes: 'x'.repeat(30000) }))).status, 413);
  assert.equal((await call('cli', 'account/close', { role: 'client' })).status, 400);
});
test('only the GitHub Pages site may call from another address', async () => {
  for (const [origin, want] of [['https://loss23.github.io', 'https://loss23.github.io'], ['https://evil.test', null]]) for (const method of ['OPTIONS', 'GET']) {
    const r = await h.mf.dispatchFetch('http://localhost/api/pros', { method, headers: { Origin: origin } }); await r.text();
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), want);
  }
});
