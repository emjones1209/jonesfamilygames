/**
 * A game of Five in a Row for two, three or four players, as a pure state
 * machine shared by the single-player game (run in the browser) and
 * play-together tables (run on the server). The board and the rules of lines
 * are in fiveRowRules.js.
 *
 * Players play on sides: with two or three players each is a side of their
 * own; four play as two teams of partners sitting opposite (seats 0 & 2 against
 * 1 & 3), sharing a chip colour and their lines. Chips, lines, colours and wins
 * belong to sides; hands and turns to seats. Partners can't see each other's
 * cards.
 *
 * Each player has 7 cards (6 with three or four). On your turn play one card
 * and put a chip on one of its squares (a ♦/♣ Jack anywhere empty; a ♠/♥ Jack
 * takes an opponent's chip off), then draw. A card whose two squares are both
 * taken is "dead": once a turn, before you play, you may swap it for a new one.
 * Two lines win (one with three players). If the board locks up and nobody can
 * play, the side with the most chips on it wins.
 *
 * `act(state, action)` returns the next state or throws an Error whose message
 * explains why the move isn't allowed:
 *   { type: 'play', seat, cardId, row, col }
 *   { type: 'swapDead', seat, cardId }
 *   { type: 'pass', seat }            only when you have no play at all
 *   { type: 'newGame' }               play again (the next player round starts)
 */
import { shuffle } from '../../utils/cardEngine.js';
import {
  handSize, linesToWin, buildDecks, emptyChips, spotsFor, isDead, jackKind, newLines, choosePlay, lockedSquares,
} from './fiveRowRules.js';

export const COLORS = ['blue', 'green', 'purple'];

/** How many sides play: one per player, or two teams with four players. */
export const sidesFor = players => (players === 4 ? 2 : players);
/** The side a seat plays on. */
export const sideOf = (s, seat) => seat % s.sides;
/** The seats on a side. */
export const seatsOf = (s, side) => Array.from({ length: s.players }, (_, seat) => seat).filter(seat => sideOf(s, seat) === side);

const nextSeat = (s, seat) => (seat + 1) % s.players;

export function newGame({ players = 2, first = 0, wins, draws = 0, colors, deck = shuffle(buildDecks()) } = {}) {
  const sides = sidesFor(players);
  const n = handSize(players);
  return {
    players,
    sides,
    toWin: linesToWin(players),                // lines a side needs to win
    chips: emptyChips(),                       // each square: null or the side whose chip it is
    lines: [],                                 // finished lines: [{ side, squares }]
    hands: Array.from({ length: players }, (_, seat) => deck.slice(seat * n, (seat + 1) * n)),
    deck: deck.slice(players * n),
    discard: [],
    first,                                     // the seat that started this game (the next seat round starts the next)
    turn: first,
    swapped: false,                            // a dead card has been swapped this turn
    passes: 0,                                 // turns passed in a row (all the way round: the board is stuck)
    phase: 'playing',                          // playing | gameOver
    winner: null,                              // the winning side
    winners: null,                             // …and its seats
    reason: null,                              // 'lines' | 'stuck' (the most chips on the board wins)
    lastMove: null,                            // { seat, kind: 'place' | 'remove' | 'swap' | 'pass', card, row, col, made }
    moveNo: 0,
    colors: colors ?? COLORS.slice(0, sides),  // each side's chip colour
    wins: wins ?? Array(sides).fill(0),        // games each side has won at this table
    draws,
  };
}

// ── Queries ──────────────────────────────────────────────────────────────────
export const waitingFor = s => (s.phase === 'playing' ? s.turn : null);
export const linesOf = (s, side) => s.lines.filter(l => l.side === side).length;
export const locked = s => lockedSquares(s.lines);

/** The seat's cards that can be played now (with at least one square to go on). */
export const playable = (s, seat) => (s.phase === 'playing' && s.turn === seat
  ? s.hands[seat].filter(c => c && spotsFor(s.chips, s.lines, c, sideOf(s, seat)).length) : []);

/** The seat's dead cards it could swap now. */
export const swappable = (s, seat) => (s.phase === 'playing' && s.turn === seat && !s.swapped
  ? s.hands[seat].filter(c => c && isDead(s.chips, c)) : []);

export const canPass = (s, seat) => s.phase === 'playing' && s.turn === seat && !playable(s, seat).length && !swappable(s, seat).length;

/** Chips each side has on the board. */
export const chipCounts = s => Array.from({ length: s.sides }, (_, side) => s.chips.flat().filter(x => x === side).length);

// ── Actions ──────────────────────────────────────────────────────────────────
/** Take the top card (turning the discards over into a new deck when it runs out). */
function draw(s) {
  let { deck, discard } = s;
  if (!deck.length) { deck = shuffle(discard); discard = []; }
  if (!deck.length) return { card: null, deck, discard };
  return { card: deck[0], deck: deck.slice(1), discard };
}

/**
 * The board can fill up with nobody making a line (most often with three
 * players), and once nobody can play, the side with the most chips on it wins
 * (null if that's a tie).
 */
function mostChips(s) {
  const counts = chipCounts(s);
  const top = Math.max(...counts);
  return counts.filter(n => n === top).length === 1 ? counts.indexOf(top) : null;
}

function finish(s, winner, reason) {
  const wins = winner == null ? s.wins : s.wins.map((n, i) => (i === winner ? n + 1 : n));
  return {
    ...s, phase: 'gameOver', winner, winners: winner == null ? null : seatsOf(s, winner), reason, wins,
    draws: winner == null ? s.draws + 1 : s.draws,
  };
}

const replaceCard = (s, seat, card) => {
  const { card: drawn, deck, discard } = draw({ ...s, discard: [...s.discard, card] });
  const hand = s.hands[seat].filter(c => c.id !== card.id);
  return { deck, discard, hands: s.hands.map((h, i) => (i === seat ? (drawn ? [...hand, drawn] : hand) : h)) };
};

export function act(s, a) {
  if (['play', 'swapDead', 'pass'].includes(a.type)) {
    if (s.phase !== 'playing') throw new Error('The game is over.');
    if (a.seat !== s.turn) throw new Error('It\'s not your turn.');
  }
  switch (a.type) {
    case 'play': {
      const side = sideOf(s, a.seat);
      const card = s.hands[a.seat].find(c => c?.id === a.cardId);
      if (!card) throw new Error('That card isn\'t in your hand.');
      const kind = jackKind(card);
      const spots = spotsFor(s.chips, s.lines, card, side);
      if (!spots.some(([r, c]) => r === a.row && c === a.col)) {
        const there = s.chips[a.row]?.[a.col];
        if (kind === 'remove') {
          throw new Error(there != null && there !== side ? 'That chip is part of a finished line — it can\'t be taken off.'
            : there === side && s.sides < s.players ? 'That\'s your team\'s chip! A ♠ or ♥ Jack takes an opponent\'s chip off.'
              : 'A ♠ or ♥ Jack takes one of your opponent\'s chips off: tap one.');
        }
        if (kind === 'wild') throw new Error('A wild Jack goes on any empty square (not a corner).');
        throw new Error(spots.length ? 'That card goes on one of its own squares — they\'re lit up.' : 'Both of that card\'s squares are taken.');
      }
      const chips = s.chips.map(row => [...row]);
      chips[a.row][a.col] = kind === 'remove' ? null : side;
      const made = kind === 'remove' ? [] : newLines(chips, s.lines, side, a.row, a.col);
      const lines = [...s.lines, ...made];
      const next = {
        ...s, chips, lines, ...replaceCard(s, a.seat, card),
        turn: nextSeat(s, a.seat), swapped: false, passes: 0, moveNo: s.moveNo + 1,
        lastMove: { seat: a.seat, kind: kind === 'remove' ? 'remove' : 'place', card, row: a.row, col: a.col, made: made.length },
      };
      if (lines.filter(l => l.side === side).length >= s.toWin) return finish({ ...next, turn: a.seat }, side, 'lines');
      return next;
    }

    case 'swapDead': {
      if (s.swapped) throw new Error('You can only swap one dead card a turn.');
      const card = s.hands[a.seat].find(c => c?.id === a.cardId);
      if (!card) throw new Error('That card isn\'t in your hand.');
      if (!isDead(s.chips, card)) throw new Error('That card can still be played — only a card with both squares taken can be swapped.');
      return { ...s, ...replaceCard(s, a.seat, card), swapped: true, lastMove: { seat: a.seat, kind: 'swap', card } };
    }

    case 'pass': {
      if (!canPass(s, a.seat)) throw new Error('You have a card you can play.');
      const passes = s.passes + 1;
      const next = { ...s, turn: nextSeat(s, a.seat), swapped: false, passes, lastMove: { seat: a.seat, kind: 'pass' } };
      return passes >= s.players ? finish(next, mostChips(next), 'stuck') : next;
    }

    case 'newGame':
      if (s.phase !== 'gameOver') return s;
      return newGame({ players: s.players, first: nextSeat(s, s.first), wins: s.wins, draws: s.draws, colors: s.colors });

    default:
      throw new Error(`Unknown action ${a.type}`);
  }
}

// ── Computer players ─────────────────────────────────────────────────────────
export function robotAction(s, seat, level, style) {
  const dead = swappable(s, seat);
  if (dead.length) return { type: 'swapDead', seat, cardId: dead[0].id };
  const play = choosePlay(s.chips, s.lines, s.hands[seat], sideOf(s, seat), level, Math.random, style?.bold ?? 0);
  if (!play) return { type: 'pass', seat };
  return { type: 'play', seat, cardId: play.card.id, row: play.row, col: play.col };
}

// ── What each player may see ─────────────────────────────────────────────────
const hide = cards => cards.map(() => null);

/** Your own hand; the other hands (your partner's too) and the deck stay face down. */
export function viewFor(s, seat) {
  return {
    ...s,
    hands: s.hands.map((h, i) => (i === seat ? h : hide(h))),
    deck: hide(s.deck),
  };
}

/**
 * Turn a state (or view) round so that `seat` becomes seat 0 (the others in
 * order after), and its side side 0. The board stays as it is.
 */
export function rotate(s, seat) {
  if (!seat) return s;
  const n = s.players, k = s.sides, shift = sideOf(s, seat);
  const r = x => (x == null ? x : (x - seat + n) % n);
  const rs = x => (x == null ? x : (x - shift + k) % k);
  const bySeat = a => a && a.map((_, i) => a[(i + seat) % n]);
  const bySide = a => a && a.map((_, i) => a[(i + shift) % k]);
  return {
    ...s,
    chips: s.chips.map(row => row.map(rs)),
    lines: s.lines.map(l => ({ ...l, side: rs(l.side) })),
    hands: bySeat(s.hands), colors: bySide(s.colors), wins: bySide(s.wins),
    first: r(s.first), turn: r(s.turn), winner: rs(s.winner), winners: s.winners && s.winners.map(r),
    lastMove: s.lastMove && { ...s.lastMove, seat: r(s.lastMove.seat) },
  };
}
