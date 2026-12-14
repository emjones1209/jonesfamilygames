/**
 * Five in a Row: the board, the cards, and the lines — and the computer
 * players' judgement. The game itself (turns, drawing, winning) is in
 * fiveRowEngine.js.
 *
 * The board is 10 × 10: a free square in each corner, and every card of a
 * deck except the Jacks twice over (96 squares). Play a card from your hand and
 * put a chip on one of its two squares. Jacks are special:
 *   ♦ and ♣ Jacks are wild: a chip on any empty square
 *   ♠ and ♥ Jacks take one of your opponent's chips off the board (not one
 *   that's part of a finished line)
 * Five chips in a row — across, down or diagonally — make a line. The corners
 * count for everyone. Two players need two lines to win; the two lines may
 * share one chip.
 *
 * A board is `chips`: 10 rows of 10, each null or the seat whose chip it is.
 */
import { SUIT_SYMBOLS } from '../../utils/cardEngine.js';

export const SIZE = 10;
export const LINE = 5;
export const HAND_SIZE = 7;
export const LINES_TO_WIN = 2;

const SUIT = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
// Our own layout: the two squares of each card are never in the same row or
// column, nor within three squares of each other ('**' = a free corner)
const LAYOUT = [
  ' **  QC  5D  9C  6C  3D  7D  KS  2D  **',
  ' 6S 10H  3C  QD  5C  KH 10S  3H  QS  KC',
  ' KH  9D  AH  8C  2D  6H  2S  6S  8D  9S',
  ' 5S  8H  7C  6D  4H  7S  8S 10D  AD  7H',
  ' 4C  6H  9C  QH  5S 10H  5H  4D  9H  4S',
  ' 2C  3S  7H  2H  7D  6C  3C 10C  5C  KD',
  ' AC  KD  9H 10C  3H  KS  8D  9S  7C  9D',
  ' 8S  QS  2S  8H  2C  AS 10D  AD  4H 10S',
  ' 6D  4S  3D  5H  QH  5D  4D  3S  7S  AC',
  ' **  AS  QD  KC  4C  8C  2H  AH  QC  **',
];

/** BOARD[r][c] = { rank, suit, key } for a card's square, or null for a free corner. */
export const BOARD = LAYOUT.map(row => row.trim().split(/\s+/).map(code => {
  if (code === '**') return null;
  const rank = code.slice(0, -1), suit = SUIT[code.slice(-1)];
  return { rank, suit, key: `${rank}-${suit}` };
}));

export const isCorner = (r, c) => BOARD[r][c] == null;
export const cardKey = card => `${card.rank}-${card.suit}`;
export const cardName = card => `${card.rank}${SUIT_SYMBOLS[card.suit]}`;

/** The two squares for each card: key → [[r, c], [r, c]]. */
export const SQUARES = {};
BOARD.forEach((row, r) => row.forEach((sq, c) => { if (sq) (SQUARES[sq.key] ||= []).push([r, c]); }));

/** 'wild' (♦ ♣ Jacks), 'remove' (♠ ♥ Jacks), or null for any other card. */
export function jackKind(card) {
  if (card.rank !== 'J') return null;
  return card.suit === 'diamonds' || card.suit === 'clubs' ? 'wild' : 'remove';
}

/** Two decks: 104 cards, each with its own id. */
export function buildDecks() {
  const cards = [];
  for (const deck of [1, 2]) {
    for (const suit of ['spades', 'hearts', 'diamonds', 'clubs']) {
      for (const rank of ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']) {
        cards.push({ rank, suit, id: `${rank}-${suit}-${deck}` });
      }
    }
  }
  return cards;
}

export const emptyChips = () => Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
export const other = seat => 1 - seat;
const inside = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
const owns = (chips, seat, r, c) => isCorner(r, c) || chips[r][c] === seat;

/** Squares that are part of a finished line (their chips can't be taken off). */
export function lockedSquares(lines) {
  const set = new Set();
  for (const l of lines) for (const [r, c] of l.squares) set.add(`${r},${c}`);
  return set;
}

/**
 * Where `card` can go for `seat`: [[r, c], ...]. For a ♠/♥ Jack these are the
 * opponent's chips it could take off.
 */
export function spotsFor(chips, lines, card, seat) {
  const kind = jackKind(card);
  const out = [];
  if (kind === 'wild') {
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (!isCorner(r, c) && chips[r][c] == null) out.push([r, c]);
  } else if (kind === 'remove') {
    const locked = lockedSquares(lines);
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) if (chips[r][c] != null && chips[r][c] !== seat && !locked.has(`${r},${c}`)) out.push([r, c]);
    }
  } else {
    for (const [r, c] of SQUARES[cardKey(card)] ?? []) if (chips[r][c] == null) out.push([r, c]);
  }
  return out;
}

/** A card with both its squares taken: it can be swapped for a new one. */
export const isDead = (chips, card) => !jackKind(card) && (SQUARES[cardKey(card)] ?? []).every(([r, c]) => chips[r][c] != null);

const DIRECTIONS = [[0, 1], [1, 0], [1, 1], [1, -1]];

/** Every run of five squares on the board that passes through (r, c). */
export function windowsThrough(r, c) {
  const out = [];
  for (const [dr, dc] of DIRECTIONS) {
    for (let back = 0; back < LINE; back++) {
      const sr = r - dr * back, sc = c - dc * back;
      const squares = Array.from({ length: LINE }, (_, i) => [sr + dr * i, sc + dc * i]);
      if (squares.every(([a, b]) => inside(a, b))) out.push({ dir: [dr, dc], squares });
    }
  }
  return out;
}

const overlap = (a, b) => a.filter(([r, c]) => b.some(([x, y]) => x === r && y === c)).length;

/**
 * The new lines `seat` makes with a chip just put on (r, c): [{ seat, squares }].
 * A new line may share at most one square with each of the seat's lines
 * already made (so a row of nine makes two lines, but a row of six only one).
 */
export function newLines(chips, lines, seat, r, c) {
  const mine = lines.filter(l => l.seat === seat).map(l => l.squares);
  const found = [];
  for (const [dr, dc] of DIRECTIONS) {
    // Windows through (r, c) in this direction that are all ours, the ones
    // nearest the start first
    const windows = windowsThrough(r, c)
      .filter(w => w.dir[0] === dr && w.dir[1] === dc && w.squares.every(([a, b]) => owns(chips, seat, a, b)))
      .reverse();
    for (const w of windows) {
      if ([...mine, ...found.map(f => f.squares)].every(sq => overlap(sq, w.squares) <= 1)) found.push({ seat, squares: w.squares });
    }
  }
  return found;
}

// ── The computer players ────────────────────────────────────────────────────
// A run of five is worth more the more of it is filled. Building is a run with
// no enemy chip in it; blocking is the same, seen from the other side.
const BUILD = [1, 5, 25, 140, 0];          // by how many of the five are ours already (4 → it's a line: scored apart)
const BLOCK = [0, 3, 14, 90, 2500];        // by how many of the five are theirs

/** Can this run of five still become a new line for `seat`? */
const usable = (lines, seat, squares) => lines.every(l => l.seat !== seat || overlap(l.squares, squares) <= 1);

/** How good a chip on (r, c) would be for `seat`: { score, made, blocks, builds }. */
export function judgePlace(chips, lines, seat, r, c, bold = 0) {
  const them = other(seat);
  let build = 0, block = 0, bestOurs = 0, bestTheirs = 0;
  for (const w of windowsThrough(r, c)) {
    const rest = w.squares.filter(([a, b]) => a !== r || b !== c);
    const theirChips = rest.filter(([a, b]) => chips[a][b] === them).length;
    const ourChips = rest.filter(([a, b]) => chips[a][b] === seat).length;
    const corners = rest.filter(([a, b]) => isCorner(a, b)).length;
    if (!theirChips && usable(lines, seat, w.squares)) {
      build += BUILD[Math.min(ourChips + corners, 3)];
      bestOurs = Math.max(bestOurs, ourChips + corners);
    }
    if (!ourChips && usable(lines, them, w.squares)) {
      block += BLOCK[theirChips + corners];
      bestTheirs = Math.max(bestTheirs, theirChips + corners);
    }
  }
  const trial = chips.map(row => [...row]);
  trial[r][c] = seat;
  const made = newLines(trial, lines, seat, r, c).length;
  const score = made * 20000 + build * (1 + 0.3 * bold) + block * (1 - 0.3 * bold);
  return { score, made, blocks: bestTheirs, builds: bestOurs };
}

/** How good taking the opponent's chip off (r, c) would be for `seat`. */
export function judgeRemove(chips, lines, seat, r, c) {
  const them = other(seat);
  let gain = 0, worst = 0;
  for (const w of windowsThrough(r, c)) {
    const rest = w.squares.filter(([a, b]) => a !== r || b !== c);
    if (rest.some(([a, b]) => chips[a][b] === seat) || !usable(lines, them, w.squares)) continue;
    const theirs = Math.min(rest.filter(([a, b]) => chips[a][b] === them || isCorner(a, b)).length + 1, 4);
    gain += BLOCK[theirs];
    worst = Math.max(worst, theirs);
  }
  return { score: gain, breaks: worst };
}

// What using up a Jack costs (a careful player saves them for when they matter)
const JACK_COST = { easy: { wild: 0, remove: 0 }, medium: { wild: 60, remove: 60 }, hard: { wild: 140, remove: 120 } };

/**
 * Every play `seat` could make with its hand, judged: [{ card, row, col, score, ... }],
 * best first.
 */
export function judgeAll(chips, lines, hand, seat, level = 'hard', bold = 0) {
  const cost = JACK_COST[level] ?? JACK_COST.hard;
  const out = [];
  const seen = new Set();
  for (const card of hand) {
    if (!card) continue;
    const kind = jackKind(card);
    const sameKind = kind ? `J-${kind}` : cardKey(card);
    if (seen.has(sameKind)) continue;            // (a second card just like one already judged)
    seen.add(sameKind);
    for (const [r, c] of spotsFor(chips, lines, card, seat)) {
      if (kind === 'remove') {
        const j = judgeRemove(chips, lines, seat, r, c);
        out.push({ card, row: r, col: c, kind, score: j.score - cost.remove * (1 - 0.3 * bold), breaks: j.breaks });
      } else {
        const j = judgePlace(chips, lines, seat, r, c, bold);
        out.push({ card, row: r, col: c, kind, ...j, score: j.score - (kind === 'wild' ? cost.wild * (1 + 0.3 * Math.min(bold, 0)) : 0) });
      }
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** The play a computer player makes (or null if there's none). */
export function choosePlay(chips, lines, hand, seat, level = 'hard', rng = Math.random, bold = 0) {
  const plays = judgeAll(chips, lines, hand, seat, level, bold);
  if (!plays.length) return null;
  if (level === 'easy') {
    // Always takes a line, and mostly stops one; otherwise any fair play
    if (plays[0].made || (plays[0].blocks >= 4 && rng() < 0.7)) return plays[0];
    const ordinary = plays.filter(p => !p.kind);
    const pool = (ordinary.length ? ordinary : plays).slice(0, Math.max(3, Math.ceil(plays.length / 2)));
    return pool[Math.floor(rng() * pool.length)];
  }
  if (level === 'medium') {
    // Sees the big things, but is a little careless otherwise
    const top = plays[0].score;
    const close = plays.filter(p => p.score >= top - 20);
    return close[Math.floor(rng() * close.length)];
  }
  return plays[0];
}

/** Why a play is good, in a few words each (for Suggest). */
export function explainPlay(play) {
  const why = [];
  if (play.made) why.push(play.made > 1 ? 'It finishes two lines!' : 'It finishes a line of five!');
  if (play.kind === 'remove') {
    why.push(play.breaks >= 4 ? 'It breaks up a row where your opponent has four.' : 'It breaks up your opponent\'s best row.');
    return why;
  }
  if (play.blocks >= 4 && !play.made) why.push('It stops your opponent finishing a line.');
  else if (play.blocks === 3) why.push('It blocks a row where your opponent has three.');
  if (!play.made && play.builds >= 3) why.push(`It gives you ${play.builds + 1} in a row.`);
  else if (!play.made && play.builds === 2) why.push('It builds towards a line.');
  if (play.kind === 'wild') why.push('It uses a wild Jack — worth it here.');
  if (!why.length) why.push('It\'s the best spot for your cards right now.');
  return why;
}
