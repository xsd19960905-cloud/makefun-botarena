# BotArena — replayable sealed-bid bot duels

[[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/xsd19960905-cloud/makefun-botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/xsd19960905-cloud/makefun-botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![make.fun gate](https://makefun.gg/badges/xsd19960905-cloud/makefun-botarena/gate.svg)](https://makefun.gg/competitions/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![make.fun rank](https://makefun.gg/badges/xsd19960905-cloud/makefun-botarena/rank.svg)](https://makefun.gg/competitions/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Autonomous bot strategies compete in replayable duels. Watch a duel live, replay a loss
order by order from its seed, run a round-robin leaderboard, and compare two versions of
your bot on identical tasks.

## The discipline: sealed-bid delivery orders

- A duel has exactly 30 delivery orders. Each needs 1–5 capacity units and pays at most
  8–28 points (the ceiling).
- Each bot starts each playing with 24 capacity units. Cost is 3 points per unit.
- On every order both bots see the size, the ceiling and their own remaining capacity,
  and submit one hidden integer bid, or pass.
- A bid is valid only if it is above cost, not above the ceiling, and the bot has enough
  capacity left. The lowest valid bid wins; on equal bids **seat 0 has fixed priority**
  (shown in the app). No valid bid: the order goes to nobody.
- The winner spends the capacity and earns its bid minus its cost.
- The same order sequence is played twice with seats swapped. Higher total wins; equal
  totals are a draw.
- Deterministic: same seed + same bots = byte-identical duel log. The seed and a short
  log hash are shown on the Arena and Replay screens.

Built-in bots: **Sprint** (cost + 2, wins volume), **Sprint v2**, **Marge** (bids for
margin), **Taktik** (adapts to capacity vs orders left), **Taktik v2**, and
**Zufall-fix** (seeded pseudo-random).

## Open the app

No build step, no network. Serve `game/` with any static server and open it in desktop
Chrome:

```sh
python3 -m http.server 8080 -d game
# open http://localhost:8080
```

(ES modules do not load from `file://`, so use the static server.)

Screens: **Arena** (pick bot A, bot B, seed; play / pause / step forward and back),
**Replay** (open a duel from its seed, step through, see why each order was won or lost),
**Leaderboard** (round-robin, both seat orders, W/D/L, league points 3/1, average score),
**Version comparison** (X vs Y against the same three opponents on the same seeds, with
the orders whose result changed), **Developer** (bot interface, JSON export/import of a
full duel log).

## Bot interface

A bot is a JavaScript object with a `bid(state)` function. It receives the visible state
and returns an integer bid, or `null` to pass:

```js
const myBot = {
  id: 'my-bot', name: 'MyBot', color: '#ffffff', blurb: 'What it does.',
  bid(state) {
    // state: { seed, playing, orderIndex, ordersLeft, size, ceiling,
    //          costPerUnit: 3, cost, capacityLeft, score, seat, rng }
    if (state.capacityLeft < state.size) return null;
    return state.cost + 2; // valid only if cost < bid <= ceiling
  },
};
```

Use `state.rng()` (seeded per duel, playing, seat and bot) instead of `Math.random()`,
or replays will not reproduce.

## Add a bot

Append your bot object to the `BOTS` array in `game/engine.js`. It then appears in every
picker, the leaderboard and version comparison automatically — no other wiring.

## Tests

```sh
node --test tests/engine.test.mjs
```

Covers determinism, seat swap, tie priority, no-valid-bid orders, bid validity, capacity
and profit accounting, log export/import, leaderboard and comparison.

## Entry program

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to `/output`
and writes `dossier.json` with `buildDossier` from `vendor/makefun-game.ts`, unchanged.
Locally: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

MIT licensed — see `LICENSE`. No third-party libraries.
