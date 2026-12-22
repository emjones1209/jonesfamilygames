import { describe, it, expect } from 'vitest';
import { SEAS, SEA_CHOICES, newGame, act, waitingOn, robotAction, viewFor, rotate, randomFleet, layFleet, cellsFor } from './seaEngine';

/** Ships side by side across the top rows of the small sea: 0-3, 8-10, 16-18, 24-25. */
const rows = [{ cell: 0 }, { cell: 8 }, { cell: 16 }, { cell: 24 }];
const ready = () => [0, 1].reduce((s, seat) => act(s, { type: 'place', seat, ships: rows }), newGame({ sea: 'small' }));
const fire = (s, ...cells) => cells.reduce((g, cell) => act(g, { type: 'fire', seat: g.turn, cell }), s);

describe('Sea Battle', () => {
  it('keeps ships in the sea and apart', () => {
    expect(cellsFor(8, 3, { cell: 6 })).toBe(null);
    expect(cellsFor(8, 3, { cell: 5 })).toEqual([5, 6, 7]);
    expect(cellsFor(8, 3, { cell: 48, down: true })).toBe(null);
    expect(cellsFor(8, 3, { cell: 40, down: true })).toEqual([40, 48, 56]);
    expect(layFleet('small', [{ cell: 0 }, { cell: 2, down: true }, { cell: 16 }, { cell: 24 }]).error).toContain('overlap');
    expect(layFleet('small', [{ cell: 0 }]).error).toContain('every ship');
    for (const bad of [null, 'x', [null, null, null, null], [{ cell: 1.5 }, {}, {}, {}]]) expect(layFleet('small', bad).error).toBeTruthy();
    for (const sea of SEA_CHOICES) for (let i = 0; i < 100; i++) expect(layFleet(sea, randomFleet(sea)).ships.length).toBe(SEAS[sea].fleet.length);
  });

  it('waits for both fleets before anyone fires', () => {
    let s = newGame({ sea: 'small' });
    expect(waitingOn(s)).toEqual([0, 1]);
    s = act(s, { type: 'place', seat: 1, ships: rows });
    expect(waitingOn(s)).toEqual([0]);
    expect(() => act(s, { type: 'place', seat: 1, ships: rows })).toThrow('already set sail');
    expect(() => act(s, { type: 'fire', seat: 0, cell: 1 })).toThrow('both fleets');
    expect(waitingOn(act(s, { type: 'place', seat: 0, ships: rows }))).toEqual([0]);
  });

  it('says hit, miss and sunk, one shot each', () => {
    let s = fire(ready(), 24);
    expect(s.lastShot).toEqual({ seat: 0, cell: 24, hit: true, sunk: null });
    s = fire(s, 63);
    expect(s.lastShot).toMatchObject({ seat: 1, hit: false });
    s = fire(s, 25);
    expect(s.lastShot.sunk).toBe('Tugboat');
    expect(() => act(s, { type: 'fire', seat: 0, cell: 1 })).toThrow('not your turn');
    expect(() => fire(s, 63)).toThrow('already');
    expect(() => fire(s, 64)).toThrow('Pick a square');
  });

  it('ends when a whole fleet is sunk, and the other player starts next', () => {
    let s = ready();
    const targets = [0, 1, 2, 3, 8, 9, 10, 16, 17, 18, 24, 25];
    targets.forEach((cell, i) => { s = fire(s, cell); if (s.phase === 'playing') s = fire(s, 63 - i); });
    expect(s).toMatchObject({ phase: 'gameOver', winner: 0, wins: [1, 0] });
    expect(act(s, { type: 'newGame' })).toMatchObject({ phase: 'placing', first: 1, turn: 1, fleets: [null, null] });
  });

  it('never shows a ship that is still afloat', () => {
    const s = fire(ready(), 24, 63, 25);
    const v = rotate(viewFor(s, 0), 0);
    expect(v.fleets[1].map(x => x.cells)).toEqual([null, null, null, [24, 25]]);
    expect(v.fleets[1].map(x => x.length)).toEqual([4, 3, 3, 2]);
    expect(v.fleets[0].every(x => x.cells)).toBe(true);
    const w = rotate(viewFor(s, 1), 1);
    expect(w.fleets[1].every(x => x.cells === null)).toBe(true);
    expect(w).toMatchObject({ turn: 0, lastShot: { seat: 1 } });
    // While hiding, all you know is whether the other is ready
    const half = act(newGame({ sea: 'small' }), { type: 'place', seat: 1, ships: rows });
    expect(JSON.stringify(viewFor(half, 0).fleets[1].map(x => x.cells))).toBe('[null,null,null,null]');
  });

  it('Medium and Hard follow up a hit', () => {
    const s = fire(ready(), 17, 63);
    for (let i = 0; i < 20; i++) for (const level of ['medium', 'hard']) expect([9, 16, 18, 25]).toContain(robotAction(s, 0, level).cell);
    const line = fire(s, 16, 62);
    for (let i = 0; i < 20; i++) expect(robotAction(line, 0, 'medium').cell).toBe(18);     // (15 is on the row above)
  });

  const match = (levels, sea) => {
    let s = newGame({ sea, first: Math.floor(Math.random() * 2) });
    while (s.phase !== 'gameOver') {
      const [seat] = waitingOn(s);
      s = act(s, robotAction(viewFor(s, seat), seat, levels[seat]));
    }
    return s;
  };
  it('robots play whole games from what they can see, and better levels win more', () => {
    const wins = (a, b, n, sea) => Array.from({ length: n }, (_, i) => (i % 2 ? match([a, b], sea).winner === 0 : match([b, a], sea).winner === 1)).filter(Boolean).length;
    // (Over many games Medium won 79% and Hard 71%: these limits leave room for luck)
    expect(wins('medium', 'easy', 100, 'small')).toBeGreaterThan(60);
    expect(wins('hard', 'medium', 100, 'full')).toBeGreaterThan(52);
  }, 30000);
});
