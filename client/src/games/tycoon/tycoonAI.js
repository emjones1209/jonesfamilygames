/**
 * Tycoon Town's computer players. A robot's move is worked out from the game
 * as everyone can see it (only the order of the cards is hidden, and robots
 * don't need it), one step at a time: pay off a mortgage or build a house, then
 * roll; buy or pass; raise money when it owes some; answer a trade.
 *
 *   easy   – buys most things it lands on, builds now and then, sometimes offers trades
 *   medium – keeps some cash back for rent, builds steadily, offers to buy the
 *            last street it needs for a set (or swap streets so you both get one)
 *   hard   – keeps back what the worst rent on the board would cost, buys to
 *            block others' sets, builds hard and stays in Time Out late in the
 *            game (where it can't land on anyone's streets)
 * A daring robot (bold > 0) keeps less cash back; a careful one more.
 */
import { SPACES, BUYABLE, GROUPS, BAIL, groupOf, houseCost, unmortgageCost } from './tycoonBoard.js';
// (The engine imports this file too: these are only used once a game is under way)
import * as E from './tycoonEngine.js';

const SET_BONUS = 1.5;                  // what owning a whole set is worth, on top of its streets (× their prices)
const RIVAL_SET = { easy: 0.25, medium: 0.5, hard: 0.75 };   // how much a robot minds someone else finishing a set

const groups = Object.keys(GROUPS).map(g => SPACES.map((sp, i) => (sp.group === g ? i : -1)).filter(i => i >= 0));
const groupPrice = g => g.reduce((sum, i) => sum + SPACES[i].price, 0);

/** How good things look for `seat` with these owners and this money (higher is better). */
export function standing(s, owner, money, seat, level = 'medium') {
  let score = money[seat];
  for (const i of BUYABLE) if (owner[i] === seat) score += SPACES[i].price;
  for (const g of groups) {
    const who = owner[g[0]];
    if (who == null || !g.every(i => owner[i] === who) || s.out[who]) continue;
    if (who === seat) score += SET_BONUS * groupPrice(g);
    else score -= RIVAL_SET[level] * groupPrice(g);
  }
  const buses = BUYABLE.filter(i => SPACES[i].kind === 'bus' && owner[i] === seat).length;
  return score + 25 * buses * buses;
}

/** How much better (or worse) a trade leaves `seat`. */
export function tradeGain(s, t, seat, level = 'medium') {
  const owner = [...s.owner], money = [...s.money];
  for (const i of t.give.spaces) owner[i] = t.to;
  for (const i of t.get.spaces) owner[i] = t.from;
  money[t.from] += t.get.cash - t.give.cash;
  money[t.to] += t.give.cash - t.get.cash;
  return standing(s, owner, money, seat, level) - standing(s, s.owner, s.money, seat, level);
}

/** Cash a robot keeps back for rent. */
function reserve(s, seat, level, bold) {
  let base = level === 'easy' ? 80 : 150;
  if (level === 'hard') {
    let worst = 0;
    for (const i of BUYABLE) if (s.owner[i] != null && s.owner[i] !== seat) worst = Math.max(worst, E.rentFor(s, i, 7));
    base = Math.min(700, Math.max(120, 100 + worst * 0.6));
  }
  return Math.max(0, Math.round(base * (1 - bold * 0.4)));
}

const unowned = s => BUYABLE.filter(i => s.owner[i] == null).length;
const declinedBefore = (s, t) => {
  const prefix = JSON.stringify([t.from, t.to, [...t.give.spaces].sort(), [...t.get.spaces].sort()]).slice(0, -1);
  return s.declined.some(k => k.startsWith(prefix));
};

function wantToBuy(s, seat, level, keep) {
  const i = s.pos[seat], price = SPACES[i].price, cash = s.money[seat];
  if (cash < price) return false;
  const g = groupOf(i);
  const completes = g.every(k => k === i || s.owner[k] === seat);
  if (completes) return true;
  if (level === 'easy') return cash - price >= 40 && Math.random() < 0.85;
  if (cash - price >= keep) return true;
  // Hard: also buys to stop someone else finishing a set
  const blocks = g.some(k => s.owner[k] != null && s.owner[k] !== seat && g.filter(x => x !== i).every(x => s.owner[x] === s.owner[k]));
  return level === 'hard' && blocks && cash - price >= keep / 2;
}

/** Raise money (or give up) when it owes more than it has. */
function raise(s, seat) {
  if (s.money[seat] >= s.debt.total) return { type: 'pay', seat };
  if (s.money[seat] + E.maxRaise(s, seat) < s.debt.total) return { type: 'bankrupt', seat };
  const mine = E.ownedBy(s, seat);
  const ok = (type, i) => !E.manageProblem(s, seat, type, i);
  // Mortgage streets that aren't in a set first, then sell houses, then mortgage the rest
  const loose = mine.find(i => ok('mortgage', i) && !E.ownsSet(s, seat, i));
  if (loose != null) return { type: 'mortgage', seat, space: loose };
  const house = mine.filter(i => ok('sell', i)).sort((a, b) => houseCost(a) - houseCost(b))[0];
  if (house != null) return { type: 'sell', seat, space: house };
  const any = mine.find(i => ok('mortgage', i));
  return { type: 'mortgage', seat, space: any };
}

/** Pay off a mortgage or build, if it can spare the cash (or null). */
function improve(s, seat, level, keep) {
  const mine = E.ownedBy(s, seat);
  const cash = s.money[seat];
  const spare = level === 'easy' ? keep * 2 : keep;
  const payOff = mine
    .filter(i => s.mortgaged[i] && cash - unmortgageCost(i) >= spare + 50)
    .sort((a, b) => Number(E.ownsSet(s, seat, b)) - Number(E.ownsSet(s, seat, a)))[0];
  if (payOff != null) return { type: 'unmortgage', seat, space: payOff };
  const builds = mine.filter(i => !E.manageProblem(s, seat, 'build', i) && cash - houseCost(i) >= spare);
  if (!builds.length) return null;
  if (level === 'easy' && Math.random() < 0.5) return null;
  // Fewest houses first (building evenly), then the best rise in rent for the money
  const gain = i => (SPACES[i].rent[s.houses[i] + 1] - SPACES[i].rent[s.houses[i]]) / houseCost(i);
  builds.sort((a, b) => s.houses[a] - s.houses[b] || gain(b) - gain(a));
  return { type: 'build', seat, space: builds[0] };
}

/**
 * An offer for the last street it needs for a set (or null): a swap, when it
 * has the street the other player needs for one of theirs, or else cash.
 */
function offer(s, seat, level, keep) {
  if (s.tradesThisTurn > 0 || (level === 'easy' && Math.random() < 0.6)) return null;
  const margin = { easy: -20, medium: 20, hard: 60 }[level];
  const lastOne = (who, g) => {
    const missing = g.filter(i => s.owner[i] !== who);
    return missing.length === 1 && g.length > 1 && !E.setHasHouses(s, missing[0]) ? missing[0] : null;
  };
  // What they'd want on top to say yes (as this robot reckons they see it), rounded up to $10
  const sweetener = t => Math.max(0, Math.ceil((margin + 20 - tradeGain(s, t, t.to, level)) / 10) * 10);
  const spare = s.money[seat] - keep / 2;
  for (const g of groups) {
    const i = lastOne(seat, g);
    if (i == null) continue;
    const them = s.owner[i];
    if (them == null || s.out[them]) continue;
    const options = [];
    // A swap: a street of ours that finishes one of their sets
    for (const h of groups) {
      const j = lastOne(them, h);
      if (j != null && h !== g && s.owner[j] === seat) options.push({ spaces: [j], cash: 0 });
    }
    options.push({ spaces: [], cash: 0 });
    for (const give of options) {
      const t = { from: seat, to: them, give: { ...give }, get: { spaces: [i], cash: 0 } };
      t.give.cash = Math.max(give.spaces.length ? 0 : SPACES[i].price, sweetener(t));
      if (t.give.cash > spare) continue;
      if (tradeGain(s, t, seat, level) <= 0 || declinedBefore(s, t) || E.tradeProblem(s, t)) continue;
      return { type: 'propose', seat, to: them, give: t.give, get: t.get };
    }
  }
  return null;
}

export function robotMove(s, seat, level = 'medium', bold = 0) {
  const keep = reserve(s, seat, level, bold);
  switch (s.phase) {
    case 'trade': {
      const margin = { easy: -20, medium: 20, hard: 60 }[level];
      return { type: 'answer', seat, yes: tradeGain(s, s.trade, seat, level) > margin };
    }
    case 'debt':
      return raise(s, seat);
    case 'buy':
      return { type: wantToBuy(s, seat, level, keep) ? 'buy' : 'decline', seat };
    case 'roll': {
      if (s.jail[seat] != null) {
        // Early on, get out and buy things; late in the game (hard), staying put is safer
        const early = unowned(s) > 8;
        if (early || level !== 'hard') {
          if (s.freeCards[seat].length) return { type: 'useCard', seat };
          if (s.money[seat] - BAIL >= keep) return { type: 'bail', seat };
        }
        return { type: 'roll', seat };
      }
      return improve(s, seat, level, keep) ?? offer(s, seat, level, keep) ?? { type: 'roll', seat };
    }
    case 'done':
      return improve(s, seat, level, keep) ?? { type: 'endTurn', seat };
    default:
      return { type: 'endTurn', seat };
  }
}
