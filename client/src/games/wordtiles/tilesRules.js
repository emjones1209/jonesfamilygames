/**
 * Word Tiles: the board, the tiles, what a play is worth, and finding plays
 * (for the robots, and for Suggest). Our own board layout and letter values.
 *
 * The board is 225 squares, row by row: null, or { letter, blank, id }.
 * A play is a list of tiles put down: [{ id, at, letter, blank }].
 */
export const SIZE = 15;
export const CENTER = 112;
export const RACK = 7;
export const ALL_TILES_BONUS = 40;

// The top left quarter, middle row and column included; the rest mirrors it.
// d/t: double or triple letter, D/T: double or triple word
const QUARTER = [
  '..T..d..',
  '.d..D..t',
  'T..t..d.',
  '..t..D..',
  '.D..d..d',
  'd..D..t.',
  '..d..t..',
  '.t..d..D',
];
const fold = x => (x > 7 ? 14 - x : x);
export const SQUARES = Array.from({ length: SIZE * SIZE }, (_, i) => QUARTER[fold(Math.floor(i / SIZE))][fold(i % SIZE)]);
const letterTimes = at => ({ d: 2, t: 3 }[SQUARES[at]] ?? 1);
const wordTimes = at => ({ D: 2, T: 3 }[SQUARES[at]] ?? 1);

const COUNTS = { a: 8, b: 2, c: 3, d: 4, e: 12, f: 2, g: 3, h: 3, i: 7, j: 1, k: 1, l: 4, m: 3, n: 6, o: 7, p: 2, q: 1, r: 6, s: 5, t: 6, u: 4, v: 2, w: 2, x: 1, y: 2, z: 1 };
export const VALUES = { a: 1, b: 4, c: 3, d: 2, e: 1, f: 4, g: 3, h: 3, i: 1, j: 8, k: 5, l: 2, m: 3, n: 1, o: 1, p: 3, q: 10, r: 1, s: 1, t: 1, u: 2, v: 5, w: 4, x: 8, y: 4, z: 10 };
const BLANKS = 2;

/** All 100 tiles: { id, letter } (letter null for a blank). */
export function allTiles() {
  const letters = Object.entries(COUNTS).flatMap(([letter, n]) => Array(n).fill(letter));
  return [...letters, ...Array(BLANKS).fill(null)].map((letter, id) => ({ id, letter }));
}
export const tileValue = tile => (tile.blank || !tile.letter ? 0 : VALUES[tile.letter]);
export const rackPoints = rack => rack.reduce((n, t) => n + tileValue(t), 0);

export const rowOf = at => Math.floor(at / SIZE);
export const colOf = at => at % SIZE;

/** The square next door, or -1 off the edge. step: 1, -1 (along a row), 15 or -15 (up and down). */
function beside(at, step) {
  const to = at + step;
  if (to < 0 || to >= SIZE * SIZE || (Math.abs(step) === 1 && rowOf(to) !== rowOf(at))) return -1;
  return to;
}

/**
 * What putting these tiles down makes: { words: [{ word, score, cells }], score },
 * the main word first. Throws an Error if they can't go like that (it doesn't
 * check that the words are real).
 */
export function judge(board, play) {
  if (!play.length) throw new Error('Put some tiles on the board first.');
  const laid = new Map();
  for (const t of play) {
    if (!Number.isInteger(t.at) || t.at < 0 || t.at >= SIZE * SIZE) throw new Error('Put the tiles on the board.');
    if (board[t.at] || laid.has(t.at)) throw new Error('There\'s already a tile there.');
    if (!/^[a-z]$/.test(t.letter ?? '')) throw new Error('Choose a letter for your blank.');
    laid.set(t.at, t);
  }
  const tile = at => laid.get(at) ?? board[at];
  const oneRow = play.every(t => rowOf(t.at) === rowOf(play[0].at)), oneCol = play.every(t => colOf(t.at) === colOf(play[0].at));
  if (!oneRow && !oneCol) throw new Error('Tiles go in one line, across or down.');

  /** The word through a square, along `step`. */
  const wordAt = (at, step) => {
    let start = at;
    for (let b = beside(start, -step); b >= 0 && tile(b); b = beside(b, -step)) start = b;
    const cells = [];
    for (let b = start; b >= 0 && tile(b); b = beside(b, step)) cells.push(b);
    return cells;
  };
  // (One tile alone: its main word is whichever way makes one)
  const along = play.length > 1 ? (oneRow ? 1 : SIZE) : wordAt(play[0].at, 1).length > 1 ? 1 : SIZE;
  const main = wordAt(play[0].at, along);
  if (play.some(t => !main.includes(t.at))) throw new Error('No gaps: the tiles have to join up into one word.');
  if (board.every(x => !x)) {
    if (!laid.has(CENTER)) throw new Error('The first word goes across the star in the middle.');
    if (play.length < 2) throw new Error('The first word needs at least two letters.');
  } else if (!play.some(t => [1, -1, SIZE, -SIZE].some(step => { const b = beside(t.at, step); return b >= 0 && board[b]; }))) {
    throw new Error('Your word has to join on to one that\'s there.');
  }
  const across = along === 1 ? SIZE : 1;
  const words = [main, ...play.map(t => wordAt(t.at, across))].filter(cells => cells.length > 1).map(cells => {
    let sum = 0, times = 1;
    for (const at of cells) {
      const fresh = laid.has(at);
      sum += tileValue(tile(at)) * (fresh ? letterTimes(at) : 1);
      if (fresh) times *= wordTimes(at);
    }
    return { word: cells.map(at => tile(at).letter).join(''), score: sum * times, cells };
  });
  return { words, score: words.reduce((n, w) => n + w.score, 0) + (play.length === RACK ? ALL_TILES_BONUS : 0) };
}

/**
 * Every play this rack can make: [{ word, score, play }]. Works along each row
 * (then each column): from every place a word could start, it adds letter
 * after letter while there's still a word that begins that way.
 */
export function findPlays(board, rack, dict) {
  const found = [];
  const empty = board.every(x => !x);
  const letters = Array(26).fill(0);
  let blanks = 0;
  for (const t of rack) if (t.letter) letters[t.letter.charCodeAt(0) - 97]++; else blanks++;
  const kinds = letters.map((n, i) => (n ? i : -1)).filter(i => i >= 0);

  for (const [step, cross] of [[1, SIZE], [SIZE, 1]]) {
    for (let line = 0; line < SIZE; line++) {
      const cells = Array.from({ length: SIZE }, (_, i) => line * cross + i * step);
      // For each empty square: must a tile here join on (anchor)? Which letters make a good word the other way, and what's it worth?
      const info = cells.map(at => {
        if (board[at]) return null;
        let before = '', after = '', sum = 0;
        for (let b = beside(at, -cross); b >= 0 && board[b]; b = beside(b, -cross)) { before = board[b].letter + before; sum += tileValue(board[b]); }
        for (let b = beside(at, cross); b >= 0 && board[b]; b = beside(b, cross)) { after += board[b].letter; sum += tileValue(board[b]); }
        const crossed = !!(before || after);
        let fits = (1 << 26) - 1;
        if (crossed) {
          fits = 0;
          for (let i = 0; i < 26; i++) if (dict.has(before + String.fromCharCode(97 + i) + after)) fits |= 1 << i;
        }
        const left = beside(at, -step), right = beside(at, step);
        const anchor = empty ? at === CENTER : crossed || (left >= 0 && !!board[left]) || (right >= 0 && !!board[right]);
        return { crossed, sum, fits, anchor, lt: letterTimes(at), wt: wordTimes(at) };
      });
      if (!info.some(x => x?.anchor)) continue;

      const put = [];
      const go = (i, lo, hi, depth, joined, sum, times, crosses) => {
        const at = cells[i];
        if ((i === SIZE || !board[at]) && joined && depth > 1 && dict.words[lo].length === depth) {
          found.push({ word: dict.words[lo], score: sum * times + crosses + (put.length === RACK ? ALL_TILES_BONUS : 0), play: put.map(p => ({ ...p })) });
        }
        if (i === SIZE) return;
        if (board[at]) {
          const next = dict.narrow(lo, hi, depth, board[at].letter.charCodeAt(0));
          if (next) go(i + 1, next[0], next[1], depth + 1, joined, sum + tileValue(board[at]), times, crosses);
          return;
        }
        if (put.length === rack.length) return;
        const { crossed, sum: side, fits, anchor, lt, wt } = info[i];
        const lay = (k, blank) => {
          if (!(fits & (1 << k))) return;
          const next = dict.narrow(lo, hi, depth, 97 + k);
          if (!next) return;
          const letter = String.fromCharCode(97 + k);
          const worth = blank ? 0 : VALUES[letter] * lt;
          put.push({ at, letter, blank });
          go(i + 1, next[0], next[1], depth + 1, joined || anchor, sum + worth, times * wt, crosses + (crossed ? (side + worth) * wt : 0));
          put.pop();
        };
        for (const k of kinds) if (letters[k]) { letters[k]--; lay(k, false); letters[k]++; }
        if (blanks) { blanks--; for (let k = 0; k < 26; k++) lay(k, true); blanks++; }
      };
      for (let i = 0; i < SIZE; i++) {
        if (i && board[cells[i - 1]]) continue;                         // (a word starts after a gap)
        let gaps = 0, reach = false;
        for (let j = i; j < SIZE && gaps < rack.length; j++) if (!board[cells[j]]) { gaps++; if (info[j].anchor) { reach = true; break; } }
        if (reach) go(i, 0, dict.words.length, 0, false, 0, 1, 0);
      }
    }
  }
  return found;
}

/** Gives a found play the rack's own tiles, ready to put down. */
export function withTiles(rack, play) {
  const left = [...rack];
  return play.map(p => {
    const [tile] = left.splice(left.findIndex(t => (p.blank ? !t.letter : t.letter === p.letter)), 1);
    return { id: tile.id, at: p.at, letter: p.letter, blank: p.blank };
  });
}
