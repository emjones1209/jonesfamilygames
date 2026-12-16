import { describe, it, expect } from 'vitest';
import { SPACES, CARDS, BUYABLE, START_MONEY } from './tycoonBoard';
import {
  newGame, act, waitingFor, robotAction, rentFor, netWorth, viewFor, rotate, unrotateAction,
  manageProblem, describeEvent, maxRaise,
} from './tycoonEngine';
import { tradeGain } from './tycoonAI';

const NAMES = ['You', 'Phoebe', 'Xavier', 'Ajax'];
/** A game where the dice come out as given. */
const rigged = (dice, opts = {}) => ({ ...newGame({ players: 2, ...opts }), nextDice: dice });
const give = (s, seat, spaces) => {
  const owner = [...s.owner];
  for (const i of spaces) owner[i] = seat;
  return { ...s, owner };
};

describe('the board', () => {
  it('has forty spaces, 28 to buy, and 16 cards in each pile', () => {
    expect(SPACES).toHaveLength(40);
    expect(BUYABLE).toHaveLength(28);
    expect(CARDS.lucky).toHaveLength(16);
    expect(CARDS.fund).toHaveLength(16);
  });
});

describe('moving and buying', () => {
  it('rolls, moves and offers the street', () => {
    let s = rigged([1, 2]);
    s = act(s, { type: 'roll', seat: 0 });
    expect(s.pos[0]).toBe(3);
    expect(s.phase).toBe('buy');
    s = act(s, { type: 'buy', seat: 0 });
    expect(s.owner[3]).toBe(0);
    expect(s.money[0]).toBe(START_MONEY - 60);
    expect(s.phase).toBe('done');
    s = act(s, { type: 'endTurn', seat: 0 });
    expect(waitingFor(s)).toBe(1);
  });

  it('doubles roll again, and three doubles go to Time Out', () => {
    let s = rigged([3, 3, 2, 2, 1, 1]);
    s = act(s, { type: 'roll', seat: 0 });          // to 6 (Kite Hill)
    s = act(s, { type: 'decline', seat: 0 });
    expect(s.phase).toBe('roll');
    s = act(s, { type: 'roll', seat: 0 });          // to 10 (just visiting)
    expect(s.phase).toBe('roll');
    s = act(s, { type: 'roll', seat: 0 });
    expect(s.pos[0]).toBe(10);
    expect(s.jail[0]).toBe(0);
    expect(s.phase).toBe('done');
  });

  it('collects $200 passing Payday', () => {
    let s = { ...rigged([4, 5]), pos: [35, 0] };
    s = act(s, { type: 'roll', seat: 0 });
    expect(s.pos[0]).toBe(4);                        // Property Tax: -200
    expect(s.money[0]).toBe(START_MONEY + 200 - 200);
  });
});

describe('rent', () => {
  it('doubles on a whole set, and goes up with houses', () => {
    let s = give(newGame({ players: 2 }), 1, [1, 3]);
    expect(rentFor(s, 1)).toBe(4);
    s = { ...s, houses: s.houses.map((h, i) => (i === 1 ? 2 : h)) };
    expect(rentFor(s, 1)).toBe(30);
    s = give(newGame({ players: 2 }), 1, [5, 15, 25]);
    expect(rentFor(s, 5)).toBe(100);
    expect(rentFor(s, 5, 7, 2)).toBe(200);
    s = give(newGame({ players: 2 }), 1, [12]);
    expect(rentFor(s, 12, 8)).toBe(32);
  });

  it('is paid to the owner, and a debt can be raised by mortgaging', () => {
    let s = give(rigged([1, 2]), 1, [3]);
    s = give(s, 0, [39]);
    s = { ...s, money: [4, START_MONEY] };
    s = act(s, { type: 'roll', seat: 0 });
    expect(s.money[0]).toBe(0);
    expect(s.money[1]).toBe(START_MONEY + 4);
    // Now land on rent we can't pay
    s = { ...s, phase: 'roll', pos: [0, 0], nextDice: [1, 2], owner: s.owner.map((o, i) => (i === 1 ? 1 : o)) };
    s = act(s, { type: 'roll', seat: 0 });
    expect(s.phase).toBe('debt');
    expect(() => act(s, { type: 'bankrupt', seat: 0 })).toThrow(/raise/);
    s = act(s, { type: 'mortgage', seat: 0, space: 39 });
    s = act(s, { type: 'pay', seat: 0 });
    expect(s.phase).toBe('done');
    expect(s.money[0]).toBe(200 - 8);          // (Mudpie Lane too now: a whole set, double rent)
  });

  it('a player who can\'t pay hands everything to whoever they owe', () => {
    let s = give(rigged([1, 2], { players: 3 }), 1, [1, 3]);
    s = give(s, 0, [6]);
    s = { ...s, money: [1, 100, 100], houses: s.houses.map((h, i) => (i === 1 || i === 3 ? 4 : h)) };
    s = act(s, { type: 'roll', seat: 0 });
    expect(s.phase).toBe('debt');
    expect(maxRaise(s, 0)).toBe(50);
    s = act(s, { type: 'bankrupt', seat: 0 });
    expect(s.out[0]).toBe(true);
    expect(s.owner[6]).toBe(1);
    expect(s.money[1]).toBe(101);
    expect(waitingFor(s)).toBe(1);
  });
});

describe('building', () => {
  it('needs the whole set and goes evenly', () => {
    let s = give(newGame({ players: 2 }), 0, [6, 8]);
    expect(manageProblem(s, 0, 'build', 6)).toMatch(/whole/);
    s = give(s, 0, [9]);
    s = act(s, { type: 'build', seat: 0, space: 6 });
    expect(manageProblem(s, 0, 'build', 6)).toMatch(/evenly/);
    expect(manageProblem(s, 0, 'mortgage', 8)).toMatch(/houses/);
    s = act(s, { type: 'build', seat: 0, space: 8 });
    expect(s.money[0]).toBe(START_MONEY - 100);
    s = act(s, { type: 'sell', seat: 0, space: 8 });
    expect(s.money[0]).toBe(START_MONEY - 75);
  });
});

describe('Time Out', () => {
  it('pay to leave, or roll doubles, or pay on the third try', () => {
    let s = { ...rigged([1, 2, 1, 2, 1, 2]), pos: [10, 0], jail: [0, null] };
    s = act(s, { type: 'roll', seat: 0 });
    expect(s.jail[0]).toBe(1);
    s = { ...s, phase: 'roll' };
    s = act(s, { type: 'roll', seat: 0 });
    s = { ...s, phase: 'roll' };
    s = act(s, { type: 'roll', seat: 0 });
    expect(s.jail[0]).toBe(null);
    expect(s.pos[0]).toBe(13);
    expect(s.money[0]).toBe(START_MONEY - 50);
    s = { ...rigged([4, 4]), pos: [10, 0], jail: [1, null] };
    s = act(s, { type: 'roll', seat: 0 });
    expect(s.pos[0]).toBe(18);
    expect(s.phase).toBe('buy');
    s = act(s, { type: 'decline', seat: 0 });
    expect(s.phase).toBe('done');                       // (no extra roll for leaving on doubles)
  });
});

describe('trading', () => {
  it('swaps streets and cash when accepted', () => {
    let s = give(give(newGame({ players: 2 }), 0, [1]), 1, [3]);
    s = act(s, { type: 'propose', seat: 0, to: 1, give: { spaces: [1], cash: 50 }, get: { spaces: [3], cash: 0 } });
    expect(waitingFor(s)).toBe(1);
    s = act(s, { type: 'answer', seat: 1, yes: true });
    expect(s.owner[1]).toBe(1);
    expect(s.owner[3]).toBe(0);
    expect(s.money).toEqual([START_MONEY - 50, START_MONEY + 50]);
    expect(waitingFor(s)).toBe(0);
  });

  it('robots don\'t hand over the last street of a set cheaply', () => {
    const s = give(give(newGame({ players: 2 }), 0, [6, 8]), 1, [9]);
    const t = { from: 0, to: 1, give: { spaces: [], cash: 130 }, get: { spaces: [9], cash: 0 } };
    expect(tradeGain(s, t, 1, 'hard')).toBeLessThan(0);
    const rich = { ...t, give: { spaces: [], cash: 600 } };
    expect(tradeGain(s, rich, 1, 'hard')).toBeGreaterThan(0);
  });
});

describe('views', () => {
  it('hide the card order and turn round to the viewer', () => {
    const s = give(newGame({ players: 3 }), 2, [1]);
    const v = viewFor(s, 1);
    expect(v.decks.lucky.every(x => x === null)).toBe(true);
    const r = rotate(v, 2);
    expect(r.owner[1]).toBe(0);
    expect(r.turn).toBe(1);
    expect(unrotateAction({ type: 'propose', to: 1 }, 2, 3).to).toBe(0);
  });
});

describe('robots play whole games', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    for (const players of [2, 4]) {
      it(`${players} ${level} robots finish a game, and the money adds up`, () => {
        let s = newGame({ players, length: 'standard' });
        let steps = 0;
        const said = [];
        while (s.phase !== 'gameOver') {
          const seat = waitingFor(s);
          const a = robotAction(viewFor(s, seat), seat, level);
          s = act(s, a);
          for (const e of s.log) if (e.n === s.moveNo) said.push(describeEvent(e, NAMES));
          expect(s.money.every(m => m >= 0)).toBe(true);
          expect(++steps).toBeLessThan(20000);
        }
        expect(s.winners.length).toBeGreaterThan(0);
        expect(said.every(t => t && !t.includes('undefined'))).toBe(true);
        expect(netWorth(s, s.winners[0])).toBe(s.worth[s.winners[0]]);
      });
    }
  }

  it('with no round limit, play goes on until one player is left', () => {
    let wins = 0;
    for (let g = 0; g < 5; g++) {
      let s = newGame({ players: 3, length: 'full' });
      for (let steps = 0; s.phase !== 'gameOver' && steps < 40000; steps++) {
        const seat = waitingFor(s);
        s = act(s, robotAction(s, seat, 'hard'));
      }
      if (s.phase === 'gameOver') {
        wins++;
        expect(s.out.filter(x => !x)).toHaveLength(1);
      }
    }
    expect(wins).toBeGreaterThan(2);
  });
});
