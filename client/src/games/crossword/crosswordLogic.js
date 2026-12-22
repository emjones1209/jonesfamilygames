/**
 * Mini Crossword as pure functions: numbering the grid, moving round it, and
 * checking what's been filled in. A grid is 25 squares, row by row; `letters`
 * holds a letter, '' (empty) or null (a black square) for each.
 */
import { dayNumber } from '../wordsearch/wordSearchLogic.js';
import { PUZZLES } from './puzzles.js';

export const SIZE = 5;
const BASE = 500, PAR = 120;

export const dailyIndex = day => dayNumber(day) % PUZZLES.length;

const built = new Map();
/** A puzzle ready to play: { solution, entries: [{ dir, number, cells, clue, word }], numbers }. Across entries come first. */
export function puzzleAt(index) {
  if (!built.has(index)) {
    const { rows, across, down } = PUZZLES[index];
    const solution = [...rows.join('')].map(ch => (ch === '#' ? null : ch.toUpperCase()));
    const line = cells => cells.filter(i => solution[i] !== null);
    const range = [0, 1, 2, 3, 4];
    // (Every row and column holds one word, so there's one entry for each)
    const entries = [
      ...range.map(r => ({ dir: 'across', cells: line(range.map(c => r * SIZE + c)), clue: across[r] })),
      ...range.map(c => ({ dir: 'down', cells: line(range.map(r => r * SIZE + c)), clue: down[c] })),
    ];
    const starts = [...new Set(entries.map(e => e.cells[0]))].sort((a, b) => a - b);
    const numbers = Object.fromEntries(starts.map((cell, i) => [cell, i + 1]));
    for (const e of entries) { e.number = numbers[e.cells[0]]; e.word = e.cells.map(i => solution[i]).join(''); }
    entries.sort((a, b) => a.dir.localeCompare(b.dir) || a.number - b.number);
    built.set(index, { solution, entries, numbers });
  }
  return built.get(index);
}

export const blank = puzzle => puzzle.solution.map(x => (x === null ? null : ''));
export const entryAt = (puzzle, cell, dir) => puzzle.entries.findIndex(e => e.dir === dir && e.cells.includes(cell));
export const isFull = letters => letters.every(x => x !== '');
export const isSolved = (puzzle, letters) => letters.every((x, i) => x === puzzle.solution[i]);
export const wrongCells = (puzzle, letters) => letters.map((_, i) => i).filter(i => letters[i] && letters[i] !== puzzle.solution[i]);

/** Where to go after typing in this square: the word's next empty square, or the next one along; then the next word with a gap. */
export function nextSpot(puzzle, letters, entry, cell) {
  const { cells } = puzzle.entries[entry], at = cells.indexOf(cell);
  const gap = [...cells.slice(at + 1), ...cells.slice(0, at)].find(i => letters[i] === '');
  if (gap !== undefined) return { entry, cell: gap };
  const n = puzzle.entries.length;
  for (let k = 1; k < n; k++) {
    const e = (entry + k) % n, open = puzzle.entries[e].cells.find(i => letters[i] === '');
    if (open !== undefined) return { entry: e, cell: open };
  }
  return { entry, cell: cells[Math.min(at + 1, cells.length - 1)] };
}
/** The word before or after this one, at its first empty square. */
export function stepEntry(puzzle, letters, entry, by) {
  const n = puzzle.entries.length, e = (entry + by + n) % n, { cells } = puzzle.entries[e];
  return { entry: e, cell: cells.find(i => letters[i] === '') ?? cells[0] };
}

/** Quicker is better; each letter shown and each check takes a little off. */
export function scoreFor(seconds, helps) {
  return Math.max(50, BASE + Math.max(0, Math.round(BASE * (1 - seconds / (PAR * 2)))) - 40 * helps);
}
