/**
 * Mahjong Solitaire as pure functions: layouts, deals that can always be
 * cleared, which tiles are free, and hints.
 *
 * A place is { x, y, z }: x and y count in half tiles (a tile covers 2 × 2, so
 * layers can sit half a tile over), and z is the layer. A tile is free when
 * nothing lies on top of it, and its left or its right side is open.
 */
import { seededRandom } from '../wordsearch/wordSearchLogic.js';

// ── Layouts ──────────────────────────────────────────────────────────────────
const row = (x, y, z, n) => Array.from({ length: n }, (_, i) => ({ x: x + i * 2, y, z }));
const block = (x, y, z, cols, rows) => Array.from({ length: rows }, (_, r) => row(x, y + r * 2, z, cols)).flat();

const garden = [...block(0, 0, 0, 8, 6), ...block(3, 2, 1, 5, 4), ...block(6, 4, 2, 2, 2)];
const turtle = [
  // The bottom layer: rows of 12, 8, 10, 12, 12, 10, 8 and 12, with a tile to the left and two to the right
  ...[12, 8, 10, 12, 12, 10, 8, 12].flatMap((n, r) => row(2 + (12 - n), r * 2, 0, n)),
  { x: 0, y: 7, z: 0 }, { x: 26, y: 7, z: 0 }, { x: 28, y: 7, z: 0 },
  ...block(8, 2, 1, 6, 6), ...block(10, 4, 2, 4, 4), ...block(12, 6, 3, 2, 2), { x: 13, y: 7, z: 4 },
];
const wall = [...block(0, 0, 0, 12, 6), ...block(2, 2, 1, 10, 4), ...block(4, 4, 2, 8, 2), ...block(6, 4, 3, 6, 2), ...block(8, 5, 4, 4, 1)];

export const LAYOUTS = {
  easy: { label: 'Garden', note: '72 tiles', places: garden, base: 1000, par: 300 },
  medium: { label: 'Turtle', note: '144 tiles, the classic', places: turtle, base: 2000, par: 720 },
  hard: { label: 'Great Wall', note: '144 tiles, stacked high', places: wall, base: 3000, par: 840 },
};

// ── Tiles ────────────────────────────────────────────────────────────────────
const nine = suit => Array.from({ length: 9 }, (_, i) => `${suit}${i + 1}`);
/** The 34 ordinary faces, four of each in a full set: circles, bamboo, characters, winds and dragons. */
export const FACES = [...nine('c'), ...nine('b'), ...nine('k'), 'wE', 'wS', 'wW', 'wN', 'dR', 'dG', 'dW'];
const FLOWERS = ['f1', 'f2', 'f3', 'f4'], SEASONS = ['s1', 's2', 's3', 's4'];
/** Two tiles match if they're the same; any flower goes with any flower, and any season with any season. */
export const kindOf = face => (face[0] === 'f' || face[0] === 's' ? face[0] : face);
export const matches = (a, b) => kindOf(a) === kindOf(b);

const shuffled = (list, rng) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** The pairs of matching faces for a board of this many tiles. */
function pairsFor(tiles, rng) {
  const [f1, f2, f3, f4] = shuffled(FLOWERS, rng), [s1, s2, s3, s4] = shuffled(SEASONS, rng);
  const special = [[f1, f2], [f3, f4], [s1, s2], [s3, s4]];
  const fours = (tiles / 2 - special.length) / 2;                 // (a smaller board uses fewer of the ordinary faces)
  return [...special, ...shuffled(FACES, rng).slice(0, fours).flatMap(f => [[f, f], [f, f]])];
}

// ── Free tiles ───────────────────────────────────────────────────────────────
const near = (a, b) => Math.abs(a - b) < 2;
const neighbours = new Map();
/** For each place: the places that lie on it, and those that touch its left and right sides. */
function around(places) {
  if (!neighbours.has(places)) {
    const find = test => places.map((_, j) => j).filter(j => test(places[j]));
    neighbours.set(places, places.map(p => ({
      above: find(q => q.z === p.z + 1 && near(q.x, p.x) && near(q.y, p.y)),
      left: find(q => q.z === p.z && q.x === p.x - 2 && near(q.y, p.y)),
      right: find(q => q.z === p.z && q.x === p.x + 2 && near(q.y, p.y)),
    })));
  }
  return neighbours.get(places);
}
/** `there(i)`: is there still a tile in place i? */
export function isFree(places, there, i) {
  const { above, left, right } = around(places)[i];
  return there(i) && !above.some(there) && (!left.some(there) || !right.some(there));
}

// ── Dealing ──────────────────────────────────────────────────────────────────
/**
 * Puts these pairs of faces into these places so that they can all be cleared:
 * it clears the empty layout two free places at a time, giving each two a
 * matching pair. Returns { faces (place → face), order (the pairs of places,
 * a way to win) }, or null if it couldn't (two tiles left in one stack, say).
 */
function fill(places, spots, pairs, rng, tries = 200) {
  for (let t = 0; t < tries; t++) {
    const left = new Set(spots), there = i => left.has(i);
    const faces = {}, order = [];
    for (const pair of shuffled(pairs, rng)) {
      const free = shuffled([...left].filter(i => isFree(places, there, i)), rng);
      if (free.length < 2) break;
      const [a, b] = free;
      [faces[a], faces[b]] = pair;
      left.delete(a); left.delete(b);
      order.push([a, b]);
    }
    if (!left.size) return { faces, order };
  }
  return null;
}

/** A new game: tiles[i] is the face in the layout's place i, or null once it's gone. */
export function newGame(level, seed = Math.floor(Math.random() * 2 ** 32)) {
  const { places } = LAYOUTS[level];
  const rng = seededRandom(seed);
  const { faces, order } = fill(places, places.map((_, i) => i), pairsFor(places.length, rng), rng);
  return { level, tiles: places.map((_, i) => faces[i]), solution: order, seconds: 0, hints: 0, shuffles: 0 };
}

// ── Playing ──────────────────────────────────────────────────────────────────
const placesOf = g => LAYOUTS[g.level].places;
export const remaining = g => g.tiles.filter(Boolean).length;
export const freeTiles = g => g.tiles.map((_, i) => i).filter(i => isFree(placesOf(g), j => !!g.tiles[j], i));

/** Every pair that could be taken now. */
export function moves(g) {
  const free = freeTiles(g);
  return free.flatMap((a, n) => free.slice(n + 1).filter(b => matches(g.tiles[a], g.tiles[b])).map(b => [a, b]));
}
export const canTake = (g, a, b) => a !== b && !!g.tiles[a] && !!g.tiles[b] && matches(g.tiles[a], g.tiles[b])
  && [a, b].every(i => isFree(placesOf(g), j => !!g.tiles[j], i));
export const take = (g, a, b) => (canTake(g, a, b) ? { ...g, tiles: g.tiles.map((f, i) => (i === a || i === b ? null : f)) } : g);

/**
 * A good pair to take, or null: when all that's left of a kind is free, taking
 * them can't do any harm; otherwise the pair that sets the most other tiles free.
 */
export function hint(g) {
  const all = moves(g);
  const count = kind => g.tiles.filter(f => f && kindOf(f) === kind).length;
  const free = freeTiles(g);
  const worth = ([a, b]) => {
    const kind = kindOf(g.tiles[a]), left = count(kind);
    const safe = free.filter(i => kindOf(g.tiles[i]) === kind).length === left;
    return (safe ? 100 : 0) + freeTiles(take(g, a, b)).length;
  };
  return all.map(pair => ({ pair, w: worth(pair) })).sort((x, y) => y.w - x.w)[0]?.pair ?? null;
}

/** Mixes up the tiles that are left, so that they can all be cleared. Null if no mix could be (then Undo is the way out). */
export function reshuffle(g, rng = Math.random) {
  const spots = g.tiles.map((f, i) => (f ? i : -1)).filter(i => i >= 0);
  const byKind = {};
  for (const i of spots) (byKind[kindOf(g.tiles[i])] ??= []).push(g.tiles[i]);
  const pairs = Object.values(byKind).flatMap(list => list.flatMap((f, i) => (i % 2 ? [[list[i - 1], f]] : [])));
  const done = fill(placesOf(g), spots, pairs, rng);
  return done && { ...g, tiles: g.tiles.map((f, i) => (f ? done.faces[i] : null)), solution: null, shuffles: g.shuffles + 1 };
}

export function scoreFor(g) {
  const { base, par } = LAYOUTS[g.level];
  const speed = Math.max(0, Math.round((base / 2) * (1 - g.seconds / (par * 2))));
  return Math.max(100, base + speed - g.hints * 50 - g.shuffles * 200);
}
