/**
 * A game of Five in a Row for two or three players, as a pure state machine
 * shared by the single-player game (run in the browser) and play-together
 * tables (run on the server). The board and the rules of lines are in
 * fiveRowRules.js.
 *
 * Each player has 7 cards (6 with three players). On your turn play one card
 * and put a chip on one of its squares (a ♦/♣ Jack anywhere empty; a ♠/♥ Jack
 * takes an opponent's chip off), then draw. A card whose two squares are both
 * taken is "dead": once a turn, before you play, you may swap it for a new one.
 * Two players need two lines to win; three players, each for themselves, one.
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

const nextSeat = (s, seat) => (seat + 1) % s.players;

export function newGame({
  players = 2, first = 0, wins = Array(players).fill(0), draws = 0, colors = COLORS.slice(0, players), deck = shuffle(buildDecks()),
} = {}) {
  const n = handSize(players);
  return {
    players,
    toWin: linesToWin(players),                // lines needed to win
    chips: emptyChips(),
    lines: [],                                 // finished lines: [{ seat, squares }]
    hands: Array.from({ length: players }, (_, seat) => deck.slice(seat * n, (seat + 1) * n)),
    deck: deck.slice(players * n),
    discard: [],
    first,                                     // who started this game (the next seat round starts the next)
    turn: first,
    swapped: false,                            // a dead card has been swapped this turn
    passes: 0,                                 // turns passed in a row (all the way round: the board is stuck)
    phase: 'playing',                          // playing | gameOver
    winner: null,
    reason: null,                              // 'lines' | 'stuck' (the most chips on the board wins)
    lastMove: null,                            // { seat, kind: 'place' | 'remove' | 'swap' | 'pass', card, row, col, made }
    moveNo: 0,
    colors,                                    // each seat's chip colour
    wins, draws,                               // running totals at this table
  };
}

// ── Queries ──────────────────────────────────────────────────────────────────
export const waitingFor = s => (s.phase === 'playing' ? s.turn : null);
export const linesOf = (s, seat) => s.lines.filter(l => l.seat === seat).length;
export const locked = s => lockedSquares(s.lines);

/** The seat's cards that can be played now (with at least one square to go on). */
export const playable = (s, seat) => (s.phase === 'playing' && s.turn === seat
  ? s.hands[seat].filter(c => c && spotsFor(s.chips, s.lines, c, seat).length) : []);

/** The seat's dead cards it could swap now. */
export const swappable = (s, seat) => (s.phase === 'playing' && s.turn === seat && !s.swapped
  ? s.hands[seat].filter(c => c && isDead(s.chips, c)) : []);

export const canPass = (s, seat) => s.phase === 'playing' && s.turn === seat && !playable(s, seat).length && !swappable(s, seat).length;

// ── Actions ──────────────────────────────────────────────────────────────────
/** Take the top card (turning the discards over into a new deck when it runs out). */
function draw(s) {
  let { deck, discard } = s;
  if (!deck.length) { deck = shuffle(discard); discard = []; }
  if (!deck.length) return { card: null, deck, discard };
  return { card: deck[0], deck: deck.slice(1), discard };
}

/** Chips each seat has on the board. */
export const chipCounts = s => Array.from({ length: s.players }, (_, seat) => s.chips.flat().filter(x => x === seat).length);

/**
 * The board can fill up with nobody making a line (most often with three
 * players), and once nobody can play, whoever has the most chips on it wins
 * (null if that's a tie).
 */
function mostChips(s) {
  const counts = chipCounts(s);
  const top = Math.max(...counts);
  return counts.filter(n => n === top).length === 1 ? counts.indexOf(top) : null;
}

function finish(s, winner, reason) {
  const wins = winner == null ? s.wins : s.wins.map((n, i) => (i === winner ? n + 1 : n));
  return { ...s, phase: 'gameOver', winner, reason, wins, draws: winner == null ? s.draws + 1 : s.draws };
}

export function act(s, a) {
  if (['play', 'swapDead', 'pass'].includes(a.type)) {
    if (s.phase !== 'playing') throw new Error('The game is over.');
    if (a.seat !== s.turn) throw new Error('It\'s not your turn.');
  }
  switch (a.type) {
    case 'play': {
      const card = s.hands[a.seat].find(c => c?.id === a.cardId);
      if (!card) throw new Error('That card isn\'t in your hand.');
      const kind = jackKind(card);
      const spots = spotsFor(s.chips, s.lines, card, a.seat);
      if (!spots.some(([r, c]) => r === a.row && c === a.col)) {
        if (kind === 'remove') throw new Error(s.chips[a.row]?.[a.col] != null && s.chips[a.row][a.col] !== a.seat
          ? 'That chip is part of a finished line — it can\'t be taken off.'
          : 'A ♠ or ♥ Jack takes one of your opponent\'s chips off: tap one.');
        if (kind === 'wild') throw new Error('A wild Jack goes on any empty square (not a corner).');
        throw new Error(spots.length ? 'That card goes on one of its own squares — they\'re lit up.' : 'Both of that card\'s squares are taken.');
      }
      const chips = s.chips.map(row => [...row]);
      chips[a.row][a.col] = kind === 'remove' ? null : a.seat;
      const made = kind === 'remove' ? [] : newLines(chips, s.lines, a.seat, a.row, a.col);
      const lines = [...s.lines, ...made];
      const { card: drawn, deck, discard } = draw({ ...s, discard: [...s.discard, card] });
      const hand = s.hands[a.seat].filter(c => c.id !== card.id);
      const next = {
        ...s, chips, lines, deck, discard,
        hands: s.hands.map((h, i) => (i === a.seat ? (drawn ? [...hand, drawn] : hand) : h)),
        turn: nextSeat(s, a.seat), swapped: false, passes: 0, moveNo: s.moveNo + 1,
        lastMove: { seat: a.seat, kind: kind === 'remove' ? 'remove' : 'place', card, row: a.row, col: a.col, made: made.length },
      };
      if (lines.filter(l => l.seat === a.seat).length >= s.toWin) return finish({ ...next, turn: a.seat }, a.seat, 'lines');
      return next;
    }

    case 'swapDead': {
      if (s.swapped) throw new Error('You can only swap one dead card a turn.');
      const card = s.hands[a.seat].find(c => c?.id === a.cardId);
      if (!card) throw new Error('That card isn\'t in your hand.');
      if (!isDead(s.chips, card)) throw new Error('That card can still be played — only a card with both squares taken can be swapped.');
      const { card: drawn, deck, discard } = draw({ ...s, discard: [...s.discard, card] });
      const hand = s.hands[a.seat].filter(c => c.id !== card.id);
      return {
        ...s, deck, discard, swapped: true,
        hands: s.hands.map((h, i) => (i === a.seat ? (drawn ? [...hand, drawn] : hand) : h)),
        lastMove: { seat: a.seat, kind: 'swap', card },
      };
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
  const hand = s.hands[seat];
  const dead = swappable(s, seat);
  if (dead.length) return { type: 'swapDead', seat, cardId: dead[0].id };
  const play = choosePlay(s.chips, s.lines, hand, seat, level, Math.random, style?.bold ?? 0);
  if (!play) return { type: 'pass', seat };
  return { type: 'play', seat, cardId: play.card.id, row: play.row, col: play.col };
}

// ── What each player may see ─────────────────────────────────────────────────
const hide = cards => cards.map(() => null);

/** Your own hand; the other hands and the deck stay face down. */
export function viewFor(s, seat) {
  return {
    ...s,
    hands: s.hands.map((h, i) => (i === seat ? h : hide(h))),
    deck: hide(s.deck),
  };
}

/** Turn a state (or view) round so that `seat` becomes seat 0 (the others in order after). The board stays as it is. */
export function rotate(s, seat) {
  if (!seat) return s;
  const n = s.players;
  const r = x => (x == null ? x : (x - seat + n) % n);
  const arr = a => a && a.map((_, i) => a[(i + seat) % n]);
  return {
    ...s,
    chips: s.chips.map(row => row.map(r)),
    lines: s.lines.map(l => ({ ...l, seat: r(l.seat) })),
    hands: arr(s.hands), colors: arr(s.colors), wins: arr(s.wins),
    first: r(s.first), turn: r(s.turn), winner: r(s.winner),
    lastMove: s.lastMove && { ...s.lastMove, seat: r(s.lastMove.seat) },
  };
}
