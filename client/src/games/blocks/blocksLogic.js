/**
 * Block Puzzle as pure functions. Three shapes at a time: fit them into a
 * 10 × 10 grid, and any row or column you fill is cleared away. There's no
 * clock; the game ends when none of the shapes you have left will fit.
 */
export const SIZE = 10;

// Each shape's squares, drawn as rows, with its colour. (They can't be turned, so each way round is its own shape.)
const SHAPES = [
  ['#', '#facc15'], ['##', '#fb923c'], ['#/#', '#fb923c'], ['###', '#f472b6'], ['#/#/#', '#f472b6'],
  ['####', '#a78bfa'], ['#/#/#/#', '#a78bfa'], ['#####', '#f87171'], ['#/#/#/#/#', '#f87171'],
  ['##/##', '#4ade80'], ['###/###/###', '#22d3ee'],
  ['#./##', '#60a5fa'], ['.#/##', '#60a5fa'], ['##/#.', '#60a5fa'], ['##/.#', '#60a5fa'],
  ['#../#../###', '#2dd4bf'], ['..#/..#/###', '#2dd4bf'], ['###/#../#..', '#2dd4bf'], ['###/..#/..#', '#2dd4bf'],
  ['###/.#.', '#e879f9'], ['.#./###', '#e879f9'], ['.##/##.', '#a3e635'], ['##./.##', '#a3e635'],
].map(([text, color], id) => {
  const rows = text.split('/');
  return { id, color, rows: rows.length, cols: rows[0].length, cells: rows.flatMap((row, r) => [...row].flatMap((ch, c) => (ch === '#' ? [[r, c]] : []))) };
});
export const shapeOf = id => SHAPES[id];
export const SHAPE_COUNT = SHAPES.length;

/** The board's squares this shape would cover with its top-left corner here, or null if it won't go. */
export function fitAt(board, id, r, c) {
  const { cells } = SHAPES[id];
  const out = [];
  for (const [dr, dc] of cells) {
    const y = r + dr, x = c + dc;
    if (y < 0 || x < 0 || y >= SIZE || x >= SIZE || board[y * SIZE + x] !== null) return null;
    out.push(y * SIZE + x);
  }
  return out;
}
export function placesFor(board, id) {
  const out = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (fitAt(board, id, r, c)) out.push([r, c]);
  return out;
}

const range = Array.from({ length: SIZE }, (_, i) => i);
const LINES = [...range.map(r => range.map(c => r * SIZE + c)), ...range.map(c => range.map(r => r * SIZE + c))];
/** The board after a shape goes in (its squares hold the shape's id), and the squares of the lines that cleared. */
export function drop(board, id, r, c) {
  const cells = fitAt(board, id, r, c);
  if (!cells) return null;
  const filled = [...board];
  for (const i of cells) filled[i] = id;
  const lines = LINES.filter(line => line.every(i => filled[i] !== null));
  const cleared = [...new Set(lines.flat())];
  for (const i of cleared) filled[i] = null;
  return { board: filled, cells, lines: lines.length, cleared };
}

/** Points: one for each square placed, and more and more for each extra line cleared at once. */
export const pointsFor = (cells, lines) => cells + 5 * lines * (lines + 1);

/** Can all these shapes go in, in some order? (Looks at the places that leave the most room, so it's quick.) */
function allFit(board, ids) {
  if (!ids.length) return true;
  return ids.some((id, n) => {
    const rest = ids.filter((_, k) => k !== n);
    const tries = placesFor(board, id);
    const step = Math.max(1, Math.floor(tries.length / 12));
    return tries.filter((_, k) => k % step === 0).some(([r, c]) => allFit(drop(board, id, r, c).board, rest));
  });
}

/** Three new shapes: ones that can all go in if at all possible, so the game never cheats you. */
export function deal(board, rng = Math.random) {
  let tray;
  for (let t = 0; t < 25; t++) {
    tray = [0, 1, 2].map(() => Math.floor(rng() * SHAPES.length));
    if (allFit(board, tray)) return tray;
  }
  return tray;
}

export function newGame(rng) {
  const board = Array(SIZE * SIZE).fill(null);
  return { board, tray: deal(board, rng), score: 0, lines: 0, over: false, last: null };
}

const stuck = (board, tray) => !tray.some(id => id !== null && placesFor(board, id).length);

/** Put the tray's nth shape here. Returns the same game if it won't go. */
export function place(g, n, r, c, rng) {
  const id = g.tray[n];
  const done = !g.over && id != null && drop(g.board, id, r, c);
  if (!done) return g;
  const left = g.tray.map((x, k) => (k === n ? null : x));
  const tray = left.every(x => x === null) ? deal(done.board, rng) : left;
  const points = pointsFor(done.cells.length, done.lines);
  return {
    board: done.board, tray, score: g.score + points, lines: g.lines + done.lines, over: stuck(done.board, tray),
    last: { cells: done.cells, cleared: done.cleared, lines: done.lines, points },
  };
}
