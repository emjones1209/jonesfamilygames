import { describe, it, expect } from 'vitest';
import { LAYOUTS, FACES, newGame, matches, kindOf, take, canTake, moves, freeTiles, hint, reshuffle, remaining, scoreFor, isFree } from './mahjongLogic';

const levels = Object.keys(LAYOUTS);

describe('Mahjong Solitaire', () => {
  it('has layouts whose tiles never overlap, and always rest on others', () => {
    expect(levels.map(l => LAYOUTS[l].places.length)).toEqual([72, 144, 144]);
    for (const l of levels) {
      const { places } = LAYOUTS[l];
      places.forEach((p, i) => {
        expect(places.some((q, j) => j !== i && q.z === p.z && Math.abs(q.x - p.x) < 2 && Math.abs(q.y - p.y) < 2)).toBe(false);
        // Every quarter of a raised tile has something under it
        if (p.z) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) expect(places.some(q => q.z === p.z - 1 && p.x + dx >= q.x && p.x + dx < q.x + 2 && p.y + dy >= q.y && p.y + dy < q.y + 2)).toBe(true);
      });
    }
  });

  it('deals the right tiles: four of each, and a full set on the big boards', () => {
    for (const l of levels) {
      const count = {};
      for (const f of newGame(l, 5).tiles) count[kindOf(f)] = (count[kindOf(f)] ?? 0) + 1;
      expect(Object.values(count).every(n => n === 4)).toBe(true);
      expect([count.f, count.s]).toEqual([4, 4]);
    }
    expect(new Set(newGame('medium', 1).tiles).size).toBe(FACES.length + 8);
    expect(newGame('hard', 9)).toEqual(newGame('hard', 9));
  });

  it('can always be cleared', () => {
    for (const l of levels) {
      for (let seed = 0; seed < 30; seed++) {
        let g = newGame(l, seed);
        for (const [a, b] of g.solution) { expect(canTake(g, a, b)).toBe(true); g = take(g, a, b); }
        expect(remaining(g)).toBe(0);
      }
    }
  });

  it('only frees a tile with nothing on it and an open side', () => {
    const { places } = LAYOUTS.easy, all = () => true;
    const at = (x, y, z) => places.findIndex(p => p.x === x && p.y === y && p.z === z);
    expect(isFree(places, all, at(0, 0, 0))).toBe(true);
    expect(isFree(places, all, at(2, 0, 0))).toBe(false);          // hemmed in
    expect(isFree(places, i => i !== at(0, 0, 0), at(2, 0, 0))).toBe(true);
    expect(isFree(places, i => ![at(3, 2, 1)].includes(i), at(3, 2, 1))).toBe(false);   // not there any more
    const g = newGame('easy', 3), free = freeTiles(g);
    const [a] = free, b = g.tiles.findIndex((f, i) => i !== a && !free.includes(i) && matches(f, g.tiles[a]));
    if (b >= 0) expect(take(g, a, b)).toBe(g);
    expect(canTake(g, a, a)).toBe(false);
  });

  it('matches flowers with flowers and seasons with seasons', () => {
    expect(matches('f1', 'f3')).toBe(true);
    expect(matches('s1', 's4')).toBe(true);
    expect(matches('f1', 's1')).toBe(false);
    expect(matches('c1', 'c2')).toBe(false);
  });

  /** Plays by the hints alone, shuffling when stuck. */
  const play = g => {
    let shuffles = 0;
    while (remaining(g)) {
      const pair = hint(g);
      if (pair) { g = take(g, ...pair); continue; }
      const mixed = reshuffle(g);
      if (!mixed) return { stuck: true, shuffles };
      expect(mixed.tiles.filter(Boolean).sort()).toEqual(g.tiles.filter(Boolean).sort());
      expect(moves(mixed).length).toBeGreaterThan(0);
      g = mixed;
      if (++shuffles > 20) throw new Error('shuffling for ever');
    }
    return { stuck: false, shuffles };
  };
  it('hints and shuffles get you to the end, most of the time', () => {
    const results = levels.flatMap(l => Array.from({ length: 12 }, (_, seed) => play(newGame(l, seed))));
    expect(results.filter(r => !r.stuck).length).toBeGreaterThan(results.length * 0.6);
  }, 30000);

  it('scores less for hints, shuffles and dawdling', () => {
    const g = newGame('medium', 1);
    expect(scoreFor({ ...g, seconds: 300 })).toBeGreaterThan(scoreFor({ ...g, seconds: 900 }));
    expect(scoreFor({ ...g, hints: 3 })).toBeLessThan(scoreFor(g));
    expect(scoreFor({ ...g, seconds: 99999, hints: 99 })).toBe(100);
  });
});
