/**
 * Tycoon Town for two to four players, as a pure state machine shared by the
 * single-player game (run in the browser) and play-together tables (run on the
 * server). The board and cards are in tycoonBoard.js; the computer players in
 * tycoonAI.js.
 *
 * Everyone starts with $1500 at Payday. On your turn roll two dice and move.
 * Land on a street, bus station or utility nobody owns and you may buy it;
 * land on someone else's and you pay them rent. Own a whole colour set and
 * the rent doubles, and you can build houses (evenly across the set: four,
 * then a tower) to make it much bigger. Doubles roll again (three in a row
 * sends you to Time Out). Short of cash? Sell houses back for half or mortgage
 * streets to the bank. If you still can't pay, you're out, and whoever you
 * owed takes everything you have. The last player left wins — or, if the game
 * has a length, the richest when the rounds run out (cash, plus streets and
 * houses at what they cost; mortgaged streets count half).
 *
 * `act(state, action)` returns the next state or throws an Error whose message
 * explains why the move isn't allowed:
 *   { type: 'roll', seat }                  roll the dice (and move)
 *   { type: 'bail', seat }                  pay $50 to leave Time Out (before rolling)
 *   { type: 'useCard', seat }               use a "get out of Time Out free" card
 *   { type: 'buy', seat } / { type: 'decline', seat }   the space you landed on
 *   { type: 'build' | 'sell' | 'mortgage' | 'unmortgage', seat, space }
 *   { type: 'pay', seat }                   pay what you owe, once you've raised it
 *   { type: 'bankrupt', seat }              give up: you can't raise enough
 *   { type: 'propose', seat, to, give: { spaces, cash }, get: { spaces, cash } }   offer a trade
 *   { type: 'answer', seat, yes }           accept or turn down a trade offered to you
 *   { type: 'endTurn', seat }
 *   { type: 'newGame' }                     play again
 */
import { shuffle } from '../../utils/cardEngine.js';
import {
  SPACES, CARDS, START_MONEY, PAYDAY, BAIL, TIME_OUT, MAX_HOUSES,
  groupOf, houseCost, mortgageValue, unmortgageCost, isBuyable, DECK_NAME,
} from './tycoonBoard.js';
import { robotMove } from './tycoonAI.js';

/** How long a game lasts: rounds (everyone has a turn), or 0 for until one player is left. */
export const LENGTHS = { short: 20, standard: 40, full: 0 };
export const LENGTH_CHOICES = ['short', 'standard', 'full'];
export const LENGTH_NAMES = { short: 'Short', standard: 'Standard', full: 'No limit' };
export const TRADES_PER_TURN = 3;
const LOG_SIZE = 14;

const range = n => Array.from({ length: n }, (_, i) => i);
const freshDeck = deck => shuffle(range(CARDS[deck].length));

export function newGame({ players = 4, length = 'short', first = 0 } = {}) {
  return {
    players, length, roundLimit: LENGTHS[length] ?? 0, round: 0, first,
    money: Array(players).fill(START_MONEY),
    pos: Array(players).fill(0),
    jail: Array(players).fill(null),            // null, or how many turns rolled for doubles in Time Out
    freeCards: range(players).map(() => []),    // "get out free" cards held: the deck each came from
    out: Array(players).fill(false),            // gone bankrupt
    owner: SPACES.map(() => null),
    houses: SPACES.map(() => 0),                // 1–4 houses, 5 a tower
    mortgaged: SPACES.map(() => false),
    decks: { lucky: freshDeck('lucky'), fund: freshDeck('fund') },
    turn: first,
    phase: 'roll',                              // roll | buy | done | debt | trade | gameOver
    after: 'done',                              // where a turn goes once the space you landed on is dealt with
    dice: null, doubles: 0,
    debt: null,                                 // { seat, total, payees: [{ to (seat or null: the bank), amount }] }
    pendingMove: null,                          // a move still to make once a debt is paid (leaving Time Out)
    trade: null,                                // { from, to, give, get, back (phase to go back to) }
    tradesThisTurn: 0,
    declined: [],                               // trades turned down (the robots don't ask again)
    card: null,                                 // the last card drawn: { deck, index, seat, moveNo }
    log: [],
    winners: null, worth: null,
    moveNo: 0,
  };
}

// ── Queries ──────────────────────────────────────────────────────────────────
export const waitingFor = s => (s.phase === 'gameOver' ? null : s.phase === 'trade' ? s.trade.to : s.turn);
export const active = s => range(s.players).filter(i => !s.out[i]);
export const ownedBy = (s, seat) => SPACES.map((_, i) => i).filter(i => s.owner[i] === seat);
export const ownsSet = (s, seat, i) => groupOf(i).every(k => s.owner[k] === seat);
export const setHasHouses = (s, i) => groupOf(i).some(k => s.houses[k] > 0);

/** The rent for landing on `i` (mult: 2 for a Lucky card's "pay double", 'ten' for its "10× your roll"). */
export function rentFor(s, i, diceTotal = 7, mult = 1) {
  const sp = SPACES[i], who = s.owner[i];
  if (who == null || s.mortgaged[i]) return 0;
  if (sp.kind === 'street') {
    const h = s.houses[i];
    return h ? sp.rent[h] : sp.rent[0] * (ownsSet(s, who, i) ? 2 : 1);
  }
  const owned = groupOf(i).filter(k => s.owner[k] === who).length;
  if (sp.kind === 'bus') return 25 * 2 ** (owned - 1) * (mult === 2 ? 2 : 1);
  return diceTotal * (mult === 'ten' || owned === 2 ? 10 : 4);
}

/** What `seat` could raise by selling every house and mortgaging every street. */
export function maxRaise(s, seat) {
  return ownedBy(s, seat).reduce((sum, i) => sum + (s.houses[i] * houseCost(i)) / 2 + (s.mortgaged[i] ? 0 : mortgageValue(i)), 0);
}

/** Cash plus streets and houses at what they cost (mortgaged streets count half). */
export function netWorth(s, seat) {
  if (s.out[seat]) return 0;
  return s.money[seat] + ownedBy(s, seat).reduce((sum, i) =>
    sum + (s.mortgaged[i] ? mortgageValue(i) : SPACES[i].price) + s.houses[i] * houseCost(i), 0);
}

/** Why `seat` can't do `type` on space `i` right now, or null. */
export function manageProblem(s, seat, type, i) {
  if (s.phase === 'gameOver') return 'The game is over.';
  if (seat !== s.turn) return 'You can do that on your turn.';
  if (s.phase === 'trade') return 'Wait for the answer to your trade.';
  if (s.phase === 'debt' && (type === 'build' || type === 'unmortgage')) return 'Pay what you owe first.';
  if (!isBuyable(i) || s.owner[i] !== seat) return 'That isn\'t yours.';
  const sp = SPACES[i], group = groupOf(i);
  switch (type) {
    case 'build': {
      if (sp.kind !== 'street') return 'You can only build on streets.';
      if (!ownsSet(s, seat, i)) return `You need the whole ${groupName(i)} set to build.`;
      if (group.some(k => s.mortgaged[k])) return 'Pay off the mortgages in this set first.';
      if (s.houses[i] >= MAX_HOUSES) return 'It already has a tower.';
      if (s.houses[i] > Math.min(...group.map(k => s.houses[k]))) return 'Build evenly: the other streets in the set need a house first.';
      if (s.money[seat] < houseCost(i)) return `A house here costs $${houseCost(i)}.`;
      return null;
    }
    case 'sell':
      if (!s.houses[i]) return 'There\'s nothing built there.';
      if (s.houses[i] < Math.max(...group.map(k => s.houses[k]))) return 'Sell evenly: sell from the streets with the most first.';
      return null;
    case 'mortgage':
      if (s.mortgaged[i]) return 'It\'s already mortgaged.';
      if (setHasHouses(s, i)) return 'Sell the houses in this set first.';
      return null;
    case 'unmortgage':
      if (!s.mortgaged[i]) return 'It isn\'t mortgaged.';
      if (s.money[seat] < unmortgageCost(i)) return `Paying it off costs $${unmortgageCost(i)}.`;
      return null;
    default:
      return 'Unknown move.';
  }
}
const groupName = i => (SPACES[i].kind === 'street' ? SPACES[i].group : SPACES[i].kind);

/** Why a trade offer can't be made (or accepted), or null. */
export function tradeProblem(s, t) {
  const { from, to } = t;
  const give = t.give ?? {}, get = t.get ?? {};
  const gs = give.spaces ?? [], ts = get.spaces ?? [];
  if (to === from || to == null || to < 0 || to >= s.players || s.out[to]) return 'Choose someone to trade with.';
  if (!gs.length && !ts.length) return 'A trade needs at least one property in it.';
  if (gs.some(i => s.owner[i] !== from)) return 'You can only offer what you own.';
  if (ts.some(i => s.owner[i] !== to)) return 'They don\'t own that.';
  if (new Set([...gs, ...ts]).size !== gs.length + ts.length) return 'A property is in the trade twice.';
  if ([...gs, ...ts].some(i => setHasHouses(s, i))) return 'Sell the houses in a set before trading any of it.';
  const gc = give.cash ?? 0, tc = get.cash ?? 0;
  if (![gc, tc].every(c => Number.isInteger(c) && c >= 0)) return 'Cash must be whole dollars.';
  if (gc > s.money[from]) return 'You don\'t have that much cash.';
  if (tc > s.money[to]) return 'They don\'t have that much cash.';
  return null;
}
export const tradeKey = t => JSON.stringify([t.from, t.to, [...(t.give.spaces ?? [])].sort(), [...(t.get.spaces ?? [])].sort(), t.give.cash ?? 0, t.get.cash ?? 0]);

// ── Moving round the board ───────────────────────────────────────────────────
const log = (d, e) => { d.log = [...d.log, { ...e, n: d.moveNo }].slice(-LOG_SIZE); };
const die = d => (d.nextDice?.length ? d.nextDice.shift() : 1 + Math.floor(Math.random() * 6));

/** Pay these people (or the bank); if `seat` hasn't the cash, they owe it (phase 'debt'). */
function pay(d, seat, payees) {
  payees = payees.filter(p => p.amount > 0);
  const total = payees.reduce((sum, p) => sum + p.amount, 0);
  if (d.money[seat] >= total) {
    d.money[seat] -= total;
    for (const p of payees) if (p.to != null) d.money[p.to] += p.amount;
    return true;
  }
  d.debt = { seat, total, payees };
  d.phase = 'debt';
  return false;
}

function sendToTimeOut(d, seat) {
  d.pos[seat] = TIME_OUT;
  d.jail[seat] = 0;
  d.doubles = 0;
  d.after = 'done';
  log(d, { kind: 'timeout', seat });
}

function passPayday(d, seat) {
  d.money[seat] += PAYDAY;
  log(d, { kind: 'payday', seat });
}

function moveTo(d, seat, target) {
  if (target < d.pos[seat]) passPayday(d, seat);
  d.pos[seat] = target;
}

/** Deal with the space `seat` is on. Leaves phase 'moving' when there's nothing more to do. */
function land(d, seat, mult = 1) {
  const i = d.pos[seat], sp = SPACES[i];
  if (isBuyable(i)) {
    const who = d.owner[i];
    if (who == null) { d.phase = 'buy'; return; }
    if (who === seat) return;
    if (d.mortgaged[i]) { log(d, { kind: 'mortgagedRent', seat, to: who, space: i }); return; }
    const amount = rentFor(d, i, d.dice[0] + d.dice[1], mult);
    log(d, { kind: 'rent', seat, to: who, space: i, amount });
    pay(d, seat, [{ to: who, amount }]);
    return;
  }
  if (sp.kind === 'tax') {
    log(d, { kind: 'tax', seat, space: i, amount: sp.amount });
    pay(d, seat, [{ to: null, amount: sp.amount }]);
  } else if (sp.kind === 'card') {
    drawCard(d, seat, sp.deck);
  } else if (sp.kind === 'gotimeout') {
    sendToTimeOut(d, seat);
  }
}

function drawCard(d, seat, deck) {
  const index = d.decks[deck].shift();
  const card = CARDS[deck][index];
  d.card = { deck, index, seat, moveNo: d.moveNo };
  log(d, { kind: 'card', seat, deck, index });
  if (card.do.free) d.freeCards[seat] = [...d.freeCards[seat], deck];
  else d.decks[deck].push(index);
  const e = card.do;
  if (e.money > 0) d.money[seat] += e.money;
  else if (e.money < 0) pay(d, seat, [{ to: null, amount: -e.money }]);
  else if (e.goto != null) { moveTo(d, seat, e.goto); land(d, seat); }
  else if (e.back) { d.pos[seat] = (d.pos[seat] - e.back + 40) % 40; land(d, seat); }
  else if (e.timeout) sendToTimeOut(d, seat);
  else if (e.nearest) {
    let k = d.pos[seat];
    do k = (k + 1) % 40; while (SPACES[k].kind !== e.nearest);
    moveTo(d, seat, k);
    land(d, seat, e.nearest === 'bus' ? 2 : 'ten');
  } else if (e.repairs) {
    const [perHouse, perTower] = e.repairs;
    const amount = ownedBy(d, seat).reduce((sum, i) => sum + (d.houses[i] === MAX_HOUSES ? perTower : d.houses[i] * perHouse), 0);
    pay(d, seat, [{ to: null, amount }]);
  } else if (e.each < 0) {
    pay(d, seat, active(d).filter(i => i !== seat).map(to => ({ to, amount: -e.each })));
  } else if (e.each > 0) {
    // (A birthday present comes out of whatever cash they have: nobody goes broke over $10)
    for (const i of active(d)) {
      if (i === seat) continue;
      const amount = Math.min(e.each, d.money[i]);
      d.money[i] -= amount;
      d.money[seat] += amount;
    }
  }
}

/** Move `n` spaces forward and deal with where you land. */
function advance(d, seat, n) {
  const to = (d.pos[seat] + n) % 40;
  if (d.pos[seat] + n >= 40) passPayday(d, seat);
  d.pos[seat] = to;
  d.phase = 'moving';
  land(d, seat);
  if (d.phase === 'moving') d.phase = d.after;
}

function nextTurn(d) {
  let k = d.turn, wrapped = false;
  do {
    k = (k + 1) % d.players;
    if (k === d.first) wrapped = true;
  } while (d.out[k]);
  if (wrapped) d.round += 1;
  d.turn = k;
  d.phase = 'roll';
  d.doubles = 0;
  d.tradesThisTurn = 0;
  d.after = 'done';
  if (d.roundLimit && d.round >= d.roundLimit) endGame(d);
}

function endGame(d) {
  d.phase = 'gameOver';
  d.worth = range(d.players).map(i => netWorth(d, i));
  const left = active(d);
  const top = Math.max(...left.map(i => d.worth[i]));
  d.winners = left.filter(i => d.worth[i] === top);
}

function goBankrupt(d, seat, to) {
  let cash = d.money[seat];
  for (const i of ownedBy(d, seat)) {
    cash += (d.houses[i] * houseCost(i)) / 2;
    d.houses[i] = 0;
    if (to != null) d.owner[i] = to;
    else { d.owner[i] = null; d.mortgaged[i] = false; }
  }
  if (to != null) {
    d.money[to] += cash;
    d.freeCards[to] = [...d.freeCards[to], ...d.freeCards[seat]];
  } else {
    for (const deck of d.freeCards[seat]) d.decks[deck].push(CARDS[deck].findIndex(c => c.do.free));
  }
  d.freeCards[seat] = [];
  d.money[seat] = 0;
  d.out[seat] = true;
  d.jail[seat] = null;
  d.debt = null;
  d.pendingMove = null;
  log(d, { kind: 'bankrupt', seat, to });
  if (active(d).length <= 1) endGame(d);
  else nextTurn(d);
}

// ── Actions ──────────────────────────────────────────────────────────────────
const MANAGE = ['build', 'sell', 'mortgage', 'unmortgage'];

export function act(s, a) {
  if (a.type === 'newGame') {
    if (s.phase !== 'gameOver') return s;
    return newGame({ players: s.players, length: s.length, first: (s.first + 1) % s.players });
  }
  if (s.phase === 'gameOver') throw new Error('The game is over.');
  if (a.type === 'answer') {
    if (s.phase !== 'trade' || a.seat !== s.trade.to) throw new Error('There\'s no trade waiting for you.');
  } else if (a.seat !== s.turn) throw new Error('It\'s not your turn.');

  const d = structuredClone(s);
  d.moveNo += 1;
  const seat = a.seat;

  if (MANAGE.includes(a.type)) {
    const why = manageProblem(s, seat, a.type, a.space);
    if (why) throw new Error(why);
    const i = a.space;
    if (a.type === 'build') { d.houses[i] += 1; d.money[seat] -= houseCost(i); }
    if (a.type === 'sell') { d.houses[i] -= 1; d.money[seat] += houseCost(i) / 2; }
    if (a.type === 'mortgage') { d.mortgaged[i] = true; d.money[seat] += mortgageValue(i); }
    if (a.type === 'unmortgage') { d.mortgaged[i] = false; d.money[seat] -= unmortgageCost(i); }
    log(d, { kind: a.type, seat, space: i, tower: a.type === 'build' && d.houses[i] === MAX_HOUSES });
    return d;
  }

  switch (a.type) {
    case 'roll': {
      if (s.phase !== 'roll') throw new Error('You\'ve already rolled.');
      const dice = [die(d), die(d)];
      const doubles = dice[0] === dice[1];
      const total = dice[0] + dice[1];
      d.dice = dice;
      log(d, { kind: 'roll', seat, dice });
      if (d.jail[seat] != null) {
        if (doubles) {
          d.jail[seat] = null;
          d.after = 'done';
          log(d, { kind: 'free', seat });
          advance(d, seat, total);
        } else if (d.jail[seat] + 1 >= 3) {
          // Third try: pay the $50 and go
          d.jail[seat] = null;
          d.after = 'done';
          log(d, { kind: 'bail', seat, forced: true });
          d.phase = 'moving';
          if (pay(d, seat, [{ to: null, amount: BAIL }])) advance(d, seat, total);
          else d.pendingMove = total;
        } else {
          d.jail[seat] += 1;
          d.phase = 'done';
        }
        return d;
      }
      if (doubles && d.doubles === 2) {
        sendToTimeOut(d, seat);
        d.phase = 'done';
        return d;
      }
      d.doubles = doubles ? d.doubles + 1 : 0;
      d.after = doubles ? 'roll' : 'done';
      advance(d, seat, total);
      return d;
    }

    case 'bail':
    case 'useCard': {
      if (s.phase !== 'roll' || s.jail[seat] == null) throw new Error('You\'re not in Time Out.');
      if (a.type === 'bail') {
        if (s.money[seat] < BAIL) throw new Error(`You need $${BAIL} (sell or mortgage something first).`);
        d.money[seat] -= BAIL;
      } else {
        if (!s.freeCards[seat].length) throw new Error('You don\'t have a "get out free" card.');
        const [deck, ...rest] = d.freeCards[seat];
        d.freeCards[seat] = rest;
        d.decks[deck].push(CARDS[deck].findIndex(c => c.do.free));
      }
      d.jail[seat] = null;
      log(d, { kind: 'bail', seat, card: a.type === 'useCard' });
      return d;
    }

    case 'buy': {
      if (s.phase !== 'buy') throw new Error('There\'s nothing to buy.');
      const i = d.pos[seat];
      if (d.money[seat] < SPACES[i].price) throw new Error(`It costs $${SPACES[i].price} — sell or mortgage something first, or don't buy it.`);
      d.money[seat] -= SPACES[i].price;
      d.owner[i] = seat;
      d.phase = d.after;
      log(d, { kind: 'buy', seat, space: i });
      return d;
    }

    case 'decline':
      if (s.phase !== 'buy') throw new Error('There\'s nothing to buy.');
      d.phase = d.after;
      log(d, { kind: 'decline', seat, space: d.pos[seat] });
      return d;

    case 'pay': {
      if (s.phase !== 'debt') throw new Error('You don\'t owe anything.');
      if (d.money[seat] < d.debt.total) throw new Error(`You need $${d.debt.total - d.money[seat]} more: sell houses or mortgage something.`);
      d.money[seat] -= d.debt.total;
      for (const p of d.debt.payees) if (p.to != null) d.money[p.to] += p.amount;
      d.debt = null;
      d.phase = d.after;
      if (d.pendingMove != null) {
        const n = d.pendingMove;
        d.pendingMove = null;
        advance(d, seat, n);
      }
      return d;
    }

    case 'bankrupt': {
      if (s.phase !== 'debt') throw new Error('You don\'t owe anything.');
      if (s.money[seat] + maxRaise(s, seat) >= s.debt.total) throw new Error('You can still raise enough: sell houses or mortgage streets.');
      const payees = s.debt.payees;
      goBankrupt(d, seat, payees.length === 1 ? payees[0].to : null);
      return d;
    }

    case 'propose': {
      if (s.phase !== 'roll' && s.phase !== 'done') throw new Error('You can trade before you roll or at the end of your turn.');
      if (s.tradesThisTurn >= TRADES_PER_TURN) throw new Error(`That's ${TRADES_PER_TURN} trade offers this turn — try again next turn.`);
      const t = { from: seat, to: a.to, give: { spaces: a.give?.spaces ?? [], cash: a.give?.cash ?? 0 }, get: { spaces: a.get?.spaces ?? [], cash: a.get?.cash ?? 0 } };
      const why = tradeProblem(s, t);
      if (why) throw new Error(why);
      d.trade = { ...t, back: s.phase };
      d.phase = 'trade';
      d.tradesThisTurn += 1;
      log(d, { kind: 'offer', seat, to: a.to });
      return d;
    }

    case 'answer': {
      const t = d.trade;
      d.trade = null;
      d.phase = t.back;
      if (a.yes) {
        const why = tradeProblem(s, t);
        if (why) throw new Error(why);
        for (const i of t.give.spaces) d.owner[i] = t.to;
        for (const i of t.get.spaces) d.owner[i] = t.from;
        d.money[t.from] += t.get.cash - t.give.cash;
        d.money[t.to] += t.give.cash - t.get.cash;
      } else {
        d.declined = [...d.declined, tradeKey(t)];
      }
      log(d, { kind: 'trade', seat: t.to, to: t.from, yes: !!a.yes });
      return d;
    }

    case 'endTurn':
      if (s.phase !== 'done') throw new Error(s.phase === 'roll' ? 'Roll first.' : 'Finish your turn first.');
      nextTurn(d);
      return d;

    default:
      throw new Error(`Unknown action ${a.type}`);
  }
}

// ── Computer players ─────────────────────────────────────────────────────────
export function robotAction(s, seat, level = 'medium', personality) {
  return robotMove(s, seat, level, personality?.bold ?? 0);
}

// ── Saying what happened ─────────────────────────────────────────────────────
const money = n => `$${n}`;
export function describeEvent(e, names) {
  const you = e.seat === 0;
  const who = names[e.seat];
  const s = (yours, theirs) => (you ? yours : theirs);
  const place = e.space != null ? SPACES[e.space].name : '';
  switch (e.kind) {
    case 'roll': return `${who} rolled ${e.dice[0]} + ${e.dice[1]}${e.dice[0] === e.dice[1] ? ' — doubles!' : ''}`;
    case 'payday': return `${who} ${s('collect', 'collects')} ${money(PAYDAY)} on Payday 💰`;
    case 'buy': return `${who} ${s('buy', 'buys')} ${place} for ${money(SPACES[e.space].price)}`;
    case 'decline': return `${who} ${s('pass', 'passes')} on ${place}`;
    case 'rent': return `${who} ${s('pay', 'pays')} ${names[e.to]} ${money(e.amount)} rent for ${place}`;
    case 'mortgagedRent': return `${place} is mortgaged — no rent`;
    case 'tax': return `${who} ${s('pay', 'pays')} ${money(e.amount)} ${place}`;
    case 'card': return `${who} ${s('draw', 'draws')} ${DECK_NAME[e.deck]}: ${CARDS[e.deck][e.index].text}`;
    case 'timeout': return `${who} ${s('go', 'goes')} to Time Out ⏰`;
    case 'free': return `${who} rolled doubles and ${s('are', 'is')} out of Time Out!`;
    case 'bail': return e.card ? `${who} ${s('use', 'uses')} a card to leave Time Out` : `${who} ${s('pay', 'pays')} ${money(BAIL)} to leave Time Out`;
    case 'build': return `${who} ${s('build', 'builds')} ${e.tower ? 'a tower 🏢' : 'a house 🏠'} on ${place}`;
    case 'sell': return `${who} ${s('sell', 'sells')} a house on ${place}`;
    case 'mortgage': return `${who} ${s('mortgage', 'mortgages')} ${place}`;
    case 'unmortgage': return `${who} ${s('pay', 'pays')} off the mortgage on ${place}`;
    case 'offer': return `${who} ${s('offer', 'offers')} ${names[e.to]} a trade`;
    case 'trade': return `${who} ${e.yes ? s('accept', 'accepts') : s('turn down', 'turns down')} ${e.to === 0 ? 'your' : `${names[e.to]}'s`} trade${e.yes ? ' 🤝' : ''}`;
    case 'bankrupt': return `${who} ${s('are', 'is')} out of money${e.to != null ? ` — ${names[e.to]} ${e.to === 0 ? 'take' : 'takes'} everything` : ''} 💸`;
    default: return '';
  }
}

// ── What each player may see ─────────────────────────────────────────────────
/** Everything is out in the open except the order of the cards. */
export function viewFor(s) {
  const { nextDice, ...rest } = s;            // (tests only)
  void nextDice;
  return { ...rest, decks: { lucky: s.decks.lucky.map(() => null), fund: s.decks.fund.map(() => null) } };
}

/** Turn a state (or view) round so that `seat` becomes seat 0 (the others in order after). */
export function rotate(s, seat) {
  if (!seat) return s;
  const n = s.players;
  const r = x => (x == null ? x : (x - seat + n) % n);
  const bySeat = a => a && a.map((_, i) => a[(i + seat) % n]);
  return {
    ...s,
    money: bySeat(s.money), pos: bySeat(s.pos), jail: bySeat(s.jail), freeCards: bySeat(s.freeCards),
    out: bySeat(s.out), worth: bySeat(s.worth),
    owner: s.owner.map(r),
    first: r(s.first), turn: r(s.turn),
    winners: s.winners && s.winners.map(r),
    debt: s.debt && { ...s.debt, seat: r(s.debt.seat), payees: s.debt.payees.map(p => ({ ...p, to: r(p.to) })) },
    trade: s.trade && { ...s.trade, from: r(s.trade.from), to: r(s.trade.to) },
    card: s.card && { ...s.card, seat: r(s.card.seat) },
    log: s.log.map(e => ({ ...e, seat: r(e.seat), to: r(e.to) })),
  };
}

/** A move made from a rotated view, turned back to real seats (only a trade names another seat). */
export function unrotateAction(a, you, n) {
  return a.type === 'propose' ? { ...a, to: (a.to + you) % n } : a;
}
