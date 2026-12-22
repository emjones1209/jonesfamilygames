/**
 * Crazy Eights for two to four players, as a pure state machine shared by the
 * single-player game (run in the browser) and play-together tables (run on the
 * server).
 *
 * Play a card that matches the top of the pile by suit or by rank, or an 8,
 * which goes on anything and lets you name the suit. Can't (or won't)? Draw a
 * card: if it fits you may play it, otherwise your turn passes. First to empty
 * their hand wins the points left in everyone else's.
 *
 * With special cards on (the usual way to play):
 *   2  the next player draws two — unless they put a 2 on it, passing on four, and so on
 *   Q  skips the next player
 *   A  turns the direction of play round (with two players: the same as a Q)
 *
 * `act(state, action)` returns the next state or throws an Error whose message
 * explains why the move isn't allowed:
 *   { type: 'play', seat, cardId, suit }   suit: the one you name, for an 8
 *   { type: 'draw', seat }                 one card, or all the 2s have added up to
 *   { type: 'pass', seat }                 keep the card you've just drawn
 *   { type: 'nextHand' } / { type: 'newGame' }
 */
import { buildDeck, shuffle, SUITS } from '../../utils/cardEngine.js';

export const TARGET_CHOICES = [0, 100, 200];          // 0: just one hand
export const handSize = players => (players === 2 ? 7 : 5);

const PIPS = { A: 1, J: 10, Q: 10, K: 10, 8: 50 };
export const pointsOf = card => PIPS[card.rank] ?? Number(card.rank);
export const handPoints = hand => hand.reduce((n, c) => n + pointsOf(c), 0);

/** What a card does when it's played: 'wild' | 'two' | 'skip' | 'reverse' | null. */
export function powerOf(card, special = true) {
  if (card.rank === '8') return 'wild';
  return special ? { 2: 'two', Q: 'skip', A: 'reverse' }[card.rank] ?? null : null;
}

function deal(base, deck = shuffle(buildDeck())) {
  const n = handSize(base.players);
  const hands = Array.from({ length: base.players }, (_, i) => deck.slice(i * n, (i + 1) * n));
  const rest = deck.slice(base.players * n);
  // Turn up a plain card to start on
  const at = rest.findIndex(c => !powerOf(c));
  const [top] = rest.splice(at, 1);
  return {
    ...base, hands, stock: rest, pile: [top], suit: top.suit, dir: 1, turn: base.first, owed: 0, drawn: null, stuck: 0,
    lacks: Array(base.players).fill(null), phase: 'playing', handWinner: null, handScore: 0, blocked: false, lastMove: null,
  };
}

export function newGame({ players = 2, target = 100, special = true, first = 0, deck } = {}) {
  return deal({ players, target, special, first, handNo: 1, scores: Array(players).fill(0), winner: null }, deck);
}

// ── Queries ──────────────────────────────────────────────────────────────────
export const waitingFor = s => (s.phase === 'playing' ? s.turn : null);
export const topCard = s => s.pile.at(-1);

/** Does this card go on the pile now? */
export function fits(s, card) {
  if (s.owed) return card.rank === '2';                         // only another 2 answers a 2
  return card.rank === '8' || card.suit === s.suit || card.rank === topCard(s).rank;
}

/** The seat's cards it could play now (after drawing: only the one just drawn). */
export const playable = (s, seat) => (waitingFor(s) === seat
  ? s.hands[seat].filter(c => c && (!s.drawn || c.id === s.drawn) && fits(s, c)) : []);

const next = (s, seat, steps = 1, dir = s.dir) => (((seat + dir * steps) % s.players) + s.players) % s.players;

// ── Actions ──────────────────────────────────────────────────────────────────
/** Takes up to n cards off the stock, turning the pile over (but its top card) when it runs out. */
function take(s, n) {
  let { stock, pile } = s;
  const cards = [];
  while (cards.length < n) {
    if (!stock.length) {
      if (pile.length < 2) break;                               // everything's in people's hands
      stock = shuffle(pile.slice(0, -1));
      pile = pile.slice(-1);
    }
    cards.push(stock[0]);
    stock = stock.slice(1);
  }
  return { cards, stock, pile };
}

/** The hand's over: the winner scores what's left in the others' hands (less their own, if it was blocked). */
function finish(s, seat, blocked = false) {
  const left = s.hands.map(handPoints);
  const handScore = left.reduce((a, b) => a + b, 0) - left[seat] * (blocked ? s.players : 1);
  const scores = s.scores.map((n, i) => (i === seat ? n + handScore : n));
  const over = scores[seat] >= s.target;
  return { ...s, scores, handWinner: seat, handScore, blocked, phase: over ? 'gameOver' : 'handOver', winner: over ? seat : null };
}

/** The turn passes. If it's gone all the way round with nobody able to do anything, the hand is blocked. */
function moveOn(s, { steps = 1, stuck = 0 } = {}) {
  const on = { ...s, turn: next(s, s.turn, steps), drawn: null, stuck };
  if (stuck < s.players) return on;
  const left = s.hands.map(handPoints);
  return finish(on, left.indexOf(Math.min(...left)), true);
}

export function act(s, a) {
  if (['play', 'draw', 'pass'].includes(a.type)) {
    if (s.phase !== 'playing') throw new Error('The hand is over.');
    if (a.seat !== s.turn) throw new Error('It\'s not your turn.');
  }
  switch (a.type) {
    case 'play': {
      const card = s.hands[a.seat].find(c => c?.id === a.cardId);
      if (!card) throw new Error('That card isn\'t in your hand.');
      if (s.drawn && card.id !== s.drawn) throw new Error('You can play the card you just drew, or keep it.');
      if (!fits(s, card)) {
        throw new Error(s.owed ? `Play a 2, or draw ${s.owed}.` : `Play a ${s.suit.slice(0, -1)}, a ${topCard(s).rank} or an 8.`);
      }
      const power = powerOf(card, s.special);
      if (power === 'wild' && !SUITS.includes(a.suit)) throw new Error('Choose a suit for your 8.');
      const hands = s.hands.map((h, i) => (i === a.seat ? h.filter(c => c.id !== card.id) : h));
      const played = {
        ...s, hands, pile: [...s.pile, card], suit: power === 'wild' ? a.suit : card.suit,
        dir: power === 'reverse' ? -s.dir : s.dir,
        owed: power === 'two' ? s.owed + 2 : 0,
        lastMove: { seat: a.seat, kind: 'play', card, power, suit: power === 'wild' ? a.suit : null },
      };
      if (!hands[a.seat].length) return finish(played, a.seat);
      return moveOn(played, { steps: power === 'skip' || (power === 'reverse' && s.players === 2) ? 2 : 1 });
    }

    case 'draw': {
      if (s.drawn) throw new Error('You\'ve drawn already: play that card or keep it.');
      const { cards, stock, pile } = take(s, s.owed || 1);
      const hands = s.hands.map((h, i) => (i === a.seat ? [...h, ...cards] : h));
      const after = { ...s, hands, stock, pile, owed: 0, lastMove: { seat: a.seat, kind: 'draw', n: cards.length, forced: s.owed > 0 } };
      const lacks = suit => s.lacks.map((x, i) => (i === a.seat ? suit : x));
      if (s.owed) return moveOn({ ...after, lacks: lacks(null) });
      if (!cards.length) return moveOn({ ...after, lacks: lacks(s.suit) }, { stuck: s.stuck + 1 });
      if (fits(after, cards[0])) return { ...after, drawn: cards[0].id };
      return moveOn({ ...after, lacks: lacks(s.suit) });        // (everyone can tell they've none of that suit)
    }

    case 'pass': {
      if (!s.drawn) throw new Error('Draw a card first.');
      return moveOn({ ...s, lacks: s.lacks.map((x, i) => (i === a.seat ? null : x)), lastMove: { seat: a.seat, kind: 'keep' } });
    }

    case 'nextHand':
      if (s.phase !== 'handOver') return s;
      return deal({ ...s, first: (s.first + 1) % s.players, handNo: s.handNo + 1 });

    case 'newGame':
      if (s.phase !== 'gameOver') return s;
      return newGame({ players: s.players, target: s.target, special: s.special, first: (s.first + 1) % s.players });

    default:
      throw new Error(`Unknown action ${a.type}`);
  }
}

// ── Computer players ─────────────────────────────────────────────────────────
const count = (hand, suit) => hand.filter(c => c.suit === suit && c.rank !== '8').length;

/** The suit to name (or steer towards): the one we've most of, or that the next player hasn't got. */
function suitWorth(s, seat, hand, suit, level) {
  let worth = count(hand, suit) * 3;
  const after = next(s, seat);
  if (level === 'hard' && s.lacks[after] === suit) worth += s.hands[after].length <= 3 ? 8 : 3;
  return worth;
}

export function robotAction(s, seat, level = 'medium', style) {
  const hand = s.hands[seat];
  const cards = playable(s, seat);
  if (!cards.length) return { type: s.drawn ? 'pass' : 'draw', seat };
  const bestSuit = rest => SUITS.map(suit => ({ suit, worth: suitWorth(s, seat, rest, suit, level) })).sort((a, b) => b.worth - a.worth)[0].suit;
  const play = card => ({ type: 'play', seat, cardId: card.id, ...(card.rank === '8' ? { suit: bestSuit(hand.filter(c => c !== card)) } : {}) });
  if (level === 'easy') return play(cards[Math.floor(Math.random() * cards.length)]);

  const threat = Math.min(...s.hands.map((h, i) => (i === seat ? Infinity : h.length)));
  const nextUp = s.hands[next(s, seat)].length;
  const judge = card => {
    const rest = hand.filter(c => c !== card);
    if (!rest.length) return 1000;
    const power = powerOf(card, s.special);
    // An 8 is worth keeping for when nothing else fits — unless someone's about to go out (it costs 50)
    if (power === 'wild') return level === 'hard' && threat <= 2 ? 12 : -20;
    let score = suitWorth(s, seat, rest, card.suit, level) + pointsOf(card) * (threat <= 2 ? 0.8 : 0.2);
    if (level !== 'hard') return score;
    // Trouble for the next player is worth most when they're nearly out; daredevils fire it off sooner
    if (power === 'two' || power === 'skip') score += nextUp <= 2 ? 15 : (style?.bold ?? 0) * 3 - 2;
    if (power === 'reverse') score += s.players === 2 || nextUp <= 2 ? 6 : 0;
    return score;
  };
  return play(cards.map(card => ({ card, score: judge(card) })).sort((a, b) => b.score - a.score)[0].card);
}

// ── What each player may see ─────────────────────────────────────────────────
const hide = cards => cards.map(() => null);

/** Your own hand; everyone's once the hand is over. The stock stays face down. */
export function viewFor(s, seat) {
  return {
    ...s,
    hands: s.phase === 'playing' ? s.hands.map((h, i) => (i === seat ? h : hide(h))) : s.hands,
    stock: hide(s.stock),
    pile: [...hide(s.pile.slice(0, -1)), topCard(s)],
    drawn: s.turn === seat ? s.drawn : null,
  };
}

/** Turn a view round so that `seat` becomes seat 0, the others in order after. */
export function rotate(s, seat) {
  if (!seat) return s;
  const n = s.players;
  const r = x => (x == null ? x : (x - seat + n) % n);
  const bySeat = a => a.map((_, i) => a[(i + seat) % n]);
  return {
    ...s, hands: bySeat(s.hands), scores: bySeat(s.scores), lacks: bySeat(s.lacks), turn: r(s.turn), first: r(s.first),
    winner: r(s.winner), handWinner: r(s.handWinner), lastMove: s.lastMove && { ...s.lastMove, seat: r(s.lastMove.seat) },
  };
}
