// BotArena duel engine: sealed-bid delivery orders, deterministic from a seed.
// Bot interface: a bot is { id, name, blurb, bid(state) } where state is the visible
// state { seed, playing, orderIndex, ordersLeft, size, ceiling, costPerUnit, cost,
// capacityLeft, score, seat, rng } and bid returns an integer bid or null to pass.
// exportDuelLogJson / importDuelLogJson move a full duel log in and out as JSON.

export const ORDERS_PER_PLAYING = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = 0; // fixed: seat 0 wins equal bids, shown in the UI

export function hashSeedToInt(text) {
  let h = 2166136261 >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function seededRng(seedText) { // mulberry32, deterministic
  let a = hashSeedToInt(seedText);
  return function nextRandom() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  const rng = seededRng('orders:' + seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_PLAYING; i++) {
    orders.push({ index: i, size: 1 + Math.floor(rng() * 5), ceiling: 8 + Math.floor(rng() * 21) });
  }
  return orders;
}

function clampBid(state, bid) {
  if (bid === null || bid === undefined) return null;
  if (state.capacityLeft < state.size) return null;
  if (state.ceiling <= state.cost) return null; // no bid can be both > cost and <= ceiling
  return Math.max(state.cost + 1, Math.min(state.ceiling, Math.round(bid)));
}

export const BOTS = [
  { id: 'sprint', name: 'Sprint', color: '#ffb020',
    blurb: 'Bids cost + 2 to win volume and burn capacity fast.',
    bid: (s) => clampBid(s, s.cost + 2) },
  { id: 'sprint-v2', name: 'Sprint v2', color: '#ff7a45',
    blurb: 'Sprint, but skips thin orders (ceiling under cost + 4) to save capacity.',
    bid: (s) => (s.ceiling < s.cost + 5 ? null : clampBid(s, s.cost + 3)) },
  { id: 'marge', name: 'Marge', color: '#4cc9f0',
    blurb: 'Bids for margin: near the ceiling; wins only when rivals pass or overreach.',
    bid: (s) => clampBid(s, s.cost + Math.ceil((s.ceiling - s.cost) * 0.92)) },
  { id: 'taktik', name: 'Taktik', color: '#7bf1a8',
    blurb: 'Adapts to capacity vs orders left: scarce capacity bids for margin, plenty bids low.',
    bid: (s) => {
      const pressure = s.capacityLeft / Math.max(1, s.ordersLeft); // units per order left
      const share = pressure >= 1.6 ? 0.25 : pressure >= 1.0 ? 0.45 : pressure >= 0.6 ? 0.65 : 0.9;
      return clampBid(s, s.cost + Math.max(1, Math.round((s.ceiling - s.cost) * share)));
    } },
  { id: 'taktik-v2', name: 'Taktik v2', color: '#2ee6a8',
    blurb: 'Taktik tuned: charges more for big orders, passes hopeless thin ones late.',
    bid: (s) => {
      if (s.ordersLeft <= 6 && s.ceiling - s.cost <= 1) return null;
      const pressure = s.capacityLeft / Math.max(1, s.ordersLeft);
      const share = pressure >= 1.6 ? 0.32 : pressure >= 1.0 ? 0.52 : pressure >= 0.6 ? 0.72 : 0.94;
      const sizeBonus = s.size >= 4 ? 1 : 0;
      return clampBid(s, s.cost + Math.max(1, Math.round((s.ceiling - s.cost) * share)) + sizeBonus);
    } },
  { id: 'zufall-fix', name: 'Zufall-fix', color: '#c792ff',
    blurb: 'Seeded pseudo-random bid between cost + 1 and the ceiling; passes sometimes.',
    bid: (s) => {
      if (s.rng() < 0.12) return null;
      return clampBid(s, s.cost + 1 + Math.floor(s.rng() * Math.max(1, s.ceiling - s.cost)));
    } },
];

export function botById(id) { return BOTS.find((b) => b.id === id) || BOTS[0]; }

export function validateBid(bid, order, capacityLeft) {
  const cost = order.size * COST_PER_UNIT;
  if (bid === null || bid === undefined) return { valid: false, why: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, why: 'bid is not an integer' };
  if (capacityLeft < order.size) return { valid: false, why: 'not enough capacity left' };
  if (bid <= cost) return { valid: false, why: 'bid ' + bid + ' is not above cost ' + cost };
  if (bid > order.ceiling) return { valid: false, why: 'bid ' + bid + ' is above ceiling ' + order.ceiling };
  return { valid: true, why: 'valid' };
}

// One playing: seatBots[0] sits in seat 0 (tie priority), seatBots[1] in seat 1.
export function playPlaying(orders, seatBots, seed, playing) {
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const rngs = seatBots.map((b, seat) => seededRng(seed + ':' + playing + ':' + seat + ':' + b.id));
  const rows = orders.map((order) => {
    const cost = order.size * COST_PER_UNIT;
    const bids = seatBots.map((bot, seat) => bot.bid({
      seed, playing, orderIndex: order.index, ordersLeft: ORDERS_PER_PLAYING - order.index,
      size: order.size, ceiling: order.ceiling, costPerUnit: COST_PER_UNIT, cost,
      capacityLeft: capacity[seat], score: score[seat], seat, rng: rngs[seat],
    }));
    const checks = bids.map((bid, seat) => validateBid(bid, order, capacity[seat]));
    let winnerSeat = null, reason;
    const valid = [0, 1].filter((seat) => checks[seat].valid);
    if (valid.length === 0) {
      reason = 'No valid bid (' + seatBots[0].name + ': ' + checks[0].why + '; ' +
        seatBots[1].name + ': ' + checks[1].why + ') — order goes to nobody.';
    } else if (valid.length === 1) {
      winnerSeat = valid[0];
      reason = seatBots[winnerSeat].name + ' is the only valid bid (' +
        seatBots[1 - winnerSeat].name + ': ' + checks[1 - winnerSeat].why + ').';
    } else if (bids[0] === bids[1]) {
      winnerSeat = TIE_PRIORITY_SEAT;
      reason = 'Equal bids ' + bids[0] + ' — fixed seat priority: seat ' + TIE_PRIORITY_SEAT +
        ' (' + seatBots[winnerSeat].name + ') wins the tie.';
    } else {
      winnerSeat = bids[0] < bids[1] ? 0 : 1;
      reason = 'Lowest valid bid wins: ' + bids[winnerSeat] + ' beats ' + bids[1 - winnerSeat] + '.';
    }
    let profit = 0;
    if (winnerSeat !== null) {
      profit = bids[winnerSeat] - cost;
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }
    return { playing, index: order.index, size: order.size, ceiling: order.ceiling, cost,
      bids, valid: checks.map((c) => c.valid), winnerSeat,
      winnerId: winnerSeat === null ? null : seatBots[winnerSeat].id, profit, reason,
      capacityAfter: [...capacity], scoreAfter: [...score] };
  });
  return { playing, seatBotIds: seatBots.map((b) => b.id), rows, score, capacityLeft: capacity };
}

// A duel: same 30 orders twice, seats swapped. botA is seat 0 in playing 1.
export function runDuel(botAId, botBId, seed) {
  const orders = generateOrders(seed);
  const a = botById(botAId), b = botById(botBId);
  const playings = [playPlaying(orders, [a, b], seed, 1), playPlaying(orders, [b, a], seed, 2)];
  const totals = {
    [botAId]: playings[0].score[0] + playings[1].score[1],
    [botBId]: playings[0].score[1] + playings[1].score[0],
  };
  if (botAId === botBId) totals[botAId] = playings[0].score[0] + playings[0].score[1] +
    playings[1].score[0] + playings[1].score[1];
  const winnerId = totals[botAId] === totals[botBId] ? null
    : (totals[botAId] > totals[botBId] ? botAId : botBId);
  const log = { app: 'BotArena', version: 1, seed: String(seed), botA: botAId, botB: botBId,
    tiePrioritySeat: TIE_PRIORITY_SEAT, orders, playings, totals, winnerId };
  log.hash = duelLogHash(log);
  return log;
}

export function canonicalDuelLog(log) {
  const { hash, ...rest } = log;
  return JSON.stringify(rest);
}

export function duelLogHash(log) { // cyrb53 short hash of the canonical log
  const s = canonicalDuelLog(log);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function exportDuelLogJson(log) { return JSON.stringify(log, null, 2); }

export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (log.app !== 'BotArena' || !Array.isArray(log.playings) || log.playings.length !== 2 ||
      !Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_PLAYING) {
    throw new Error('Not a BotArena duel log (need app, 30 orders, 2 playings).');
  }
  const recomputed = duelLogHash(log);
  if (log.hash && log.hash !== recomputed) throw new Error('Log hash mismatch: file was edited.');
  log.hash = recomputed;
  return log;
}

export function runLeaderboard(seeds = ['11', '42', '137']) {
  const table = new Map(BOTS.map((b) => [b.id,
    { id: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0 }]));
  for (let i = 0; i < BOTS.length; i++) for (let j = i + 1; j < BOTS.length; j++) {
    for (const seed of seeds) for (const [x, y] of [[BOTS[i].id, BOTS[j].id], [BOTS[j].id, BOTS[i].id]]) {
      const log = runDuel(x, y, seed); // both seat orders, each duel itself swaps seats
      for (const id of [x, y]) { const t = table.get(id); t.played++; t.scoreSum += log.totals[id]; }
      if (log.winnerId === null) for (const id of [x, y]) { const t = table.get(id); t.draws++; t.points += 1; }
      else {
        const w = table.get(log.winnerId), l = table.get(log.winnerId === x ? y : x);
        w.wins++; w.points += 3; l.losses++;
      }
    }
  }
  return [...table.values()].map((t) => ({ ...t, averageScore: t.scoreSum / t.played }))
    .sort((a, b) => b.points - a.points || b.averageScore - a.averageScore);
}

// X and Y each face the same three opponents on the same seeds; list changed orders.
export function compareVersions(xId, yId, opponentIds, seeds = ['7', '42', '99']) {
  const runs = [], changed = [];
  let xScore = 0, yScore = 0, xWins = 0, yWins = 0, draws = 0;
  for (const opp of opponentIds) for (const seed of seeds) {
    const lx = runDuel(xId, opp, seed), ly = runDuel(yId, opp, seed);
    xScore += lx.totals[xId]; yScore += ly.totals[yId];
    if (lx.winnerId === xId) xWins++; else if (lx.winnerId === null) draws++;
    if (ly.winnerId === yId) yWins++; else if (ly.winnerId === null) draws++;
    runs.push({ opponent: opp, seed, xTotal: lx.totals[xId], yTotal: ly.totals[yId],
      oppVsX: lx.totals[opp], oppVsY: ly.totals[opp] });
    for (let p = 0; p < 2; p++) for (let k = 0; k < ORDERS_PER_PLAYING; k++) {
      const rx = lx.playings[p].rows[k], ry = ly.playings[p].rows[k];
      const xWon = rx.winnerId === xId, yWon = ry.winnerId === yId;
      const xProfit = xWon ? rx.profit : 0, yProfit = yWon ? ry.profit : 0;
      if (xWon !== yWon || xProfit !== yProfit) {
        changed.push({ opponent: opp, seed, playing: p + 1, order: k + 1, size: rx.size,
          ceiling: rx.ceiling, xBid: rx.bids[lx.playings[p].seatBotIds.indexOf(xId)],
          yBid: ry.bids[ly.playings[p].seatBotIds.indexOf(yId)], xProfit, yProfit });
      }
    }
  }
  return { xId, yId, opponentIds, seeds, runs, changed,
    xScore, yScore, diff: yScore - xScore, xWins, yWins, draws };
}
