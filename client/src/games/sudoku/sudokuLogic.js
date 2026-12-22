/**
 * Sudoku as pure functions: making puzzles, grading them, and explaining the
 * next step for a hint.
 *
 * A grid is 81 numbers, row by row, 0 for empty. Candidates are bit masks:
 * bit d (1 << d) is set if digit d could still go there.
 *
 * Puzzles are graded by how they're solved, not by how many numbers are given:
 * each is solved the way a person would (never guessing), and its grade is the
 * hardest kind of step it needs. So every puzzle can be solved by reasoning,
 * and a hint can always say why. Puzzles come from a seeded random number
 * generator, so the daily puzzle is the same on every device.
 */
import { hashSeed, seededRandom } from '../wordsearch/wordSearchLogic.js';

export const DIFFICULTIES = {
  easy: { label: 'Easy', note: 'Lots of numbers to start', clues: 40, min: 1, max: 1, base: 1000, par: 600 },
  medium: { label: 'Medium', note: 'Fewer numbers', clues: 30, min: 2, max: 2, base: 2000, par: 900 },
  hard: { label: 'Hard', note: 'Needs pencil marks', clues: 24, min: 3, max: 3, base: 3000, par: 1500 },
  expert: { label: 'Expert', note: 'Clever logic needed', clues: 22, min: 4, max: 5, base: 4000, par: 2400 },
};

// ── The grid ─────────────────────────────────────────────────────────────────
export const rowOf = i => Math.floor(i / 9);
export const colOf = i => i % 9;
export const boxOf = i => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);

const range = n => Array.from({ length: n }, (_, i) => i);
const CELLS = range(81);
const ROWS = range(9).map(r => CELLS.filter(i => rowOf(i) === r));
const COLS = range(9).map(c => CELLS.filter(i => colOf(i) === c));
const BOXES = range(9).map(b => CELLS.filter(i => boxOf(i) === b));
const UNITS = [
  ...BOXES.map((cells, n) => ({ kind: 'box', n, cells })),
  ...ROWS.map((cells, n) => ({ kind: 'row', n, cells })),
  ...COLS.map((cells, n) => ({ kind: 'column', n, cells })),
];
/** The 20 cells that share a row, column or box with each cell. */
export const PEERS = CELLS.map(i => CELLS.filter(j => j !== i && (rowOf(i) === rowOf(j) || colOf(i) === colOf(j) || boxOf(i) === boxOf(j))));

const ALL = 0b1111111110;
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const BITS = Array.from({ length: 1024 }, (_, m) => { let n = 0; for (let x = m; x; x &= x - 1) n++; return n; });
const digitsOf = mask => DIGITS.filter(d => mask & (1 << d));
const digitOf = mask => 31 - Math.clz32(mask);

/** Which digits could go in each empty cell (0 for filled ones). */
export function candidatesOf(grid) {
  return CELLS.map(i => (grid[i] ? 0 : PEERS[i].reduce((m, p) => (grid[p] ? m & ~(1 << grid[p]) : m), ALL)));
}

/** Cells whose number clashes with the same number in their row, column or box. */
export const clashes = grid => new Set(CELLS.filter(i => grid[i] && PEERS[i].some(p => grid[p] === grid[i])));

// ── Solving outright (to make puzzles, and check there's one answer) ─────────
/** Finds up to `limit` solutions; returns { count, solution }. */
export function solve(grid, limit = 2, rng = null) {
  const g = [...grid];
  const rows = Array(9).fill(0), cols = Array(9).fill(0), boxes = Array(9).fill(0);
  for (const i of CELLS) {
    if (!g[i]) continue;
    const bit = 1 << g[i];
    if ((rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)]) & bit) return { count: 0, solution: null };
    rows[rowOf(i)] |= bit; cols[colOf(i)] |= bit; boxes[boxOf(i)] |= bit;
  }
  let count = 0, solution = null;
  const go = () => {
    let best = -1, options = 0, fewest = 10;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const mask = ALL & ~(rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)]);
      if (BITS[mask] < fewest) { best = i; options = mask; fewest = BITS[mask]; if (fewest < 2) break; }
    }
    if (best < 0) { count++; solution ??= [...g]; return; }
    const r = rowOf(best), c = colOf(best), b = boxOf(best);
    for (const d of rng ? shuffled(digitsOf(options), rng) : digitsOf(options)) {
      const bit = 1 << d;
      g[best] = d; rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
      go();
      g[best] = 0; rows[r] &= ~bit; cols[c] &= ~bit; boxes[b] &= ~bit;
      if (count >= limit) return;
    }
  };
  go();
  return { count, solution };
}

function shuffled(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Solving the way a person does ────────────────────────────────────────────
const unitName = u => (u.kind === 'box' ? 'this 3×3 box' : u.kind === 'row' ? `row ${u.n + 1}` : `column ${u.n + 1}`);
const cellName = i => `row ${rowOf(i) + 1}, column ${colOf(i) + 1}`;
const list = digits => (digits.length < 2 ? digits.join('') : `${digits.slice(0, -1).join(', ')} and ${digits.at(-1)}`);

function* combos(items, n, from = 0) {
  if (n === 0) { yield []; return; }
  for (let i = from; i <= items.length - n; i++) for (const rest of combos(items, n - 1, i + 1)) yield [items[i], ...rest];
}

/** The candidates a step would rule out: only the ones really there. */
const ruledOut = (cands, cells, mask) => cells.filter(i => cands[i] & mask).map(i => ({ cell: i, mask: cands[i] & mask }));

/** A number that can be filled in straight away, or null. */
function single(cands) {
  // The easiest kind to spot: a digit with only one home in a box, then in a row or column
  for (const u of UNITS) {
    for (const d of DIGITS) {
      const spots = u.cells.filter(i => cands[i] & (1 << d));
      if (spots.length === 1) {
        return { level: u.kind === 'box' ? 1 : 2, cell: spots[0], digit: d, cells: u.cells, why: `In ${unitName(u)}, this is the only square where a ${d} can go.` };
      }
    }
  }
  for (const i of CELLS) {
    if (BITS[cands[i]] === 1) {
      return { level: 2, cell: i, digit: digitOf(cands[i]), cells: PEERS[i], why: `Every other number is already in this square's row, column or box, so it must be ${digitOf(cands[i])}.` };
    }
  }
  return null;
}

/** A step that rules candidates out without filling anything in, easiest kinds first, or null. */
function elimination(cands) {
  // Locked: in one box, a digit can only go in one row (or the other way round)
  for (const u of UNITS) {
    for (const d of DIGITS) {
      const bit = 1 << d;
      const spots = u.cells.filter(i => cands[i] & bit);
      if (spots.length < 2 || spots.length > 3) continue;
      for (const other of UNITS) {
        if ((u.kind === 'box') === (other.kind === 'box') || !spots.every(i => other.cells.includes(i))) continue;
        const out = ruledOut(cands, other.cells.filter(i => !spots.includes(i)), bit);
        if (out.length) {
          const where = u.kind === 'box' ? 'one 3×3 box' : unitName(u);
          const there = other.kind === 'box' ? 'the rest of that 3×3 box' : `the rest of ${unitName(other)}`;
          return { level: 3, cells: spots, out, why: `In ${where}, the ${d} has to be in one of the marked squares, so ${there} can't have a ${d}.` };
        }
      }
    }
  }
  for (const size of [2, 3]) {
    // Naked: two squares with only the same two candidates (or three with three)
    for (const u of UNITS) {
      const open = u.cells.filter(i => BITS[cands[i]] >= 2 && BITS[cands[i]] <= size);
      for (const group of combos(open, size)) {
        const mask = group.reduce((m, i) => m | cands[i], 0);
        if (BITS[mask] !== size) continue;
        const out = ruledOut(cands, u.cells.filter(i => !group.includes(i)), mask);
        if (out.length) {
          return { level: size === 2 ? 3 : 4, cells: group, out, why: `In ${unitName(u)}, the marked squares must hold ${list(digitsOf(mask))} between them, so no other square there can.` };
        }
      }
    }
    // Hidden: two digits that can only go in the same two squares (or three in three)
    for (const u of UNITS) {
      const digits = DIGITS.filter(d => { const n = u.cells.filter(i => cands[i] & (1 << d)).length; return n >= 2 && n <= size; });
      for (const group of combos(digits, size)) {
        const mask = group.reduce((m, d) => m | (1 << d), 0);
        const cells = u.cells.filter(i => cands[i] & mask);
        if (cells.length !== size) continue;
        const out = ruledOut(cands, cells, ALL & ~mask);
        if (out.length) {
          return { level: 4, cells, out, why: `In ${unitName(u)}, ${list(group)} can only go in the marked squares, so those squares can't hold anything else.` };
        }
      }
    }
  }
  // X-wing: a digit with the same two places in two rows (or columns)
  for (const [lines, across, name, acrossName] of [[ROWS, colOf, 'rows', 'columns'], [COLS, rowOf, 'columns', 'rows']]) {
    for (const d of DIGITS) {
      const bit = 1 << d;
      const pairs = lines.map((cells, n) => ({ n, spots: cells.filter(i => cands[i] & bit) })).filter(l => l.spots.length === 2);
      for (const [a, b] of combos(pairs, 2)) {
        const at = a.spots.map(across);
        if (at.join() !== b.spots.map(across).join()) continue;
        const corners = [...a.spots, ...b.spots];
        const out = ruledOut(cands, CELLS.filter(i => at.includes(across(i)) && !corners.includes(i)), bit);
        if (out.length) {
          return { level: 5, cells: corners, out, why: `In ${name} ${a.n + 1} and ${b.n + 1}, the ${d} can only go in ${acrossName} ${at[0] + 1} and ${at[1] + 1}. So those two take up both ${d}s, and no other square in those ${acrossName} can have one (an "X-wing").` };
        }
      }
    }
  }
  // XY-wing: whichever way the pivot goes, one of its two wings is z
  const twos = CELLS.filter(i => BITS[cands[i]] === 2);
  for (const pivot of twos) {
    const wings = PEERS[pivot].filter(i => BITS[cands[i]] === 2 && BITS[cands[i] & cands[pivot]] === 1);
    for (const [a, b] of combos(wings, 2)) {
      const z = cands[a] & cands[b] & ~cands[pivot];
      if (!z || (cands[a] | cands[b] | cands[pivot]) !== (cands[pivot] | z) || (cands[a] & cands[pivot]) === (cands[b] & cands[pivot])) continue;
      const out = ruledOut(cands, PEERS[a].filter(i => i !== pivot && PEERS[b].includes(i)), z);
      if (out.length) {
        return { level: 5, cells: [pivot, a, b], out, why: `Look at the marked squares. Whichever number goes at ${cellName(pivot)}, one of the other two has to be ${digitOf(z)}. So a square that sees both of them can't be ${digitOf(z)} (an "XY-wing").` };
      }
    }
  }
  return null;
}

const place = (grid, cands, cell, digit) => {
  grid[cell] = digit;
  cands[cell] = 0;
  for (const p of PEERS[cell]) cands[p] &= ~(1 << digit);
};
const ruleOut = (cands, out) => { for (const { cell, mask } of out) cands[cell] &= ~mask; };

/** The hardest kind of step needed (1–5), or null if these steps can't finish it. */
export function grade(puzzle) {
  const grid = [...puzzle], cands = candidatesOf(grid);
  let hardest = 1;
  while (grid.includes(0)) {
    const step = single(cands);
    if (step) {
      hardest = Math.max(hardest, step.level);
      place(grid, cands, step.cell, step.digit);
      continue;
    }
    const e = elimination(cands);
    if (!e) return null;
    hardest = Math.max(hardest, e.level);
    ruleOut(cands, e.out);
  }
  return hardest;
}

/**
 * The next number to fill in, and why: { cell, digit, cells, reasons }, where
 * `cells` are the squares to look at and `reasons` the thinking, in order.
 * If the player has made a mistake, that comes first: { cell, wrong: true }.
 */
export function hint(grid, solution) {
  const wrong = CELLS.find(i => grid[i] && grid[i] !== solution[i]);
  if (wrong != null) return { cell: wrong, wrong: true, cells: [], reasons: ['This number isn\'t right. Clear it and have another look.'] };
  if (!grid.includes(0)) return null;
  const cands = candidatesOf(grid);
  const steps = [];
  for (;;) {
    const found = single(cands);
    if (found) {
      // Keep only the steps this number really depends on
      const works = kept => {
        const c = candidatesOf(grid);
        for (const s of kept) ruleOut(c, s.out);
        const f = single(c);
        return f && f.cell === found.cell && f.digit === found.digit ? f : null;
      };
      let kept = steps;
      for (const s of steps) {
        const fewer = kept.filter(x => x !== s);
        if (works(fewer)) kept = fewer;
      }
      const last = works(kept) ?? found;
      return {
        cell: last.cell, digit: last.digit, cells: kept.length ? kept.at(-1).cells : last.cells,
        reasons: [...kept.map(s => s.why), last.why],
      };
    }
    const e = elimination(cands);
    if (!e) {
      const cell = CELLS.filter(i => !grid[i]).sort((a, b) => BITS[cands[a]] - BITS[cands[b]])[0];
      return { cell, digit: solution[cell], cells: [], reasons: [`This one is a ${solution[cell]}.`] };
    }
    steps.push(e);
    ruleOut(cands, e.out);
  }
}

// ── Making puzzles ───────────────────────────────────────────────────────────
const MAX_TRIES = 400;

/** Takes numbers away in pairs, turned half round (so it looks balanced), while there's still one answer. */
function dig(solution, clues, maxLevel, rng) {
  const puzzle = [...solution];
  let left = 81;
  for (const i of shuffled(range(41), rng)) {
    if (left <= clues) break;
    const pair = i === 40 ? [40] : [i, 80 - i];
    for (const c of pair) puzzle[c] = 0;
    // (For Easy, stop before it gets harder: the grade can only go up as numbers go)
    const fine = maxLevel === 1 ? grade(puzzle) === 1 : solve(puzzle, 2).count === 1;
    if (fine) left -= pair.length;
    else for (const c of pair) puzzle[c] = solution[c];
  }
  return puzzle;
}

/** A puzzle of this difficulty: { givens, solution, level }. The same seed always gives the same puzzle. */
export function makePuzzle(difficulty, seed) {
  const { clues, min, max } = DIFFICULTIES[difficulty];
  const rng = seededRandom(seed);
  let best = null;
  for (let t = 0; t < MAX_TRIES; t++) {
    const { solution } = solve(Array(81).fill(0), 1, rng);
    const givens = dig(solution, clues, max, rng);
    const level = grade(givens);
    if (level == null || level > max) continue;
    if (level >= min) return { givens, solution, level };
    if (!best || level > best.level) best = { givens, solution, level };
  }
  return best;
}

/** Everyone's puzzle for a 'YYYY-MM-DD' day. */
export const dailyPuzzle = (day, difficulty) => makePuzzle(difficulty, hashSeed(`sudoku:${day}:${difficulty}`));

/** Quicker is better; each hint costs a tenth. Always worth something. */
export function scoreFor(seconds, difficulty, hints = 0) {
  const { base, par } = DIFFICULTIES[difficulty];
  const speed = Math.max(0.4, Math.min(1.5, 1.5 - 0.5 * (seconds / par)));
  return Math.max(50, Math.round((base * speed * Math.max(0.2, 1 - 0.1 * hints)) / 10) * 10);
}
