// BotArena UI: Arena live duel, Replay, Leaderboard, Version comparison, Developer page.
// All screens render from the real engine in engine.js — no hard-coded results.
import { BOTS, botById, runDuel, runLeaderboard, compareVersions,
  exportDuelLogJson, importDuelLogJson, START_CAPACITY } from './engine.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function fillBotPicker(el, selected) {
  el.innerHTML = BOTS.map((b) =>
    `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${esc(b.name)}</option>`).join('');
}

// Flat view of a duel: 60 rows (playing 1 orders 1-30, then playing 2, seats swapped).
function flatRows(log) {
  return log.playings.flatMap((p) => p.rows.map((r) => ({ ...r, seatBotIds: p.seatBotIds })));
}

function seedHashBanner(log, huge) {
  return `<div class="seedhash${huge ? ' huge' : ''}">
    <span><span class="lab">Seed</span> <span class="big">${esc(log.seed)}</span></span>
    <span><span class="lab">Log hash</span> <span class="big hash">#${esc(log.hash.slice(0, 12))}</span></span>
    <span class="lab">${esc(botById(log.botA).name)} vs ${esc(botById(log.botB).name)} · seat 0 wins ties</span>
  </div>`;
}

function botCard(log, row, seat) {
  const bot = botById(row.seatBotIds[seat]);
  const bid = row.bids[seat];
  const bidHtml = bid === null ? '<span class="pass">PASS</span>'
    : row.valid[seat] ? `${bid} <small>pts</small>` : `<span class="invalid">${bid} ✗</span>`;
  const cap = row.capacityAfter[seat], score = row.scoreAfter[seat];
  return `<div class="card${row.winnerSeat === seat ? ' win' : ''}">
    <div class="seat">Seat ${seat}${seat === 0 ? ' · tie priority' : ''}${row.winnerSeat === seat ? ' · ★ wins order' : ''}</div>
    <div class="botname" style="color:${bot.color}">${esc(bot.name)}</div>
    <div class="bid">${bidHtml}</div>
    <div>Capacity left <b>${cap}</b> / ${START_CAPACITY}</div>
    <div class="bar"><i style="width:${(cap / START_CAPACITY) * 100}%;background:${bot.color}"></i></div>
    <div class="stats"><span>Score <b>${score}</b></span>
    <span>${row.winnerSeat === seat ? 'Profit +' + row.profit : ''}</span></div>
  </div>`;
}

function stageHtml(log, step, huge) {
  const rows = flatRows(log);
  const row = rows[Math.min(step, rows.length - 1)];
  const done = step >= rows.length - 1;
  const strip = rows.map((r, i) => {
    const cls = i > step ? '' : r.winnerSeat === null ? 'wn' : 'w' + r.winnerSeat;
    return `<i class="${cls}${i === step ? ' cur' : ''}" title="Playing ${r.playing} order ${r.index + 1}">${r.index + 1}</i>`;
  }).join('');
  const verdict = done
    ? `<div class="reason">Duel over — totals: ${esc(botById(log.botA).name)} <b>${log.totals[log.botA]}</b> ·
       ${esc(botById(log.botB).name)} <b>${log.totals[log.botB]}</b> ·
       ${log.winnerId ? '🏆 ' + esc(botById(log.winnerId).name) + ' wins the duel' : 'Draw'}</div>` : '';
  return seedHashBanner(log, huge) + `
  <div class="versus">
    ${botCard(log, row, 0)}
    <div class="card ordercard">
      <div class="onum">Playing ${row.playing} of 2 · Order ${row.index + 1} of 30</div>
      <div class="osize">${row.size} units</div>
      <div class="ometa">Ceiling <b>${row.ceiling}</b> pts · Cost <b>${row.cost}</b> (3/unit)<br>
      Valid bid: above ${row.cost}, at most ${row.ceiling}</div>
    </div>
    ${botCard(log, row, 1)}
  </div>
  <div class="reason${row.winnerSeat === null ? ' none' : ''}">${esc(row.reason)}</div>
  ${verdict}
  <div class="strip">${strip}</div>`;
}

// --- Arena ---
let arena = { log: null, step: 0, timer: null };
function arenaRender() { $('arena-stage').innerHTML = stageHtml(arena.log, arena.step, false); }
function arenaNew(step = 0) {
  arena.log = runDuel($('arena-a').value, $('arena-b').value, $('arena-seed').value || '42');
  arena.step = step; arenaPause(); arenaRender();
}
function arenaPause() {
  if (arena.timer) { clearInterval(arena.timer); arena.timer = null; $('arena-play').textContent = '▶ Play'; }
}
$('arena-new').onclick = () => arenaNew(0);
$('arena-step').onclick = () => { arenaPause(); arena.step = Math.min(59, arena.step + 1); arenaRender(); };
$('arena-back').onclick = () => { arenaPause(); arena.step = Math.max(0, arena.step - 1); arenaRender(); };
$('arena-play').onclick = () => {
  if (arena.timer) return arenaPause();
  if (arena.step >= 59) arena.step = 0;
  $('arena-play').textContent = '⏸ Pause';
  arena.timer = setInterval(() => {
    arena.step++;
    if (arena.step >= 59) { arena.step = 59; arenaPause(); }
    arenaRender();
  }, 650);
};

// --- Replay ---
let replay = { log: null, step: 0 };
function replayRender() { $('replay-stage').innerHTML = stageHtml(replay.log, replay.step, true); }
function replayOpen(step = 0) {
  replay.log = runDuel($('replay-a').value, $('replay-b').value, $('replay-seed').value || '42');
  replay.step = step; replayRender();
}
$('replay-open').onclick = () => replayOpen(0);
$('replay-step').onclick = () => { replay.step = Math.min(59, replay.step + 1); replayRender(); };
$('replay-back').onclick = () => { replay.step = Math.max(0, replay.step - 1); replayRender(); };

// --- Leaderboard ---
function renderLeaderboard() {
  const rows = runLeaderboard();
  $('leaderboard-stage').innerHTML = `<table><tr><th># Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>
    <th>League points</th><th>Average score</th></tr>` + rows.map((t, i) =>
    `<tr><td><span class="dot" style="background:${botById(t.id).color}"></span>${i + 1}. ${esc(t.name)}</td>
     <td>${t.played}</td><td>${t.wins}</td><td>${t.draws}</td><td>${t.losses}</td>
     <td><b>${t.points}</b></td><td>${t.averageScore.toFixed(1)}</td></tr>`).join('') + '</table>';
}

// --- Version comparison ---
function renderCompare() {
  const x = $('compare-x').value, y = $('compare-y').value;
  const opponents = BOTS.filter((b) => b.id !== x && b.id !== y).slice(0, 3).map((b) => b.id);
  const c = compareVersions(x, y, opponents);
  const xn = botById(x).name, yn = botById(y).name;
  $('compare-stage').innerHTML = `
    <p class="diff">${esc(yn)} − ${esc(xn)} = <span class="${c.diff >= 0 ? 'pos' : 'neg'}">${c.diff >= 0 ? '+' : ''}${c.diff} pts</span>
    <span class="note">(${esc(xn)} ${c.xScore} pts, ${c.xWins} duel wins · ${esc(yn)} ${c.yScore} pts, ${c.yWins} duel wins · ${c.draws} draws,
    vs ${opponents.map((o) => esc(botById(o).name)).join(', ')})</span></p>
    <table><tr><th>Opponent</th><th>Seed</th><th>${esc(xn)} total</th><th>${esc(yn)} total</th><th>Difference</th></tr>
    ${c.runs.map((r) => `<tr><td>${esc(botById(r.opponent).name)}</td><td>${esc(r.seed)}</td>
      <td>${r.xTotal}</td><td>${r.yTotal}</td><td>${r.yTotal - r.xTotal >= 0 ? '+' : ''}${r.yTotal - r.xTotal}</td></tr>`).join('')}
    </table>
    <h3>Orders where the result changed (${c.changed.length})</h3>
    <div class="changed"><table><tr><th>Opponent</th><th>Seed</th><th>Playing</th><th>Order</th><th>Size</th>
    <th>Ceiling</th><th>${esc(xn)} bid → profit</th><th>${esc(yn)} bid → profit</th></tr>
    ${c.changed.map((r) => `<tr><td>${esc(botById(r.opponent).name)}</td><td>${esc(r.seed)}</td><td>${r.playing}</td>
      <td>${r.order}</td><td>${r.size}</td><td>${r.ceiling}</td>
      <td>${r.xBid ?? 'pass'} → ${r.xProfit}</td><td>${r.yBid ?? 'pass'} → ${r.yProfit}</td></tr>`).join('')}
    </table></div>`;
}
$('compare-run').onclick = renderCompare;

// --- Developer: export / import duel log JSON ---
$('dev-export').onclick = () => {
  $('dev-json').value = exportDuelLogJson(arena.log);
  $('dev-msg').textContent = 'Exported duel seed ' + arena.log.seed + ', hash #' + arena.log.hash.slice(0, 12) + '.';
};
$('dev-import').onclick = () => {
  try {
    replay.log = importDuelLogJson($('dev-json').value);
    replay.step = 0;
    $('replay-a').value = replay.log.botA; $('replay-b').value = replay.log.botB;
    $('replay-seed').value = replay.log.seed;
    replayRender(); showScreen('replay');
  } catch (err) { $('dev-msg').textContent = 'Import failed: ' + err.message; }
};
$('bot-list').innerHTML = '<h3>Built-in bots</h3>' + BOTS.map((b) =>
  `<div class="botrow"><b style="color:${b.color}">${esc(b.name)}</b> — ${esc(b.blurb)}</div>`).join('');

// --- Tabs + deep links (?screen=replay&step=17, used for screenshots) ---
function showScreen(name) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === 'screen-' + name));
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.screen === name));
}
document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => showScreen(b.dataset.screen); });

fillBotPicker($('arena-a'), 'sprint'); fillBotPicker($('arena-b'), 'taktik');
fillBotPicker($('replay-a'), 'sprint'); fillBotPicker($('replay-b'), 'taktik');
fillBotPicker($('compare-x'), 'taktik'); fillBotPicker($('compare-y'), 'taktik-v2');
const q = new URLSearchParams(location.search);
if (q.get('seed')) { $('arena-seed').value = q.get('seed'); $('replay-seed').value = q.get('seed'); }
arenaNew(Math.min(59, Math.max(0, parseInt(q.get('step') || '0', 10) || 0)));
replayOpen(Math.min(59, Math.max(0, parseInt(q.get('step') || '0', 10) || 0)));
renderLeaderboard();
renderCompare();
if (q.get('screen')) showScreen(q.get('screen'));
