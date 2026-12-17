import { describe, it, expect } from 'vitest';
import { startSide, steps, checkTurn, allTurns, nextSteps, maxDice, pips, contact, BAR, OFF } from './backgammonRules';
import { newGame, act, waitingFor, robotAction, sideOf, rotate, viewFor, canDouble, pipCounts } from './backgammonEngine';

/** A side with your checkers and theirs where given ({ point: count }). */
function side(own, opp = {}, extra = {}) {
  const s = { own: Array(26).fill(0), opp: Array(26).fill(0), off: 0, oppBar: 0, ...extra };
  for (const [p, n] of Object.entries(own)) s.own[p] = n;
  for (const [p, n] of Object.entries(opp)) s.opp[p] = n;
  return s;
}
/** A game where seat 0 opens with these two dice and later rolls come out as given. */
const rigged = (dice, opts) => newGame({ nextDice: dice, ...opts });

describe('the rules', () => {
  it('start with 15 each and 167 pips', () => {
    const s = startSide();
    expect(s.own.reduce((a, b) => a + b)).toBe(15);
    expect(pips(s)).toEqual([167, 167]);
  });

  it('can\'t land on two or more of theirs, but can hit one', () => {
    const s = side({ 13: 1 }, { 10: 2, 8: 1 });
    const to = steps(s, [3, 5]).map(st => [st.to, st.hit]);
    expect(to).toEqual([[8, true]]);
  });

  it('come in from the bar before anything else', () => {
    const s = side({ [BAR]: 1, 13: 5 }, { 22: 2 });
    expect(steps(s, [3, 4]).every(st => st.from === BAR)).toBe(true);
    expect(nextSteps(side({ [BAR]: 1 }, { 22: 2, 21: 2 }), [3, 4], true)).toEqual([]);
  });

  it('bear off only with everyone home, higher dice from the highest point', () => {
    expect(steps(side({ 6: 1, 7: 1 }), [6]).some(st => st.to === OFF)).toBe(false);
    const s = side({ 4: 2, 2: 1 });
    const offs = steps(s, [6]).filter(st => st.to === OFF).map(st => st.from);
    expect(offs).toEqual([4]);
  });

  it('must use both dice if possible, else the larger', () => {
    // 6-1: playing the 6 from 13 to 7 then 1… both can be used
    const a = side({ 13: 1 }, {});
    expect(maxDice(a, [6, 1])).toBe(2);
    // Only one die can be played, and both could be alone: play the 6
    const b = side({ 8: 1 }, { 1: 2, 7: 2, 3: 2 });
    expect(nextSteps(b, [6, 1], true).map(st => st.die)).toEqual([6]);
    expect(checkTurn(b, [6, 1], [[8, 7]])).toBe(null);
  });

  it('doubles play four times', () => {
    const turns = allTurns(side({ 24: 2 }), [1, 1]);
    expect(turns.every(t => t.steps.length === 4)).toBe(true);
  });

  it('know when the race is on', () => {
    expect(contact(side({ 6: 2 }, { 20: 2 }))).toBe(false);
    expect(contact(startSide())).toBe(true);
  });
});

describe('a game', () => {
  it('opens with the higher die playing both', () => {
    const s = rigged([3, 1]);
    expect(s.turn).toBe(0);
    expect(s.dice).toEqual([3, 1]);
    expect(waitingFor(s)).toBe(0);
    const t = rigged([2, 5]);
    expect(t.turn).toBe(1);
    expect(t.dice).toEqual([5, 2]);
  });

  it('plays a turn from your own side, and hands over', () => {
    let s = rigged([3, 1, 6, 6]);
    s = act(s, { type: 'move', seat: 0, moves: [[8, 5], [6, 5]] });
    expect(s.points[4]).toBe(2);
    expect(waitingFor(s)).toBe(1);
    expect(() => act(s, { type: 'move', seat: 1, moves: [] })).toThrow(/Roll/);
    s = act(s, { type: 'roll', seat: 1 });
    expect(s.dice).toEqual([6, 6]);
    s = act(s, { type: 'move', seat: 1, moves: [[24, 18], [24, 18], [13, 7], [13, 7]] });
    // Seat 1's 18 point is seat 0's 7 point
    expect(sideOf(s, 0).opp[7]).toBe(2);
    expect(() => act(s, { type: 'move', seat: 0, moves: [[8, 1]] })).toThrow();
  });

  it('turns down a move that doesn\'t use the dice', () => {
    const s = rigged([3, 1]);
    expect(() => act(s, { type: 'move', seat: 0, moves: [[8, 5]] })).toThrow(/legal/);
    expect(() => act(s, { type: 'move', seat: 0, moves: [[24, 20]] })).toThrow(/legal/);
  });

  it('a double can be taken (and the cube changes hands) or dropped', () => {
    let s = rigged([3, 1], { matchTo: 3 });
    expect(canDouble(s, 0)).toBe(false);                   // (after the opening move, before a roll)
    s = act(s, { type: 'move', seat: 0, moves: [[8, 5], [6, 5]] });
    expect(canDouble(s, 1)).toBe(true);
    s = act(s, { type: 'double', seat: 1 });
    expect(waitingFor(s)).toBe(0);
    const dropped = act(s, { type: 'drop', seat: 0 });
    expect(dropped.result).toMatchObject({ winner: 1, kind: 'dropped', points: 1 });
    s = act(s, { type: 'take', seat: 0 });
    expect(s.cube).toBe(2);
    expect(s.cubeOwner).toBe(0);
    expect(canDouble(s, 1)).toBe(false);
  });

  it('a single game has no cube', () => {
    const s = act(rigged([3, 1]), { type: 'move', seat: 0, moves: [[8, 5], [6, 5]] });
    expect(canDouble(s, 1)).toBe(false);
  });

  it('scores a gammon when they\'ve borne none off', () => {
    let s = rigged([2, 1]);
    // Seat 0 has one checker left on its 1 point; seat 1 has all 15 still out
    s = { ...s, points: s.points.map((_, i) => (i === 0 ? 1 : i === 12 ? -15 : 0)), off: [14, 0] };
    s = act(s, { type: 'move', seat: 0, moves: [[1, 0]] });
    expect(s.phase).toBe('gameOver');
    expect(s.result).toMatchObject({ winner: 0, kind: 'gammon', points: 2 });
    expect(s.matchWinner).toBe(0);
  });

  it('views turn round for the other player', () => {
    const s = rigged([3, 1]);
    const r = rotate(viewFor(s), 1);
    expect(r.turn).toBe(1);
    expect(sideOf(r, 0)).toEqual(sideOf(s, 1));
    expect(pipCounts(r)).toEqual([...pipCounts(s)].reverse());
    expect('nextDice' in viewFor(s)).toBe(false);
  });
});

describe('robots play whole matches', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    it(`${level} robots finish a match to 3`, () => {
      let s = newGame({ matchTo: 3 });
      let games = 0;
      for (let k = 0; k < 20000 && s.matchWinner == null; k++) {
        if (s.phase === 'gameOver') { s = act(s, { type: 'newGame' }); games++; continue; }
        const seat = waitingFor(s);
        s = act(s, robotAction(viewFor(s), seat, level));
        const total = sideOf(s, 0).own.reduce((a, b) => a + b) + s.off[0];
        expect(total).toBe(15);
      }
      expect(s.matchWinner).not.toBe(null);
      expect(s.score[s.matchWinner]).toBeGreaterThanOrEqual(3);
      expect(games).toBeGreaterThanOrEqual(0);
    });
  }

  it('hard beats easy most of the time', () => {
    let hardWins = 0;
    for (let g = 0; g < 16; g++) {
      let s = newGame();
      while (s.phase !== 'gameOver') {
        const seat = waitingFor(s);
        s = act(s, robotAction(s, seat, seat === 0 ? 'hard' : 'easy'));
      }
      if (s.result.winner === 0) hardWins++;
    }
    expect(hardWins).toBeGreaterThan(9);              // (it wins about 7 in 8)
  }, 60000);
});
