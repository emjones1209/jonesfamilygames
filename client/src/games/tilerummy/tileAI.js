/**
 * Tile Rummy's computer players (and the Suggest button).
 *
 * A turn is planned as the whole table afterwards: the sets already there
 * (changed or not) and any new ones, using at least one tile from the hand.
 *
 *   easy   — puts down sets from its own hand, nothing more
 *   medium — …and adds tiles to the sets on the table ("laying off"), and
 *            now and then rearranges a set or two
 *   hard   — …and rearranges the table much more: splits runs, borrows tiles
 *            from sets that can spare them, swaps out jokers, to get rid of
 *            as many tiles as it can
 *
 * At the heart of it is `solve`: given tiles that must all end up in sets (the
 * table's) and tiles that may (the hand's), find sets that use every one of
 * the first and as many of the second as possible. It's a search, and it gives
 * up after a fixed amount of work (keeping the best it has found by then).
 */
import { COLORS, OPENING, meldInfo, tileValue } from './tileRules.js';

const keyOf = (color, n) => `${color}${n}`;

/**
 * Sets covering every `must` tile and as many `may` tiles as it can.
 * Returns { melds: [[tile]], used: [tile] (the `may` tiles in them) } or null.
 * opening: the `may` tiles' sets must come to at least this many points.
 */
export function solve(must, may, { budget = 20000, opening = 0 } = {}) {
  const avail = new Map();                    // 'red7' → tiles left (must-tiles first)
  const jokers = [];                          // jokers left (must-jokers first)
  const isMust = new Set(must.map(t => t.id));
  const add = t => {
    if (t.joker) { jokers.push(t); return; }
    const k = keyOf(t.color, t.n);
    if (!avail.has(k)) avail.set(k, []);
    avail.get(k).push(t);
  };
  must.forEach(add);
  may.forEach(add);
  for (const list of avail.values()) list.sort((a, b) => isMust.has(b.id) - isMust.has(a.id));
  jokers.sort((a, b) => isMust.has(b.id) - isMust.has(a.id));

  let mustLeft = must.filter(t => !t.joker).length;
  let mayLeft = may.length;
  const skipped = new Set();                 // may-tiles we've chosen to keep in hand
  const chosen = [];
  let usedMay = 0, usedValue = 0, openValue = 0;
  let best = null, bestScore = -1;
  let nodes = 0;

  const take = k => avail.get(k)?.find(t => !skipped.has(t.id)) ?? null;
  const remove = t => {
    if (t.joker) jokers.splice(jokers.indexOf(t), 1);
    else { const list = avail.get(keyOf(t.color, t.n)); list.splice(list.indexOf(t), 1); }
  };
  const restore = t => {
    if (t.joker) { if (isMust.has(t.id)) jokers.unshift(t); else jokers.push(t); return; }
    const list = avail.get(keyOf(t.color, t.n));
    if (isMust.has(t.id)) list.unshift(t); else list.push(t);
  };

  /** Sets with tile t, from what's left (each tile used at most once). */
  function setsWith(t) {
    const out = [];
    const jk = jokers.length;
    // Runs of t's colour through t (a joker wherever a tile is missing)
    for (let s = Math.max(1, t.n - 12); s <= t.n; s++) {
      const tiles = [];
      let need = 0;
      for (let v = s; v < t.n; v++) {
        const x = take(keyOf(t.color, v));
        if (!x) need++;
        tiles.push(x);
      }
      if (need > jk) continue;
      tiles.push(t);
      if (tiles.length >= 3) out.push(fill(tiles));
      for (let e = t.n + 1; e <= 13; e++) {
        const x = take(keyOf(t.color, e));
        if (!x && ++need > jk) break;
        tiles.push(x);
        if (tiles.length >= 3) out.push(fill(tiles));
      }
    }
    // Groups of t's number
    const others = COLORS.filter(c => c !== t.color).map(c => take(keyOf(c, t.n))).filter(Boolean);
    const subsets = [[]];
    for (const o of others) for (const sub of [...subsets]) subsets.push([...sub, o]);
    for (const sub of subsets) {
      for (let j = 0; j <= Math.min(2, jk); j++) {
        const size = 1 + sub.length + j;
        if (size < 3 || size > 4) continue;
        out.push(fill([t, ...sub, ...Array(j).fill(null)]));
      }
    }
    return dedupe(out.filter(Boolean));
  }

  /** Put jokers in the empty places (must-jokers first); null if the tiles aren't a set. */
  function fill(tiles) {
    let j = 0;
    const set = tiles.map(x => x ?? jokers[j++]);
    if (set.some(x => !x)) return null;
    return meldInfo(set) ? set : null;
  }

  function dedupe(sets) {
    const seen = new Set();
    return sets.filter(set => {
      const k = set.map(x => x.id).sort().join();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  const rank = set => {
    let m = 0, o = 0, j = 0;
    for (const x of set) { if (x.joker) j++; if (isMust.has(x.id)) m++; else o++; }
    return m * 2 + o - j * 3;
  };

  /** Leftover must-jokers go on the end of a run or group that has room. */
  function placeJokers(sets) {
    const left = jokers.filter(j => isMust.has(j.id));
    if (!left.length) return sets;
    const out = sets.map(s => [...s]);
    for (const j of left) {
      const home = out.find(s => meldInfo([...s, j]));
      if (!home) return null;
      home.push(j);
    }
    return out;
  }

  function record() {
    if (opening && openValue < opening) return;
    const sets = placeJokers(chosen);
    if (!sets) return;
    // Spare jokers from the hand count too, if they went in
    const score = usedMay * 1000 + usedValue;
    if (score > bestScore) {
      bestScore = score;
      best = sets.map(s => meldInfo(s).tiles);
    }
  }

  function tryWith(set, step) {
    for (const x of set) {
      remove(x);
      if (isMust.has(x.id)) { if (!x.joker) mustLeft--; } else { mayLeft--; usedMay++; usedValue += tileValue(x); }
    }
    chosen.push(set);
    const v = meldInfo(set).value;
    if (!set.some(x => isMust.has(x.id))) openValue += v;
    step();
    if (!set.some(x => isMust.has(x.id))) openValue -= v;
    chosen.pop();
    for (const x of [...set].reverse()) {
      restore(x);
      if (isMust.has(x.id)) { if (!x.joker) mustLeft++; } else { mayLeft++; usedMay--; usedValue -= tileValue(x); }
    }
  }

  function lowest(pred) {
    let pick = null;
    for (const list of avail.values()) {
      for (const x of list) {
        if (!pred(x) || skipped.has(x.id)) continue;
        if (!pick || x.n < pick.n || (x.n === pick.n && COLORS.indexOf(x.color) < COLORS.indexOf(pick.color))) pick = x;
      }
    }
    return pick;
  }

  function search() {
    if (++nodes > budget) return;
    if ((usedMay + mayLeft) * 1000 + 999 <= bestScore) return;      // can't beat what we have
    if (mustLeft > 0) {
      const t = lowest(x => isMust.has(x.id));
      const sets = setsWith(t).sort((a, b) => rank(b) - rank(a));
      for (const set of sets) {
        tryWith(set, search);
        if (nodes > budget) return;
      }
      return;
    }
    // Every must-tile is in a set: now sets from the may-tiles
    const t = lowest(x => !isMust.has(x.id));
    if (!t) { record(); return; }
    const sets = setsWith(t).sort((a, b) => rank(b) - rank(a));
    for (const set of sets) {
      tryWith(set, search);
      if (nodes > budget) return;
    }
    // …or keep t in hand
    skipped.add(t.id);
    mayLeft--;
    search();
    mayLeft++;
    skipped.delete(t.id);
  }

  search();
  if (!best) return null;
  const used = best.flat().filter(x => !isMust.has(x.id));
  return { melds: best, used };
}

// ── Plans ────────────────────────────────────────────────────────────────────
const ids = sets => sets.map(set => set.map(t => t.id));

/** Add hand tiles to the ends of sets (or a 4th to a group) while any will go. */
function layOff(sets, hand) {
  const out = sets.map(s => [...s]);
  let left = [...hand];
  let moved = true;
  while (moved) {
    moved = false;
    // Real tiles first; a joker only if it's the last tile (going out)
    for (const t of [...left].sort((a, b) => !!a.joker - !!b.joker)) {
      if (t.joker && left.length > 1) continue;
      const home = out.find(s => meldInfo([...s, t]));
      if (home) {
        home.push(t);
        left = left.filter(x => x !== t);
        moved = true;
      }
    }
  }
  return { sets: out.map(s => meldInfo(s).tiles), left };
}

/**
 * Table sets a hand tile might work with: a run whose numbers it's close to (in
 * its own colour to join it, in another to take a tile out for a group), a
 * group of its number (or with a tile of its colour close by, for a run), and
 * any set holding a joker.
 */
function nearby(table, hand) {
  const close = (a, b) => Math.abs(a - b) <= 2;
  return table.map((set, i) => {
    const info = meldInfo(set);
    let score = set.some(t => t.joker) ? 2 : 0;
    for (const h of hand) {
      if (h.joker) continue;
      if (info.kind === 'group') {
        if (h.n === info.n) score += 2;
        else if (close(h.n, info.n) && set.some(t => t.color === h.color)) score += 1;
      } else {
        const color = set.find(t => !t.joker).color, end = info.start + set.length - 1;
        if (h.n >= info.start - 2 && h.n <= end + 2) score += h.color === color ? 2 : 1;
      }
    }
    return { i, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
}

/**
 * The robot's turn: { melds: [[id]] } (the whole table afterwards) or null to draw.
 * @param table  [[tile]] the sets on the table
 * @param hand   [tile]
 * @param opened whether this player has made their opening play yet
 */
export function planTurn(table, hand, opened, level = 'medium', rng = Math.random) {
  if (!opened) {
    // The opening play: sets from the hand alone, worth 30 or more; the table isn't touched
    const plan = solve([], hand, { budget: level === 'easy' ? 600 : 8000, opening: OPENING });
    if (!plan) return null;
    return { melds: [...ids(table), ...ids(plan.melds)], played: plan.used.length };
  }

  // Sets from the hand
  const own = solve([], hand, { budget: level === 'easy' ? 600 : 8000 });
  let sets = [...table, ...(own?.melds ?? [])];
  let left = own ? hand.filter(t => !own.used.includes(t)) : hand;
  if (level === 'easy') {
    // (now and then an easy robot does lay a tile off)
    if (rng() < 0.3) ({ sets, left } = layOff(sets, left));
  } else {
    ({ sets, left } = layOff(sets, left));
  }
  let best = { sets, played: hand.length - left.length };

  if (level !== 'easy') {
    // Rearrange the sets near the hand's tiles, with the whole hand to play from
    // (hard looks further and harder than medium)
    const near = nearby(table, hand).slice(0, level === 'hard' ? 8 : 2).map(x => x.i);
    if (near.length) {
      const must = near.flatMap(i => table[i]);
      const plan = solve(must, hand, { budget: level === 'hard' ? 25000 : 1500 });
      if (plan) {
        const kept = table.filter((_, i) => !near.includes(i));
        const rest = hand.filter(t => !plan.used.includes(t));
        const after = layOff([...kept, ...plan.melds], rest);
        const played = hand.length - after.left.length;
        if (played > best.played) best = { sets: after.sets, played };
      }
    }
  }
  if (!best.played) return null;
  return { melds: ids(best.sets), played: best.played };
}
