/**
 * Four in a Row as a pure state machine, shared by the single-player game (run
 * in the browser) and play-together tables (run on the server).
 *
 * Two players take turns to drop a disc into one of seven columns, where it
 * falls to the lowest empty space. First to line up four, any way, wins.
 *
 * `act(state, action)` returns the next state or throws an Error whose message
 * explains why the move isn't allowed:
 *   { type: 'drop', seat, col }
 *   { type: 'newGame' }            play again (the other player goes first)
 */
export const ROWS = 6, COLS = 7;

const at = (r, c) => r * COLS + c;
const LINES = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const r3 = r + dr * 3, c3 = c + dc * 3;
      if (r3 < ROWS && c3 >= 0 && c3 < COLS) LINES.push([0, 1, 2, 3].map(i => at(r + dr * i, c + dc * i)));
    }
  }
}
const LINES_AT = Array.from({ length: ROWS * COLS }, (_, i) => LINES.filter(l => l.includes(i)));

/** The board is 42 squares, row by row from the top: a seat number, or null. */
export function newGame({ first = 0, wins = [0, 0], draws = 0 } = {}) {
  return {
    board: Array(ROWS * COLS).fill(null), first, turn: first, phase: 'playing', winner: null,
    line: null,                    // the four winning squares
    lastMove: null,                // { seat, cell }
    moveNo: 0, wins, draws,
  };
}

// ── Queries ──────────────────────────────────────────────────────────────────
export const waitingFor = s => (s.phase === 'playing' ? s.turn : null);
/** Whoever goes first plays red. */
export const colourOf = (s, seat) => (seat === s.first ? 'red' : 'yellow');

/** The square a disc dropped in this column would land on, or -1 if it's full. */
export function landing(board, col) {
  for (let r = ROWS - 1; r >= 0; r--) if (board[at(r, col)] === null) return at(r, col);
  return -1;
}
const lineThrough = (board, cell) => LINES_AT[cell].find(l => l.every(i => board[i] === board[cell])) ?? null;

// ── Actions ──────────────────────────────────────────────────────────────────
export function act(s, a) {
  switch (a.type) {
    case 'drop': {
      if (s.phase !== 'playing') throw new Error('The game is over.');
      if (a.seat !== s.turn) throw new Error('It\'s not your turn.');
      if (!Number.isInteger(a.col) || a.col < 0 || a.col >= COLS) throw new Error('Pick a column.');
      const cell = landing(s.board, a.col);
      if (cell < 0) throw new Error('That column is full.');
      const board = s.board.map((x, i) => (i === cell ? a.seat : x));
      const next = { ...s, board, turn: 1 - a.seat, moveNo: s.moveNo + 1, lastMove: { seat: a.seat, cell } };
      const line = lineThrough(board, cell);
      if (line) return { ...next, line, phase: 'gameOver', winner: a.seat, wins: s.wins.map((n, i) => (i === a.seat ? n + 1 : n)) };
      if (board.every(x => x !== null)) return { ...next, phase: 'gameOver', draws: s.draws + 1 };
      return next;
    }
    case 'newGame':
      if (s.phase !== 'gameOver') return s;
      return newGame({ first: 1 - s.first, wins: s.wins, draws: s.draws });
    default:
      throw new Error(`Unknown action ${a.type}`);
  }
}

// ── Computer players ─────────────────────────────────────────────────────────
const WIN = 100000;
const ORDER = [3, 2, 4, 1, 5, 0, 6];              // middle first: usually best, so the search is quicker
const DEPTH = { medium: 3, hard: 7 };
const WORTH = [0, 1, 5, 25];                      // a line with this many of ours and none of theirs

// (The search looks at a great many boards, so these two are written for speed)
const FLAT = LINES.flat();

/** How good the board looks for `seat`: every line still open to one side counts. */
function judge(board, seat, bold) {
  let ours = 0, their = 0;
  for (let i = 0; i < FLAT.length; i += 4) {
    let mine = 0, theirs = 0;
    for (let j = i; j < i + 4; j++) { const x = board[FLAT[j]]; if (x === seat) mine++; else if (x !== null) theirs++; }
    if (!theirs) ours += WORTH[mine]; else if (!mine) their += WORTH[theirs];
  }
  return ours * (1 + bold * 0.2) - their * (1 - bold * 0.2);
}

function wins(board, cell) {
  const seat = board[cell], lines = LINES_AT[cell];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (board[l[0]] === seat && board[l[1]] === seat && board[l[2]] === seat && board[l[3]] === seat) return true;
  }
  return false;
}

function search(board, seat, depth, alpha, beta, bold) {
  if (!depth) return judge(board, seat, bold);
  let best = -Infinity;
  for (const col of ORDER) {
    const cell = landing(board, col);
    if (cell < 0) continue;
    board[cell] = seat;
    // (a win with more of the search left is a sooner one, so it's worth more)
    const value = wins(board, cell) ? WIN + depth : -search(board, 1 - seat, depth - 1, -beta, -alpha, -bold);
    board[cell] = null;
    if (value > best) best = value;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best === -Infinity ? 0 : best;           // the board's full: a draw
}

/**
 * Every column that can be played, with how good it looks, best first. (Once a
 * column is clearly worse than the best, by more than `slack`, its exact score
 * doesn't matter, so the search moves on.)
 */
export function rankColumns(s, seat, level = 'hard', bold = 0, slack = 1) {
  const board = [...s.board];
  const open = ORDER.filter(col => landing(board, col) >= 0);
  let best = -Infinity;
  return open.map(col => {
    const cell = landing(board, col);
    board[cell] = seat;
    const score = wins(board, cell) ? WIN * 2 : -search(board, 1 - seat, (DEPTH[level] ?? 7) - 1, -Infinity, slack + 1 - best, -bold);
    board[cell] = null;
    best = Math.max(best, score);
    return { col, score };
  }).sort((a, b) => b.score - a.score);
}

const completes = (board, seat, col) => {
  const cell = landing(board, col);
  if (cell < 0) return false;
  const next = [...board];
  next[cell] = seat;
  return !!lineThrough(next, cell);
};
const COLUMNS = Array.from({ length: COLS }, (_, c) => c);

export function robotAction(s, seat, level = 'medium', style, rng = Math.random) {
  const pick = list => list[Math.floor(rng() * list.length)];
  const drop = col => ({ type: 'drop', seat, col });
  const open = COLUMNS.filter(c => landing(s.board, c) >= 0);
  if (level === 'easy') {
    // Good for little ones: often misses a win or a block, and otherwise plays anywhere
    const win = open.filter(c => completes(s.board, seat, c)), block = open.filter(c => completes(s.board, 1 - seat, c));
    if (win.length && rng() < 0.6) return drop(pick(win));
    if (block.length && rng() < 0.45) return drop(pick(block));
    return drop(pick(open));
  }
  // Moves about as good as the best: any will do, so that games aren't all alike
  const slack = level === 'hard' ? 1 : 6;
  const ranked = rankColumns(s, seat, level, style?.bold ?? 0, slack);
  return drop(pick(ranked.filter(m => m.score >= ranked[0].score - slack)).col);
}

/** For Suggest: a good column, and why. */
export function suggest(s, seat) {
  const wins = COLUMNS.find(c => completes(s.board, seat, c));
  if (wins != null) return { col: wins, reason: 'This wins: four in a row!' };
  const threats = COLUMNS.filter(c => completes(s.board, 1 - seat, c));
  if (threats.length) return { col: threats[0], reason: 'This blocks the other side: they\'d have four here next turn.' };
  const [best] = rankColumns(s, seat, 'hard');
  if (best.score > WIN / 2) return { col: best.col, reason: 'This leads to a win, whatever they do.' };
  if (best.score < -WIN / 2) return { col: best.col, reason: 'A tricky spot! This holds out the longest.' };
  const next = [...s.board];
  next[landing(next, best.col)] = seat;
  if (COLUMNS.some(c => completes(next, seat, c))) return { col: best.col, reason: 'This makes three in a row, so they\'ll have to block you.' };
  if (best.col === 3) return { col: 3, reason: 'The middle is part of the most lines, so it\'s a strong place to be.' };
  return { col: best.col, reason: 'This builds your lines and gets in the way of theirs.' };
}

// ── What each player may see ─────────────────────────────────────────────────
/** Nothing is hidden. */
export const viewFor = s => s;

/** Swap the players round so that `seat` becomes seat 0. (The board stays the way it is: discs fall down for everyone.) */
export function rotate(s, seat) {
  if (!seat) return s;
  const r = x => (x == null ? x : 1 - x);
  return {
    ...s, board: s.board.map(r), first: r(s.first), turn: r(s.turn), winner: r(s.winner), wins: [s.wins[1], s.wins[0]],
    lastMove: s.lastMove && { ...s.lastMove, seat: r(s.lastMove.seat) },
  };
}
