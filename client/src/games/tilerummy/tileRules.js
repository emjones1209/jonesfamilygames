/**
 * Tile Rummy: the tiles, and what makes a set.
 *
 * 106 tiles: the numbers 1 to 13 in four colours, two of each, and two jokers.
 * A set is three or more tiles, either
 *   a GROUP — one number in different colours (3 or 4 tiles), or
 *   a RUN   — one colour, numbers in a row (3 to 13 tiles; 13 doesn't go round to 1).
 * A joker stands in for any tile a set needs. A set can't be only jokers.
 */

export const COLORS = ['red', 'blue', 'orange', 'black'];
export const JOKER_VALUE = 30;               // what a joker left in your hand costs you
export const OPENING = 30;                   // your first sets must come to this many points

/** A fresh set of tiles (ids: 'red7a', 'red7b', …, 'joker1', 'joker2'). */
export function buildTiles() {
  const tiles = [];
  for (const color of COLORS) {
    for (let n = 1; n <= 13; n++) for (const copy of ['a', 'b']) tiles.push({ id: `${color}${n}${copy}`, color, n });
  }
  tiles.push({ id: 'joker1', joker: true }, { id: 'joker2', joker: true });
  return tiles;
}

/** Every tile, by id (the tiles never change, so anyone can look one up). */
export const TILE = Object.fromEntries(buildTiles().map(t => [t.id, t]));

/** What a tile left in your hand costs at the end: its number, or 30 for a joker. */
export const tileValue = t => (t.joker ? JOKER_VALUE : t.n);
export const handValue = tiles => tiles.reduce((sum, t) => sum + tileValue(t), 0);

export const tileName = t => (t.joker ? 'joker' : `${t.color} ${t.n}`);

/**
 * A run of one colour from `tiles` (jokers filling gaps), in order, or null.
 * Jokers that aren't needed for a gap go on the top end (or the bottom, if the
 * run already reaches 13). value: what the run's tiles count for.
 */
function asRun(tiles) {
  const real = tiles.filter(t => !t.joker);
  const jokers = tiles.filter(t => t.joker);
  if (!real.length) return null;
  const color = real[0].color;
  if (real.some(t => t.color !== color)) return null;
  const sorted = [...real].sort((a, b) => a.n - b.n);
  for (let i = 1; i < sorted.length; i++) if (sorted[i].n === sorted[i - 1].n) return null;
  const lo = sorted[0].n, hi = sorted[sorted.length - 1].n;
  const gaps = hi - lo + 1 - sorted.length;
  if (gaps > jokers.length) return null;
  const spare = jokers.length - gaps;
  const len = tiles.length;
  if (len > 13) return null;
  // Spare jokers extend the run: upwards as far as 13, then downwards
  const up = Math.min(spare, 13 - hi);
  const start = lo - (spare - up);
  if (start < 1) return null;
  const out = [];
  let j = 0, r = 0;
  for (let n = start; n < start + len; n++) {
    if (r < sorted.length && sorted[r].n === n) out.push(sorted[r++]);
    else out.push(jokers[j++]);
  }
  return { kind: 'run', tiles: out, start, value: len * start + (len * (len - 1)) / 2 };
}

/** A group of one number in different colours (jokers filling in), or null. */
function asGroup(tiles) {
  const real = tiles.filter(t => !t.joker);
  if (!real.length || tiles.length > 4) return null;
  const n = real[0].n;
  if (real.some(t => t.n !== n)) return null;
  if (new Set(real.map(t => t.color)).size !== real.length) return null;
  const order = [...real].sort((a, b) => COLORS.indexOf(a.color) - COLORS.indexOf(b.color));
  return { kind: 'group', tiles: [...order, ...tiles.filter(t => t.joker)], n, value: n * tiles.length };
}

/**
 * Is this a set? Returns { kind: 'group' | 'run', tiles (in order), value } or
 * null. When the tiles could make either (a joker, a joker and a 5), the one
 * worth more is chosen.
 */
export function meldInfo(tiles) {
  if (tiles.length < 3) return null;
  const run = asRun(tiles), group = asGroup(tiles);
  if (run && group) return group.value > run.value ? group : run;
  return run ?? group;
}

export const isMeld = tiles => meldInfo(tiles) != null;

/** A set's tiles in the order they're shown (as they came if it isn't a set yet). */
export const arrange = tiles => meldInfo(tiles)?.tiles ?? tiles;

/** Why these tiles aren't a set yet, in a few words (or null if they are). */
export function whyNotMeld(tiles) {
  if (meldInfo(tiles)) return null;
  if (tiles.length < 3) return 'a set needs 3 tiles';
  const real = tiles.filter(t => !t.joker);
  const sameNumber = real.every(t => t.n === real[0].n);
  const sameColor = real.every(t => t.color === real[0].color);
  if (sameNumber && !sameColor) return tiles.length > 4 ? 'a group has at most 4 tiles' : 'a group needs different colours';
  if (sameColor) return 'a run needs numbers in a row';
  return 'mixed colours and numbers';
}

/** Tiles in rack order: by colour then number ('color'), or by number then colour ('number'). Jokers last. */
export function sortTiles(tiles, by = 'color') {
  const key = t => (t.joker ? [99, 99] : by === 'color' ? [COLORS.indexOf(t.color), t.n] : [t.n, COLORS.indexOf(t.color)]);
  return [...tiles].sort((a, b) => {
    const [a1, a2] = key(a), [b1, b2] = key(b);
    return a1 - b1 || a2 - b2 || (a.id < b.id ? -1 : 1);
  });
}
