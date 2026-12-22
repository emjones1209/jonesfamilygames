import { describe, it, expect } from 'vitest';
import { PICTURES, COLOURS } from './pictures';
import {
  UNKNOWN as U, FILLED as F, CROSSED as X, DIFFICULTIES, cluesOf, puzzleFrom, dailyPicture, solveLine, solve, isSolved, lineDone, mistakes, hint, scoreFor,
} from './nonogramLogic';

const levels = Object.keys(DIFFICULTIES);
const every = levels.flatMap(level => PICTURES[level].map(p => [level, p]));

describe('Nonograms', () => {
  it('has pictures of the right shape, in colours that exist, all different', () => {
    for (const [level, p] of every) {
      expect(p.size, p.name).toBe(DIFFICULTIES[level].size);
      expect(p.rows.length, p.name).toBe(p.size);
      expect(p.rows.every(r => r.length === p.size && [...r].every(ch => ch === '.' || COLOURS[ch])), p.name).toBe(true);
    }
    for (const level of levels) expect(new Set(PICTURES[level].map(p => p.name)).size).toBe(PICTURES[level].length);
  });

  it('can solve every picture by reasoning alone, whichever way it faces', () => {
    for (const [level, p] of every) {
      for (const flipped of [false, true]) {
        const z = puzzleFrom(p, flipped);
        expect(solve(z.clues, z.size).map(v => v === F), `${level} ${p.name}`).toEqual(z.solution);
      }
    }
  });

  it('works out clues', () => {
    const line = text => [...text].map(ch => ch === '#');
    expect(cluesOf(line('##.#.'))).toEqual([2, 1]);
    expect(cluesOf(line('.....'))).toEqual([]);
    expect(cluesOf(line('#####'))).toEqual([5]);
    expect(cluesOf(line('#.#.#'))).toEqual([1, 1, 1]);
  });

  it('finds just what must be so in a line', () => {
    expect(solveLine([3], [U, U, U, U, U])).toEqual([U, U, F, U, U]);
    expect(solveLine([2, 2], [U, U, U, U, U])).toEqual([F, F, X, F, F]);
    expect(solveLine([], [U, U, U])).toEqual([X, X, X]);
    expect(solveLine([1], [U, F, U])).toEqual([X, F, X]);
    expect(solveLine([2], [U, U, X, U, U])).toEqual([U, U, X, U, U]);
    expect(solveLine([2], [F, U, U, U, U])).toEqual([F, F, X, X, X]);
    expect(solveLine([2], [F, X, U, U, U])).toBe(null);
    expect(solveLine([1], [F, F, U])).toBe(null);
  });

  it('gives a new picture each day, going through them all before any comes back', () => {
    const day = n => new Date(Date.UTC(2026, 11, 21 + n)).toISOString().slice(0, 10);
    for (const level of levels) {
      const n = PICTURES[level].length;
      const seen = Array.from({ length: n * 2 }, (_, i) => { const d = dailyPicture(day(i), level); return `${d.index}${d.flipped}`; });
      expect(new Set(seen).size).toBe(n * 2);
      expect(dailyPicture(day(3), level)).toEqual(dailyPicture(day(3), level));
    }
  });

  it('can be finished on hints alone, each one right', () => {
    for (const [level, p] of every) {
      const z = puzzleFrom(p);
      let grid = Array(z.size ** 2).fill(U);
      for (let n = 0; !isSolved(z, grid); n++) {
        const h = hint(z, grid);
        expect(h, `${level} ${p.name}`).toBeTruthy();
        expect(h.text).toMatch(/^Look at (row|column) \d+/);
        grid = [...grid];
        for (const [i, v] of h.cells) { expect(v === F).toBe(z.solution[i]); grid[i] = v; }
        if (n > 100) throw new Error('never ends');
      }
      expect(z.clues.every((_, l) => lineDone(z, grid, l))).toBe(true);
    }
  });

  it('points out mistakes before giving a hint', () => {
    const z = puzzleFrom(PICTURES.easy[0]);
    const grid = Array(25).fill(U);
    grid[0] = F;                                    // the heart's corner is empty
    grid[1] = X;
    expect(mistakes(z, grid)).toEqual([0, 1]);
    expect(hint(z, grid)).toMatchObject({ wrong: true, cells: [[0, U], [1, U]] });
  });

  it('scores less for hints and time', () => {
    expect(scoreFor(100, 'medium', 0)).toBeGreaterThan(scoreFor(300, 'medium', 0));
    expect(scoreFor(100, 'medium', 2)).toBeLessThan(scoreFor(100, 'medium', 0));
    expect(scoreFor(99999, 'easy', 99)).toBe(50);
  });
});
