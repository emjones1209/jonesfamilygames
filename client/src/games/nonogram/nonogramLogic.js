/**
 * Nonograms (picture logic) as pure functions: the clues, solving a line at a
 * time, hints that explain themselves, and the picture of the day.
 *
 * A grid is size × size squares, row by row, each EMPTY (not decided yet),
 * FILLED or CROSSED (marked as empty by the player).
 */
import { hashSeed, seededRandom, dayNumber } from '../wordsearch/wordSearchLogic.js';
import { PICTURES } from './pictures.js';

export const UNKNOWN = 0, FILLED = 1, CROSSED = 2;

export const DIFFICULTIES = {
  easy: { label: 'Small', note: '5×5', size: 5, base: 500, par: 60 },
  medium: { label: 'Medium', note: '10×10', size: 10, base: 1500, par: 480 },
  hard: { label: 'Large', note: '15×15', size: 15, base: 3000, par: 1200 },
};

// ── Puzzles ──────────────────────────────────────────────────────────────────
/** The lengths of the runs of filled squares in a line: its clue. */
export function cluesOf(line) {
  const runs = [];
  line.forEach((on, i) => { if (on) { if (i && line[i - 1]) runs[runs.length - 1]++; else runs.push(1); } });
  return runs;
}

/** The squares of each row, then of each column. */
const lines = new Map();
export function linesOf(size) {
  if (!lines.has(size)) {
    const range = Array.from({ length: size }, (_, i) => i);
    lines.set(size, [...range.map(r => range.map(c => r * size + c)), ...range.map(c => range.map(r => r * size + c))]);
  }
  return lines.get(size);
}

/** A picture as a puzzle, facing the other way if `flipped`. */
export function puzzleFrom(picture, flipped = false) {
  const { size, name } = picture;
  const rows = flipped ? picture.rows.map(r => [...r].reverse().join('')) : picture.rows;
  const art = [...rows.join('')];
  const solution = art.map(ch => ch !== '.');
  return { name, size, art, solution, clues: linesOf(size).map(cells => cluesOf(cells.map(i => solution[i]))) };
}

const orders = new Map();
/** Each level's pictures in a mixed-up order that's the same on every device. */
function orderOf(level) {
  if (!orders.has(level)) {
    const list = PICTURES[level].map((_, i) => i), rng = seededRandom(hashSeed(`nonogram:${level}`));
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    orders.set(level, list);
  }
  return orders.get(level);
}
/** The day's picture: each comes round in turn, and faces the other way the next time. */
export function dailyPicture(day, level) {
  const n = dayNumber(day), order = orderOf(level);
  return { index: order[n % order.length], flipped: Math.floor(n / order.length) % 2 === 1 };
}

// ── Solving a line ───────────────────────────────────────────────────────────
/**
 * What must be so in a line, given its clue and what's known: for each square
 * FILLED or CROSSED if every way of fitting the runs agrees, else UNKNOWN.
 * Null if the runs can't be fitted at all.
 */
export function solveLine(clue, known) {
  const n = known.length, k = clue.length;
  const canFill = Array(n).fill(false), canCross = Array(n).fill(false);
  const memo = new Map();
  // Can runs j… be fitted into squares i…? Marks every square's possible states on the way
  const fit = (i, j) => {
    if (i >= n) return j === k;
    const key = i * (k + 1) + j;
    if (memo.has(key)) return memo.get(key);
    let ok = false;
    if (known[i] !== FILLED && fit(i + 1, j)) { ok = true; canCross[i] = true; }
    if (j < k) {
      const end = i + clue[j];
      let room = end <= n && known[end] !== FILLED;
      for (let x = i; room && x < end; x++) if (known[x] === CROSSED) room = false;
      if (room && fit(end + 1, j + 1)) {
        ok = true;
        for (let x = i; x < end; x++) canFill[x] = true;
        if (end < n) canCross[end] = true;
      }
    }
    memo.set(key, ok);
    return ok;
  };
  if (!fit(0, 0)) return null;
  return known.map((_, i) => (canFill[i] && canCross[i] ? UNKNOWN : canFill[i] ? FILLED : CROSSED));
}

/** Solves a puzzle a line at a time (as a person would): the grid it gets to, with UNKNOWN wherever it's stuck. */
export function solve(clues, size) {
  const grid = Array(size * size).fill(UNKNOWN);
  for (let changed = true; changed;) {
    changed = false;
    linesOf(size).forEach((cells, l) => {
      solveLine(clues[l], cells.map(i => grid[i])).forEach((v, x) => { if (v && !grid[cells[x]]) { grid[cells[x]] = v; changed = true; } });
    });
  }
  return grid;
}

// ── Playing ──────────────────────────────────────────────────────────────────
export const isSolved = (puzzle, grid) => puzzle.solution.every((on, i) => on === (grid[i] === FILLED));
/** Has this line got just the right runs filled in? */
export const lineDone = (puzzle, grid, l) => {
  const runs = cluesOf(linesOf(puzzle.size)[l].map(i => grid[i] === FILLED));
  return runs.length === puzzle.clues[l].length && runs.every((n, i) => n === puzzle.clues[l][i]);
};
const isWrong = (puzzle, grid, i) => (grid[i] === FILLED && !puzzle.solution[i]) || (grid[i] === CROSSED && puzzle.solution[i]);
export const mistakes = (puzzle, grid) => grid.map((_, i) => i).filter(i => isWrong(puzzle, grid, i));

/**
 * The next step, and why: { line, cells: [[square, value]], text }, or
 * { wrong: true, cells, text } if there's a mistake to put right first.
 * It looks for the line that settles the most squares.
 */
export function hint(puzzle, grid) {
  const { size, clues } = puzzle;
  const bad = mistakes(puzzle, grid);
  if (bad.length) {
    return { wrong: true, line: null, cells: bad.map(i => [i, UNKNOWN]), text: bad.length === 1 ? 'This square isn\'t right.' : 'These squares aren\'t right.' };
  }
  const steps = linesOf(size).map((cells, line) => {
    const known = cells.map(i => grid[i]);
    const next = solveLine(clues[line], known);
    return { line, cells: next.flatMap((v, x) => (v && !known[x] ? [[cells[x], v]] : [])) };
  }).filter(s => s.cells.some(([, v]) => v === FILLED) || s.cells.length);
  const fills = s => s.cells.filter(([, v]) => v === FILLED).length;
  const best = steps.sort((a, b) => fills(b) - fills(a) || b.cells.length - a.cells.length)[0];
  if (!best) return null;
  const clue = clues[best.line], where = best.line < size ? `row ${best.line + 1}` : `column ${best.line - size + 1}`;
  const says = clue.length ? clue.join(', ') : '0';
  const n = fills(best), crosses = best.cells.length - n;
  const need = clue.reduce((a, b) => a + b, 0) + Math.max(0, clue.length - 1);
  const filledAll = linesOf(size)[best.line].filter(i => grid[i] === FILLED).length + n === clue.reduce((a, b) => a + b, 0);
  const text = !clue.length ? `Look at ${where}: its clue is 0, so every square is empty.`
    : clue[0] === size ? `Look at ${where}: ${size} is the whole line, so every square is filled.`
      : need === size ? `Look at ${where} (${says}): with a gap between each run, that takes up the whole line, so there's only one way it can go.`
      : !n ? `Look at ${where} (${says}): ${filledAll ? 'its runs are all filled in, so the rest is empty' : `no run can reach ${crosses === 1 ? 'this square, so it\'s' : 'these squares, so they\'re'} empty`}.`
        : filledAll ? `Look at ${where} (${says}): there's only one way left to fit it in.`
          : `Look at ${where} (${says}): slide the runs as far as they'll go each way, and ${n === 1 ? 'this square is' : 'these squares are'} filled every time.`;
  return { ...best, text };
}

export function scoreFor(seconds, level, hints) {
  const { base, par } = DIFFICULTIES[level];
  const speed = Math.max(0, Math.round((base / 2) * (1 - seconds / (par * 2))));
  return Math.max(50, base + speed - hints * Math.round(base / 20));
}
