import { describe, it, expect } from 'vitest';
import { WORDS } from '../wordtiles/wordListData';
import { PUZZLES } from './puzzles';
import { SIZE, puzzleAt, dailyIndex, blank, entryAt, isFull, isSolved, wrongCells, nextSpot, stepEntry, scoreFor } from './crosswordLogic';

const known = new Set();
let prev = '';
for (const [, n, rest] of WORDS.matchAll(/([0-9A-Z])([a-z]*)/g)) { prev = prev.slice(0, parseInt(n, 36)) + rest; known.add(prev); }
const all = PUZZLES.map((_, i) => puzzleAt(i));

describe('Mini Crossword', () => {
  it('has real words both ways, each once, with a clue that doesn\'t give it away', () => {
    PUZZLES.forEach((p, i) => {
      const label = p.rows.join(' ');
      expect([p.rows.length, p.across.length, p.down.length, ...p.rows.map(r => r.length)], label).toEqual(Array(8).fill(SIZE));
      const { entries } = all[i];
      expect(new Set(entries.map(e => e.word)).size, label).toBe(10);
      for (const { word, clue } of entries) {
        expect(known.has(word.toLowerCase()), `${label}: ${word}`).toBe(true);
        expect(clue?.length, word).toBeGreaterThan(1);
        expect(clue.length, clue).toBeLessThan(60);
        expect(new RegExp(`\\b${word}\\b`, 'i').test(clue), `${word}: ${clue}`).toBe(false);
      }
    });
    expect(new Set(PUZZLES.map(p => p.rows.join())).size).toBe(PUZZLES.length);
  });

  it('has no gaps in the middle of a word', () => {
    for (const { entries } of all) for (const { cells, dir } of entries) {
      cells.forEach((c, k) => k && expect(c - cells[k - 1]).toBe(dir === 'across' ? 1 : SIZE));
    }
  });

  it('numbers the grid the usual way', () => {
    const p = puzzleAt(0);                                  // aha## might prior sense ##gee
    expect(p.entries.map(e => `${e.number}${e.dir[0]} ${e.word}`)).toEqual([
      '1a AHA', '4a MIGHT', '7a PRIOR', '8a SENSE', '9a GEE', '1d AMPS', '2d HIRE', '3d AGING', '5d HOSE', '6d TREE',
    ]);
  });

  it('gives everyone the same one each day, and goes through them all', () => {
    const days = PUZZLES.map((_, i) => new Date(Date.UTC(2026, 11, 22 + i)).toISOString().slice(0, 10));
    expect(new Set(days.map(dailyIndex)).size).toBe(PUZZLES.length);
  });

  it('moves on to the next gap, then the next word', () => {
    const p = puzzleAt(0), letters = blank(p);
    expect(letters.filter(x => x === null).length).toBe(4);
    letters[0] = 'A';
    expect(nextSpot(p, letters, 0, 0)).toEqual({ entry: 0, cell: 1 });
    letters[1] = 'H'; letters[2] = 'A';
    expect(nextSpot(p, letters, 0, 2)).toEqual({ entry: 1, cell: 5 });
    expect(stepEntry(p, letters, 0, -1).entry).toBe(9);
    expect(stepEntry(p, letters, 9, 1)).toEqual({ entry: 0, cell: 0 });
    expect(p.entries[entryAt(p, 7, 'down')].cells).toContain(7);
  });

  it('can be solved by typing straight through, and spots mistakes', () => {
    all.forEach(p => {
      let letters = blank(p), at = { entry: 0, cell: p.entries[0].cells[0] };
      for (let n = 0; !isFull(letters); n++) {
        letters = letters.map((x, i) => (i === at.cell ? p.solution[i] : x));
        at = nextSpot(p, letters, at.entry, at.cell);
        if (n > 25) throw new Error('never ends');
      }
      expect(isSolved(p, letters)).toBe(true);
      const cell = p.entries[1].cells[0], off = letters.map((x, i) => (i === cell ? '?' : x));
      expect([isSolved(p, off), wrongCells(p, off)]).toEqual([false, [cell]]);
    });
  });

  it('scores less for time and help', () => {
    expect(scoreFor(30, 0)).toBeGreaterThan(scoreFor(90, 0));
    expect(scoreFor(30, 2)).toBeLessThan(scoreFor(30, 0));
    expect(scoreFor(9999, 99)).toBe(50);
  });
});
