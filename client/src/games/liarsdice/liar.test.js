import { describe, it, expect } from 'vitest';
import { newGame, act, waitingFor, matching, lowestBids, oddsOf, chanceOf, robotAction, viewFor, rotate, totalDice } from './liarEngine';

const set = (dice, extra = {}) => ({ ...newGame({ players: dice.length }), dice, counts: dice.map(d => d.length), ...extra });
const bid = (s, n, face) => act(s, { type: 'bid', seat: s.turn, n, face });
const call = s => act(s, { type: 'call', seat: s.turn });

describe('Liar\'s Dice', () => {
  it('counts 1s as every number', () => {
    expect(matching([1, 1, 3, 4, 3], 3)).toBe(4);
    expect(matching([2, 2, 5], 6)).toBe(0);
  });

  it('makes each bid higher than the last', () => {
    const s = bid(newGame({ players: 3 }), 3, 4);
    expect(s.turn).toBe(1);
    expect(() => bid(s, 3, 4)).toThrow('Bid more');
    expect(() => bid(s, 3, 2)).toThrow('Bid more');
    expect(() => bid(s, 2, 6)).toThrow('Bid more');
    expect(bid(s, 3, 5).bid).toEqual({ seat: 1, n: 3, face: 5 });
    expect(bid(s, 4, 2).bid.n).toBe(4);
    expect(lowestBids(s)).toEqual([{ face: 2, n: 4 }, { face: 3, n: 4 }, { face: 4, n: 4 }, { face: 5, n: 3 }, { face: 6, n: 3 }]);
    expect(() => bid(s, 5, 1)).toThrow('1s are wild');
    expect(() => bid(s, 16, 3)).toThrow('only 15');
    expect(() => bid(s, 4.5, 3)).toThrow('at least one');
    expect(() => act(s, { type: 'bid', seat: 0, n: 9, face: 3 })).toThrow('not your turn');
    expect(() => call(newGame())).toThrow('no bid');
  });

  it('takes a die from whoever was wrong', () => {
    const s = set([[1, 3, 3], [3, 5, 6], [2, 2, 2]]);
    const honest = call(bid(s, 4, 3));             // two 3s and a 1, and another 3: exactly four
    expect(honest).toMatchObject({ phase: 'handOver', counts: [3, 2, 3], result: { actual: 4, honest: true, loser: 1 } });
    const lie = call(bid(s, 5, 3));
    expect(lie).toMatchObject({ counts: [2, 3, 3], result: { honest: false, loser: 0 } });
    const next = act(honest, { type: 'nextRound' });
    expect(next).toMatchObject({ phase: 'playing', turn: 1, bid: null, bids: [], roundNo: 2 });
    expect(next.dice.map(d => d.length)).toEqual([3, 2, 3]);
  });

  it('passes over players who are out, and ends with the last one left', () => {
    const s = set([[2], [6], [3, 3]]);
    const t = call(bid(s, 3, 5));                   // seat 0 lied, and that was their last die
    expect(t.counts).toEqual([0, 1, 2]);
    const u = act(t, { type: 'nextRound' });
    expect(u.turn).toBe(1);
    expect(bid(bid(u, 1, 2), 1, 3).turn).toBe(1);
    const end = call(bid({ ...u, dice: [[], [6], [3, 3]] }, 3, 6));
    expect(end).toMatchObject({ phase: 'gameOver', winner: 2, wins: [0, 0, 1] });
    expect(act(end, { type: 'newGame' })).toMatchObject({ counts: [5, 5, 5], turn: 1, wins: [0, 0, 1] });
  });

  it('works out the odds', () => {
    expect(oddsOf(0, 5)).toBe(1);
    expect(oddsOf(6, 5)).toBe(0);
    expect(oddsOf(1, 1)).toBeCloseTo(1 / 3);
    expect(oddsOf(1, 2)).toBeCloseTo(5 / 9);
    expect(oddsOf(5, 5)).toBeCloseTo((1 / 3) ** 5);
    expect(chanceOf(set([[1, 4], [2, 2]]), 0, { n: 2, face: 4 })).toBe(1);
  });

  it('hides everyone else\'s dice until someone calls', () => {
    const s = bid(newGame({ players: 3 }), 2, 5);
    const v = rotate(viewFor(s, 1), 1);
    expect(v.dice[0]).toEqual(s.dice[1]);
    expect([...v.dice[1], ...v.dice[2]].every(d => d === null)).toBe(true);
    expect(v).toMatchObject({ turn: 0, bid: { seat: 2 } });
    const c = rotate(viewFor(call(s), 1), 1);
    expect(c.dice[1]).toEqual(s.dice[2]);
    expect(c.result).toMatchObject({ caller: 0, bid: { seat: 2 } });
  });

  const playOut = levels => {
    let s = newGame({ players: levels.length, dice: 5, first: Math.floor(Math.random() * levels.length) });
    for (let n = 0; s.phase !== 'gameOver'; n++) {
      if (n > 5000) throw new Error('never ends');
      if (s.phase === 'handOver') { s = act(s, { type: 'nextRound' }); continue; }
      const seat = waitingFor(s), before = totalDice(s);
      s = act(s, robotAction(viewFor(s, seat), seat, levels[seat], { bold: (n % 3) - 1 }));
      expect(before - totalDice(s)).toBeLessThanOrEqual(1);
    }
    return s.winner;
  };
  it('robots finish games of any size, seeing only their own dice', () => {
    for (let i = 0; i < 10; i++) for (const n of [2, 3, 4, 5, 6]) playOut(Array.from({ length: n }, (_, k) => ['easy', 'medium', 'hard'][(k + i) % 3]));
  });
  it('better robots win more', () => {
    const rate = (a, b, n = 1000) => { let w = 0; for (let i = 0; i < n; i++) if (playOut(i % 2 ? [a, b] : [b, a]) === (i % 2 ? 0 : 1)) w++; return w / n; };
    const me = rate('medium', 'easy'), hm = rate('hard', 'medium'), he = rate('hard', 'easy');
    expect(me).toBeGreaterThan(0.55);
    expect(hm).toBeGreaterThan(0.5);
    expect(he).toBeGreaterThan(0.6);
  }, 30000);
});
