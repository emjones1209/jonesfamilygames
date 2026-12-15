/**
 * Makes the Garden Match level table for levels 101-1000 (MORE_LEVELS in
 * src/games/match3/match3Logic.js), or re-tunes levels 1-100.
 *
 * From level 450 new things arrive, each with an easy level to learn it on
 * and then mixed in with the rest: stones at 450, holes (garden shapes) at
 * 461, two goals at once at 481, acorns at 501 and vines at 541.
 *
 * Each level's goal type, blocker layout and moves follow a fixed plan; its
 * target is then set by simulating a player who makes the best match they can
 * see (the same choice as the in-game hint) many times over, and picking the
 * target that player reaches in the wanted share of games. For clear, acorn
 * and two-goal levels the target is fixed by the plan, so the moves are tuned
 * instead.
 *
 *   node scripts/tuneMatch3Levels.mjs [--from 101] [--to 1000] [--trials 300] [--wins file]
 *
 * Prints the table to paste into MORE_LEVELS. Re-run it after changing the
 * board rules (scoring, specials), as they change how hard every level is.
 *
 * Levels 1-100 are written out by hand, so they keep their goal type, blockers
 * and moves (clear levels: their target), and need a --wins file with lines
 * `id share` saying how often the player should win each one: measure that
 * under the old rules first to keep their difficulty. The lines printed for
 * them give the new target (or moves) to copy into LEVELS.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { readFileSync } from 'node:fs';
import * as L from '../src/games/match3/match3Logic.js';

const PER_CHAPTER = 20;
const FIRST = 101;
// Goal types through each ten levels, as in levels 51-100
const PATTERN = ['score', 'collect', 'score', 'clear', 'collect', 'score', 'collect', 'clear', 'score', 'collect'];
const MAX_CLEAR_MOVES = 45;
const MAX_TUNED_MOVES = 50;    // acorn and two-goal levels
// Levels from here on are planned with the new things below
const NEW_FROM = 450;
const STONES = 450, HOLES = 461, TWO_GOALS = 481, ACORNS = 501, VINES = 541;
// The level that brings in each new thing is an easy one, with only that
const INTRO = { [STONES]: 'clear', [HOLES]: 'score', [TWO_GOALS]: 'two', [ACORNS]: 'acorns', [VINES]: 'clear' };
// Goal types through each ten levels once two goals and acorns have arrived
const PATTERN_TWO = ['score', 'collect', 'score', 'clear', 'collect', 'score', 'two', 'clear', 'score', 'collect'];
const PATTERN_ACORNS = ['score', 'collect', 'acorns', 'clear', 'collect', 'score', 'two', 'clear', 'score', 'collect'];
// Goals whose target is fixed, so their moves are tuned
const movesTuned = type => type === 'clear' || type === 'acorns' || type === 'two';

/** Share of games the simulated player should win: each chapter starts easier
 *  than the last one ended and builds up; later chapters are a little harder,
 *  levelling off after level 500 (the new things make up the difference). */
function wantedWins(id, type) {
  if (INTRO[id]) return 0.9;
  const c = Math.min(19, Math.floor((id - FIRST) / PER_CHAPTER)), p = (id - FIRST) % PER_CHAPTER;
  const start = 0.66 - 0.005 * c, end = 0.40 - 0.006 * c;
  const w = start + (end - start) * p / (PER_CHAPTER - 1);
  // Clear levels are breathers; acorn levels a little easier than most
  return type === 'clear' ? Math.min(0.85, w + 0.22) : type === 'acorns' ? Math.min(0.8, w + 0.1) : w;
}

const SHAPE_NAMES = Object.keys(L.SHAPES), VINE_NAMES = Object.keys(L.VINE_PATTERNS);

/** Goal type, layout spec and goals for a level from NEW_FROM on. */
function planNew(id, base, prevShape) {
  const intro = INTRO[id];
  const type = intro ?? (id < TWO_GOALS ? PATTERN : id < ACORNS ? PATTERN_TWO : PATTERN_ACORNS)[(id - 1) % 10];
  const c = Math.floor((id - FIRST) / PER_CHAPTER);
  const flower = id % L.FLOWERS.length;
  // Which new things this level has. Just after each one arrives it's in
  // every level for a while; after that, in some. A level that brings in a
  // new thing has only that one.
  const soon = from => id >= from && id < from + 10;
  let stone = null, shape = null, vine = null;
  if (id >= STONES && !intro) {
    const s = (id * 7) % 4;
    stone = soon(STONES) ? (id % 2 ? 'somestone' : 'stone') : s === 0 ? null : s === 2 ? 'stone' : 'somestone';
  }
  if (id === STONES) stone = 'stone';
  if ((id >= HOLES && !intro && (soon(HOLES) || (id * 5) % 3 !== 0)) || id === HOLES) {
    shape = SHAPE_NAMES[(id * 3) % SHAPE_NAMES.length];
    if (shape === prevShape) shape = SHAPE_NAMES[(id * 3 + 1) % SHAPE_NAMES.length];
  }
  if ((id >= VINES && !intro && (soon(VINES) || (id * 11) % 3 === 0 || (type === 'clear' && id % 2))) || id === VINES) {
    vine = id === VINES ? 'vineCenter' : VINE_NAMES[(id * 5) % VINE_NAMES.length];
  }
  // Keep enough room for flowers
  const spec = () => [base, stone, shape, vine].filter(Boolean).join('+');
  const room = () => [...L.buildLayout(spec()).join('')].filter(ch => ch === '.').length;
  while (room() < 28 && (vine || shape)) { if (vine && id !== VINES) vine = null; else shape = null; }
  const parts = L.layoutParts(spec());
  const toBreak = parts.obstacles.length + parts.vines.length;
  // Two goals: collect and clear, two flowers, or (once they've arrived) acorns and a flower
  let goals;
  const collectValue = 12 + Math.floor(Math.min(c, 24) / 4);
  if (type === 'two') {
    const kind = id < ACORNS ? id % 2 : id % 3;
    if (kind === 0 && toBreak >= 4) goals = [{ type: 'collect', value: collectValue, flowerType: flower }, { type: 'clear' }];
    else if (kind === 2) goals = [{ type: 'acorns', value: 3 }, { type: 'collect', value: collectValue - 2, flowerType: flower }];
    else goals = [{ type: 'collect', value: collectValue - 2, flowerType: flower }, { type: 'collect', value: collectValue - 2, flowerType: (flower + 3) % L.FLOWERS.length }];
  } else if (type === 'acorns') {
    goals = [{ type: 'acorns', value: id === ACORNS ? 3 : 3 + Math.floor(Math.min(c - 20, 24) / 8) }];
  } else goals = [{ type, flowerType: flower }];
  return { type, spec: spec(), shape, goals, flower };
}

/** Goal type, layout, flower and moves for every level, before tuning.
 *  Levels before 101 come as they are, with the wanted wins from `wins`. */
function plan(from, to, wins) {
  const names = Object.keys(L.LAYOUTS);
  const levels = [];
  for (let id = from; id < Math.min(FIRST, to + 1); id++) {
    const lv = L.LEVELS[id - 1];
    if (!wins.has(id)) throw new Error(`--wins has no share for level ${id}`);
    levels.push({ id, type: lv.target.type, level: lv, goals: [lv.target], flower: lv.target.flowerType,
      moves: lv.moves, wanted: wins.get(id) });
  }
  let prev = null, prevShape = null;
  for (let id = FIRST; id <= to; id++) {
    const c = Math.floor((id - FIRST) / PER_CHAPTER), p = (id - FIRST) % PER_CHAPTER;
    const type = id >= NEW_FROM ? planNew(id, names[0], null).type : PATTERN[(id - 1) % 10];
    let k = (id * 17) % names.length;
    // Never the same layout twice in a row; clear levels want plenty of blockers
    while (names[k] === prev || (type === 'clear' && L.layoutObstacles(names[k]).length < 9)) k = (k + 1) % names.length;
    // The first levels with stones and with vines have only a few blockers
    if (id === STONES) k = names.indexOf('pairs');
    if (id === VINES) k = names.indexOf('pairs');
    prev = names[k];
    const moves = 22 + Math.round(p * 6 / (PER_CHAPTER - 1)) + Math.floor(Math.min(c, 19) / 4);
    if (id >= NEW_FROM) {
      const lv = planNew(id, names[k], prevShape);
      prevShape = lv.shape;
      if (id >= from) {
        const level = { id, target: lv.goals[0], ...(lv.goals[1] && { target2: lv.goals[1] }), ...L.layoutParts(lv.spec) };
        for (const g of lv.goals) if (g.type === 'clear') g.value = L.breakables(level);
        levels.push({ id, type: lv.type, layout: lv.spec, level, goals: lv.goals, flower: lv.flower, moves,
          wanted: wantedWins(id, lv.type) });
      }
    } else if (id >= from) {
      const level = { id, target: { type }, obstacles: L.layoutObstacles(names[k]) };
      levels.push({ id, type, layout: names[k], level, goals: [{ type, flowerType: id % L.FLOWERS.length }],
        flower: id % L.FLOWERS.length, moves, wanted: wantedWins(id, type) });
    }
  }
  return levels;
}

/** Play a level many times; return each game's progress toward its goal
 *  after `moves` moves (or, for levels whose moves are tuned, the moves it
 *  took to meet every goal). */
function simulate(lv, trials) {
  const { level, goals } = lv;
  const byMoves = movesTuned(lv.type);
  const results = [];
  for (let i = 0; i < trials; i++) {
    let b = L.initBoard(level);
    if (!L.hasValidMove(b)) b = L.reshuffleBoard(b);
    let toCome = L.levelAcorns(level) - L.countAcorns(b);
    let prog = L.newProgress(), took = Infinity;
    const limit = byMoves ? (lv.type === 'clear' ? MAX_CLEAR_MOVES : MAX_TUNED_MOVES) : lv.moves;
    for (let m = 1; m <= limit; m++) {
      const h = L.findHint(b, goals, byMoves ? prog : null);
      const res = L.playMove(b, h.r1, h.c1, h.r2, h.c2, -1, toCome);
      toCome = res.acornsToCome;
      prog = L.addProgress(prog, res);
      b = L.hasValidMove(res.board) ? res.board : L.reshuffleBoard(res.board);
      if (byMoves && goals.every(g => L.goalFraction(g, prog) >= 1)) { took = m; break; }
    }
    results.push(byMoves ? took : lv.type === 'score' ? prog.score : prog.flowers[lv.flower]);
  }
  return results.sort((a, b) => a - b);
}

function tune(lv, trials) {
  const res = simulate(lv, trials);
  const w = lv.wanted;
  if (movesTuned(lv.type)) {
    const moves = res[Math.max(0, Math.ceil(w * trials) - 1)];
    const max = lv.type === 'clear' ? MAX_CLEAR_MOVES : MAX_TUNED_MOVES;
    return { ...lv, moves: Math.min(max, Math.max(6, moves)) };
  }
  const value = res[Math.min(trials - 1, Math.floor((1 - w) * trials))];
  return { ...lv, value: lv.type === 'score' ? Math.max(100, Math.floor(value / 100) * 100) : Math.max(5, value) };
}

if (!isMainThread) {
  for (const lv of workerData.levels) {
    const { level, ...rest } = tune(lv, workerData.trials);   // eslint-disable-line no-unused-vars
    parentPort.postMessage(rest);
  }
} else {
  const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : dflt; };
  const from = arg('from', FIRST), to = arg('to', 1000), trials = arg('trials', 300);
  const winsAt = process.argv.indexOf('--wins');
  const wins = new Map(winsAt > 0
    ? readFileSync(process.argv[winsAt + 1], 'utf8').trim().split('\n').map(line => line.trim().split(/\s+/).map(Number))
    : []);
  const todo = plan(from, to, wins);
  const n = Math.max(1, availableParallelism());
  const done = new Map();
  await Promise.all(Array.from({ length: n }, (_, w) => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { levels: todo.filter((_, i) => i % n === w), trials } });
    worker.on('message', lv => { done.set(lv.id, lv); process.stderr.write(`\r${done.size}/${todo.length}`); });
    worker.on('error', reject);
    worker.on('exit', resolve);
  })));
  process.stderr.write('\n');
  // Score targets never go down within a chapter, counting its levels
  // before --from as they are now
  let best = 0, chapter = -1;
  const goalText = g => (g.type === 'score' ? `score:${g.value}` : g.type === 'collect' ? `collect:${g.value}:${g.flowerType}`
    : g.type === 'acorns' ? `acorns:${g.value}` : 'clear');
  for (const lv of todo.map(l => done.get(l.id))) {
    const c = L.CHAPTERS.findIndex(ch => lv.id >= ch.from && lv.id <= ch.to);
    if (c !== chapter) {
      chapter = c;
      const first = L.CHAPTERS[c]?.from ?? lv.id;
      best = Math.max(0, ...L.LEVELS.filter(o => o.id >= first && o.id < from && o.target.type === 'score').map(o => o.target.value));
    }
    if (lv.type === 'score') { lv.value = Math.max(lv.value, best); best = lv.value; }
    const goals = lv.type === 'score' || lv.type === 'collect' ? [{ ...lv.goals[0], value: lv.value }] : lv.goals;
    console.log(`${String(lv.id).padStart(4)} ${goals.map(goalText).join('+').padEnd(22)} ${String(lv.moves).padStart(2)} ${lv.layout ?? '(as is)'}`);
  }
}
