import { describe, it, expect } from 'vitest';
import { TILE, buildTiles, meldInfo, whyNotMeld, handValue } from './tileRules';
import { solve, planTurn } from './tileAI';
import { newGame, act, playProblem, robotAction, viewFor, rotate, waitingFor } from './tileEngine';

const T = (...ids) => ids.map(id => TILE[id]);
const ids = tiles => tiles.map(t => t.id);

describe('sets', () => {
  it('has 106 tiles', () => {
    const tiles = buildTiles();
    expect(tiles).toHaveLength(106);
    expect(new Set(tiles.map(t => t.id)).size).toBe(106);
  });

  it('knows a run', () => {
    const m = meldInfo(T('red5a', 'red3a', 'red4b'));
    expect(m.kind).toBe('run');
    expect(ids(m.tiles)).toEqual(['red3a', 'red4b', 'red5a']);
    expect(m.value).toBe(12);
  });

  it('knows a group', () => {
    const m = meldInfo(T('black9a', 'red9a', 'blue9b'));
    expect(m.kind).toBe('group');
    expect(m.value).toBe(27);
    expect(meldInfo(T('black9a', 'red9a', 'blue9b', 'orange9a'))).toBeTruthy();
  });

  it('turns down what isn\'t a set', () => {
    expect(meldInfo(T('red5a', 'red6a'))).toBeNull();                       // too short
    expect(meldInfo(T('red5a', 'red6a', 'red8a'))).toBeNull();              // a gap
    expect(meldInfo(T('red5a', 'red5b', 'blue5a'))).toBeNull();             // a colour twice
    expect(meldInfo(T('red12a', 'red13a', 'red1a'))).toBeNull();            // 13 doesn't go round to 1
    expect(meldInfo(T('red5a', 'blue6a', 'black7a'))).toBeNull();
    expect(whyNotMeld(T('red5a', 'red6a'))).toMatch(/3 tiles/);
    expect(whyNotMeld(T('red5a', 'red5b', 'blue5a'))).toMatch(/different colours/);
  });

  it('lets a joker fill in', () => {
    const gap = meldInfo(T('red5a', 'joker1', 'red7a'));
    expect(gap.kind).toBe('run');
    expect(ids(gap.tiles)).toEqual(['red5a', 'joker1', 'red7a']);
    expect(gap.value).toBe(18);
    // A spare joker goes on top, or below when the run reaches 13
    expect(ids(meldInfo(T('joker1', 'blue12a', 'blue13a')).tiles)).toEqual(['joker1', 'blue12a', 'blue13a']);
    expect(meldInfo(T('joker1', 'blue12a', 'blue13a')).value).toBe(36);
    expect(meldInfo(T('red8a', 'blue8a', 'joker2')).kind).toBe('group');
    // Two jokers and a 10: worth more as a group of 10s (30) than a run 10-11-12 (33)? the run wins
    expect(meldInfo(T('joker1', 'joker2', 'red10a')).value).toBe(33);
    expect(meldInfo(T('joker1', 'joker2', 'red10a', 'red11a'))).toBeTruthy();
  });

  it('counts a joker in hand as 30', () => {
    expect(handValue(T('joker1', 'red3a'))).toBe(33);
  });
});

describe('the solver', () => {
  it('finds sets in a hand', () => {
    const hand = T('red3a', 'red4a', 'red5a', 'blue9a', 'black9a', 'orange9a', 'red11a');
    const plan = solve([], hand);
    expect(plan.used).toHaveLength(6);
  });

  it('needs 30 points to open', () => {
    expect(solve([], T('red1a', 'red2a', 'red3a', 'blue1a', 'black1a', 'orange1a'), { opening: 30 })).toBeNull();
    expect(solve([], T('red10a', 'red11a', 'red12a'), { opening: 30 })).toBeTruthy();
  });

  it('rearranges the table to play more', () => {
    // On the table: red 3-9. In hand: two other 6s → take the red 6 out of the run for a group
    const table = [T('red3a', 'red4a', 'red5a', 'red6a', 'red7a', 'red8a', 'red9a')];
    const hand = T('blue6a', 'black6a', 'orange12a');
    expect(planTurn(table, hand, true, 'easy')).toBeNull();
    const hard = planTurn(table, hand, true, 'hard');
    expect(hard.played).toBe(2);
    const s = { ...newGame({ players: 2 }), table, hands: [hand, []], opened: [true, true], turn: 0 };
    expect(playProblem(s, 0, hard.melds)).toBeNull();
  });

  it('swaps out a joker', () => {
    // On the table: red 4, joker, red 6. In hand: red 5, blue 9, black 9 → the joker makes a group of 9s
    const table = [T('red4a', 'joker1', 'red6a')];
    const hand = T('red5b', 'blue9a', 'black9a');
    const hard = planTurn(table, hand, true, 'hard');
    expect(hard.played).toBe(3);
  });

  it('lays tiles off on the table', () => {
    const table = [T('red3a', 'red4a', 'red5a'), T('blue9a', 'black9a', 'orange9a')];
    const plan = planTurn(table, T('red6a', 'red9a', 'blue1a'), true, 'medium');
    expect(plan.played).toBe(2);
  });
});

describe('the game', () => {
  const opened = (s, extra) => ({ ...s, opened: s.opened.map(() => true), ...extra });

  it('deals 14 tiles each', () => {
    const s = newGame({ players: 3 });
    expect(s.hands.map(h => h.length)).toEqual([14, 14, 14]);
    expect(s.pool).toHaveLength(106 - 42);
    expect(waitingFor(s)).toBe(0);
  });

  it('wants 30 points from your own tiles to open', () => {
    const s = { ...newGame({ players: 2 }), hands: [T('red1a', 'red2a', 'red3a', 'red10a', 'red11a', 'red12a', 'blue1a'), T('blue5a')] };
    expect(() => act(s, { type: 'play', seat: 0, melds: [['red1a', 'red2a', 'red3a']] })).toThrow(/at least 30/);
    const next = act(s, { type: 'play', seat: 0, melds: [['red1a', 'red2a', 'red3a'], ['red10a', 'red11a', 'red12a']] });
    expect(next.opened[0]).toBe(true);
    expect(next.hands[0].map(t => t.id)).toEqual(['blue1a']);
    expect(next.turn).toBe(1);
    expect(next.lastMove).toMatchObject({ kind: 'play', count: 6, opening: true });
  });

  it('keeps the table\'s sets as they are on your opening play', () => {
    const s = {
      ...newGame({ players: 2 }),
      table: [T('red3a', 'red4a', 'red5a')],
      hands: [T('red6a', 'blue10a', 'black10a', 'orange10a'), T('blue5a')],
    };
    expect(() => act(s, { type: 'play', seat: 0, melds: [['red3a', 'red4a', 'red5a', 'red6a'], ['blue10a', 'black10a', 'orange10a']] }))
      .toThrow(/own tiles/);
    expect(act(s, { type: 'play', seat: 0, melds: [['red3a', 'red4a', 'red5a'], ['blue10a', 'black10a', 'orange10a']] }).opened[0]).toBe(true);
  });

  it('checks every play', () => {
    const s = opened(newGame({ players: 2 }), { table: [T('red3a', 'red4a', 'red5a')], hands: [T('red6a', 'blue1a', 'blue2a'), T('blue5a')] });
    expect(() => act(s, { type: 'play', seat: 1, melds: [] })).toThrow(/not your turn/);
    expect(() => act(s, { type: 'play', seat: 0, melds: [['red3a', 'red4a', 'red5a']] })).toThrow(/at least one/);
    expect(() => act(s, { type: 'play', seat: 0, melds: [['red3a', 'red4a', 'red5a'], ['blue1a', 'blue2a']] })).toThrow(/complete/);
    expect(() => act(s, { type: 'play', seat: 0, melds: [['red4a', 'red5a', 'red6a']] })).toThrow(/stay on the table/);
    expect(() => act(s, { type: 'play', seat: 0, melds: [['red3a', 'red4a', 'red5a', 'red6a', 'blue5a']] })).toThrow(/isn't yours/);
    const next = act(s, { type: 'play', seat: 0, melds: [['red6a', 'red5a', 'red4a', 'red3a']] });
    expect(next.table[0].map(t => t.n)).toEqual([3, 4, 5, 6]);
  });

  it('draws a tile', () => {
    const s = newGame({ players: 2 });
    const next = act(s, { type: 'draw', seat: 0 });
    expect(next.hands[0]).toHaveLength(15);
    expect(next.pool).toHaveLength(s.pool.length - 1);
    expect(next.turn).toBe(1);
  });

  it('ends the round when someone goes out, and scores it', () => {
    const s = opened(newGame({ players: 3, rounds: 2 }), {
      table: [T('red3a', 'red4a', 'red5a')], hands: [T('red6a'), T('joker1', 'blue2a'), T('blue13a')],
    });
    const next = act(s, { type: 'play', seat: 0, melds: [['red3a', 'red4a', 'red5a', 'red6a']] });
    expect(next.phase).toBe('roundOver');
    expect(next.lastRound.scores).toEqual([45, -32, -13]);
    expect(next.totals).toEqual([45, -32, -13]);
    const round2 = act(next, { type: 'nextRound' });
    expect(round2.round).toBe(1);
    expect(round2.turn).toBe(1);
    expect(round2.hands[0]).toHaveLength(14);
  });

  it('ends a stuck round when the pool is empty and nobody plays', () => {
    let s = { ...newGame({ players: 2 }), pool: [], hands: [T('red1a'), T('blue9a')] };
    s = act(s, { type: 'draw', seat: 0 });
    expect(s.phase).toBe('playing');
    s = act(s, { type: 'draw', seat: 1 });
    expect(s.phase).toBe('gameOver');
    expect(s.lastRound.won).toEqual([0]);
    expect(s.winners).toEqual([0]);
  });

  it('hides the other hands and the pool', () => {
    const s = newGame({ players: 3 });
    const v = viewFor(s, 1);
    expect(v.hands[1].every(Boolean)).toBe(true);
    expect(v.hands[0].some(Boolean)).toBe(false);
    expect(v.pool.some(Boolean)).toBe(false);
    const r = rotate(v, 1);
    expect(r.hands[0].every(Boolean)).toBe(true);
    expect(r.turn).toBe(2);
  });

  it('robots play whole games against each other, every move allowed', () => {
    for (const level of ['easy', 'medium', 'hard']) {
      for (const players of [2, 4]) {
        let s = newGame({ players });
        let moves = 0;
        while (s.phase === 'playing' && moves < 500) {
          const seat = waitingFor(s);
          s = act(s, robotAction(viewFor(s, seat), seat, level));
          moves++;
          const onTable = s.table.flat().length + s.hands.flat().length + s.pool.length;
          expect(onTable).toBe(106);
          expect(s.table.every(m => meldInfo(m))).toBe(true);
        }
        expect(s.phase).toBe('gameOver');
      }
    }
  }, 60000);
});
