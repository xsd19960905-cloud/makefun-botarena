import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOTS, generateOrders, playPlaying, runDuel, validateBid,
  exportDuelLogJson, importDuelLogJson, runLeaderboard, compareVersions } from '../game/engine.js';

test('orders: 30, size 1-5, ceiling 8-28', () => {
  for (const seed of ['1', '42', 'hello']) {
    const o = generateOrders(seed);
    assert.equal(o.length, 30);
    for (const x of o) { assert.ok(x.size >= 1 && x.size <= 5); assert.ok(x.ceiling >= 8 && x.ceiling <= 28); }
  }
});

test('determinism: same seed + bots = identical log and hash', () => {
  const a = runDuel('sprint', 'taktik', '42'), b = runDuel('sprint', 'taktik', '42');
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.hash, b.hash);
  assert.notEqual(runDuel('sprint', 'taktik', '43').hash, a.hash);
});

test('seat swap: playing 2 reverses seats on the same orders, capacity resets to 24', () => {
  const log = runDuel('marge', 'zufall-fix', '7');
  assert.deepEqual(log.playings[0].seatBotIds, ['marge', 'zufall-fix']);
  assert.deepEqual(log.playings[1].seatBotIds, ['zufall-fix', 'marge']);
  assert.deepEqual(log.playings[0].rows.map((r) => [r.size, r.ceiling]),
    log.playings[1].rows.map((r) => [r.size, r.ceiling]));
  for (const p of log.playings) for (const seat of [0, 1]) {
    const spent = p.rows.filter((r) => r.winnerSeat === seat).reduce((s, r) => s + r.size, 0);
    assert.equal(p.capacityLeft[seat], 24 - spent);
    assert.ok(p.capacityLeft[seat] >= 0);
  }
});

test('tie: equal valid bids go to fixed seat 0', () => {
  const flat = (id) => ({ id, name: id, bid: (s) => (s.capacityLeft >= s.size && s.ceiling > s.cost ? s.cost + 2 : null) });
  const orders = [{ index: 0, size: 2, ceiling: 20 }];
  const p = playPlaying(orders, [flat('a'), flat('b')], 't', 1);
  assert.equal(p.rows[0].winnerSeat, 0);
  assert.match(p.rows[0].reason, /seat priority/);
});

test('no valid bid: impossible order goes to nobody', () => {
  const orders = [{ index: 0, size: 5, ceiling: 8 }]; // cost 15 > ceiling 8
  const p = playPlaying(orders, [BOTS[0], BOTS[2]], 't', 1);
  assert.equal(p.rows[0].winnerSeat, null);
  assert.deepEqual(p.score, [0, 0]);
  assert.deepEqual(p.capacityLeft, [24, 24]);
});

test('bid validity: above cost, at most ceiling, capacity, integer', () => {
  const order = { size: 2, ceiling: 20 }; // cost 6
  assert.equal(validateBid(6, order, 24).valid, false);
  assert.equal(validateBid(7, order, 24).valid, true);
  assert.equal(validateBid(20, order, 24).valid, true);
  assert.equal(validateBid(21, order, 24).valid, false);
  assert.equal(validateBid(10, order, 1).valid, false);
  assert.equal(validateBid(10.5, order, 24).valid, false);
  assert.equal(validateBid(null, order, 24).valid, false);
});

test('winner pays capacity and earns bid minus cost; lowest valid wins', () => {
  const log = runDuel('sprint', 'marge', '99');
  for (const p of log.playings) for (const r of p.rows) {
    if (r.winnerSeat !== null) {
      assert.equal(r.profit, r.bids[r.winnerSeat] - r.cost);
      const other = 1 - r.winnerSeat;
      if (r.valid[other]) assert.ok(r.bids[r.winnerSeat] <= r.bids[other]);
    }
  }
  assert.equal(log.totals.sprint + log.totals.marge,
    log.playings.flatMap((p) => p.rows).reduce((s, r) => s + r.profit, 0));
});

test('export/import round-trip, tamper detected', () => {
  const log = runDuel('taktik', 'zufall-fix', '5');
  assert.deepEqual(importDuelLogJson(exportDuelLogJson(log)), log);
  const bad = JSON.parse(exportDuelLogJson(log)); bad.totals.taktik += 1;
  assert.throws(() => importDuelLogJson(JSON.stringify(bad)), /hash mismatch/);
});

test('leaderboard and comparison run on the real engine', () => {
  const lb = runLeaderboard();
  assert.equal(lb.length, BOTS.length);
  for (const t of lb) { assert.equal(t.wins + t.draws + t.losses, t.played); assert.equal(t.points, t.wins * 3 + t.draws); }
  const c = compareVersions('taktik', 'taktik-v2', ['sprint', 'marge', 'zufall-fix']);
  assert.equal(c.runs.length, 9);
  assert.equal(c.diff, c.yScore - c.xScore);
});
