import { describe, it, expect } from 'vitest';
import { PLACES, ROUTES, TRIPS, COLORS, NEAR, distancesFrom } from './parks';
import {
  newGame, act, waitingOn, waitingFor, robotAction, viewFor, rotate, blocked, waysToPay, longestLine, tripMade, mustPass, cardsLeft, WILD, POINTS, TRAIN_CHOICES,
} from './railsEngine';

const id = (a, b) => ROUTES.find(r => r.a === a && r.b === b).id;
const started = options => { let s = newGame(options); while (s.phase === 'choosing') { const seat = waitingFor(s); s = act(s, { type: 'keep', seat, trips: s.offers[seat] }); } return s; };
const withHand = (s, seat, hand) => ({ ...s, hands: s.hands.map((h, i) => (i === seat ? hand : h)) });
const total = s => s.deck.length + s.discard.length + s.open.filter(Boolean).length + s.hands.flat().length;
function playOut(levels, options = {}) {
  let s = newGame({ players: levels.length, ...options });
  for (let n = 0; s.phase !== 'gameOver'; n++) {
    const seat = waitingFor(s);
    s = act(s, robotAction(viewFor(s, seat), seat, levels[seat]));
    if (total(s) !== 110) throw new Error('lost a card');
    if (n > 1500) throw new Error('never ends');
  }
  return s;
}

describe('the Scenic Rails map', () => {
  it('joins every place, with colours shared out evenly', () => {
    expect(Object.keys(distancesFrom('OLY').dist).length).toBe(Object.keys(PLACES).length);
    for (const p of Object.keys(PLACES)) expect(NEAR[p].length, p).toBeGreaterThanOrEqual(2);
    const track = COLORS.map(c => ROUTES.filter(r => r.color === c).reduce((n, r) => n + r.n, 0));
    expect(Math.max(...track) - Math.min(...track)).toBeLessThanOrEqual(1);
    for (const r of ROUTES) if (r.twin !== null) expect(ROUTES[r.twin]).toMatchObject({ a: r.a, b: r.b, n: r.n, twin: r.id });
    expect(ROUTES.every(r => r.n >= 1 && r.n <= 6 && (!r.color || COLORS.includes(r.color)))).toBe(true);
  });
  it('has trips worth the shortest way there', () => {
    expect(new Set(TRIPS.map(t => [t.a, t.b].sort().join())).size).toBe(TRIPS.length);
    expect(TRIPS.every(t => PLACES[t.a] && PLACES[t.b] && t.points >= 4 && t.points <= 20)).toBe(true);
    expect(TRIPS.length).toBeGreaterThanOrEqual(4 * 3 + 15);
  });
});

describe('Scenic Rails', () => {
  it('starts with everyone choosing at least two of three trips', () => {
    let s = newGame({ players: 3 });
    expect(waitingOn(s)).toEqual([0, 1, 2]);
    expect(() => act(s, { type: 'draw', seat: 0, from: 'deck' })).toThrow(/trips/);
    expect(() => act(s, { type: 'keep', seat: 1, trips: s.offers[1].slice(0, 1) })).toThrow(/two/);
    expect(() => act(s, { type: 'keep', seat: 1, trips: s.offers[0] })).toThrow(/offered/);
    s = act(s, { type: 'keep', seat: 1, trips: s.offers[1].slice(0, 2) });
    expect(waitingOn(s)).toEqual([0, 2]);
    s = act(act(s, { type: 'keep', seat: 2, trips: s.offers[2] }), { type: 'keep', seat: 0, trips: s.offers[0] });
    expect(s).toMatchObject({ phase: 'playing', turn: 0 });
    expect(s.pile.length + s.trips.flat().length).toBe(TRIPS.length);
  });

  it('draws two cards, or one open wild card', () => {
    let s = { ...started(), open: ['red', WILD, 'blue', 'red', 'green'] };
    const wild = act(s, { type: 'draw', seat: 0, from: 1 });
    expect([wild.turn, wild.hands[0].length]).toEqual([1, 5]);
    s = act(s, { type: 'draw', seat: 0, from: 0 });
    expect([s.turn, s.drawn]).toEqual([0, 1]);
    expect(() => act({ ...s, open: [WILD, 'red', 'red', 'red', 'red'] }, { type: 'draw', seat: 0, from: 0 })).toThrow(/first/);
    expect(() => act(s, { type: 'trips', seat: 0 })).toThrow(/second card/);
    s = act(s, { type: 'draw', seat: 0, from: 'deck' });
    expect([s.turn, s.drawn, s.hands[0].length, total(s)]).toEqual([1, 0, 6, 110]);
    expect(viewFor(s, 0).got).toBe(s.hands[0].at(-1));
    expect(viewFor(s, 1).got).toBe(null);
  });

  it('sweeps the open cards away when three are wild', () => {
    let s = started();
    s = { ...s, open: ['red', WILD, WILD, 'blue', 'green'], deck: [WILD, ...Array(20).fill('pink')] };
    s = act(s, { type: 'draw', seat: 0, from: 0 });
    expect(s.open).toEqual(Array(5).fill('pink'));
  });

  it('lays track for cards of its colour, with wild ones making up the number', () => {
    const route = id('CRA', 'YEL');                     // four red
    let s = withHand(started(), 0, ['red', 'red', 'red', 'blue', WILD, WILD]);
    expect(waysToPay(s, 0, route)).toEqual([{ color: 'red', wild: 1 }]);
    expect(() => act(s, { type: 'lay', seat: 0, route, color: 'blue' })).toThrow(/red/);
    const t = act(s, { type: 'lay', seat: 0, route, color: 'red' });
    expect([...t.hands[0]].sort()).toEqual(['blue', WILD]);
    expect([t.owner[route], t.trains[0], t.scores[0], t.turn]).toEqual([0, 21, POINTS[4], 1]);
    expect(blocked(t, 1, route)).toMatch(/already/);
    // Any colour, but all the same one
    s = withHand(s, 0, ['green', 'green', 'blue', 'pink', WILD]);
    expect(waysToPay(s, 0, id('SAG', 'CAR')).map(w => w.color)).toEqual(['green', 'blue', 'pink']);
    expect(waysToPay(s, 0, id('GLA', 'THE'))).toEqual([]);
    expect(waysToPay(withHand(s, 0, [WILD, WILD]), 0, id('SAG', 'CAR'))).toEqual([{ color: WILD, wild: 2 }]);
  });

  it('shares pairs of tracks only when four play', () => {
    const one = id('OLY', 'CRA'), two = ROUTES[one].twin;
    for (const players of [2, 3, 4]) {
      const s = started({ players });
      const t = { ...s, owner: s.owner.map((o, i) => (i === one ? 0 : o)) };
      expect(blocked(t, 0, two)).toMatch(/beside/);
      expect(Boolean(blocked(t, 1, two))).toBe(players < 4);
    }
  });

  it('offers more trips, one of which must be kept', () => {
    let s = started();
    const had = s.trips[0].length;
    s = act(s, { type: 'trips', seat: 0 });
    expect(s.offers[0].length).toBe(3);
    expect(viewFor(s, 1).offers[0]).toEqual([null, null, null]);
    expect(() => act(s, { type: 'draw', seat: 0, from: 'deck' })).toThrow(/trips/);
    expect(() => act(s, { type: 'keep', seat: 0, trips: [] })).toThrow(/one/);
    s = act(s, { type: 'keep', seat: 0, trips: [s.offers[0][1]] });
    expect([s.trips[0].length, s.turn]).toEqual([had + 1, 1]);
  });

  it('finds the longest line, and which trips are made', () => {
    const owner = Array(ROUTES.length).fill(null);
    for (const [a, b] of [['OLY', 'GLA'], ['GLA', 'YEL'], ['OLY', 'YEL'], ['YEL', 'ROC'], ['GLA', 'THE'], ['NOL', 'EVE']]) owner[id(a, b)] = 0;
    // Round the loop and out again: THE-GLA-OLY-YEL-GLA leaves out Rocky Mountain, so go round then out: 4+3+5+3 or 4+2+5+3…
    expect(longestLine(owner, 0).length).toBe(15);
    expect(longestLine(owner, 1).length).toBe(0);
    const s = { ...started(), owner };
    expect(tripMade(s, 0, TRIPS.find(t => t.a === 'OLY' && t.b === 'ROC').id)).toBe(true);
    expect(tripMade(s, 0, TRIPS.find(t => t.a === 'OLY' && t.b === 'EVE').id)).toBe(false);
    expect(tripMade(s, 1, TRIPS.find(t => t.a === 'OLY' && t.b === 'ROC').id)).toBe(false);
  });

  it('gives everyone one more turn once trains run low, then adds up', () => {
    let s = withHand(started({ players: 3 }), 0, ['red', 'red']);
    s = { ...s, trains: [4, 20, 20] };
    s = act(s, { type: 'lay', seat: 0, route: id('CAR', 'BIG'), color: 'red' });
    expect(s.turnsLeft).toBe(3);
    for (const seat of [1, 2, 0]) {
      expect(s.phase).toBe('playing');
      s = act({ ...s, open: [WILD, 'red', 'blue', 'red', 'blue'] }, { type: 'draw', seat, from: 0 });
    }
    expect(s.phase).toBe('gameOver');
    const { rows } = s.result;
    expect(rows[0]).toMatchObject({ tracks: 2, line: 2, longest: 10 });
    rows.forEach((r, i) => { expect(r.total).toBe(r.tracks + r.trips + r.longest); expect(s.scores[i]).toBe(r.total); });
    expect(act(s, { type: 'newGame' })).toMatchObject({ phase: 'choosing', first: 1, wins: s.wins });
  });

  it('only lets you pass when there\'s nothing else to do', () => {
    const s = started();
    expect(() => act(s, { type: 'pass', seat: 0 })).toThrow(/nothing else/);
    const bare = withHand({ ...s, deck: [], discard: [], open: Array(5).fill(null), pile: [] }, 0, []);
    expect(mustPass(bare, 0)).toBe(true);
    expect(robotAction(bare, 0)).toEqual({ type: 'pass', seat: 0 });
    expect(act(bare, { type: 'pass', seat: 0 }).turn).toBe(1);
    // The last card there is ends the turn by itself
    const one = act({ ...bare, deck: ['red'] }, { type: 'draw', seat: 0, from: 'deck' });
    expect([one.turn, cardsLeft(one)]).toEqual([1, 0]);
  });

  it('keeps hands, trips and the deck secret', () => {
    const v = viewFor(started({ players: 3 }), 1);
    expect(v.hands[1].every(Boolean)).toBe(true);
    expect([...v.hands[0], ...v.hands[2], ...v.trips[0], ...v.trips[2], ...v.deck, ...v.pile].every(x => x === null)).toBe(true);
    const r = rotate(v, 1);
    expect(r.hands[0]).toEqual(v.hands[1]);
    expect(r.turn).toBe(2);
  });

  it('robots play whole games by the rules, whatever the size', () => {
    for (const levels of [['hard', 'medium'], ['easy', 'hard', 'medium'], ['hard', 'easy', 'medium', 'hard']]) {
      for (const trains of TRAIN_CHOICES) {
        const s = playOut(levels, { trains });
        expect(s.scores.length).toBe(levels.length);
        s.trains.forEach((n, i) => expect(n + ROUTES.reduce((sum, r) => sum + (s.owner[r.id] === i ? r.n : 0), 0)).toBe(trains));
      }
    }
  });

  it('better robots win more', () => {
    // (Over 400 games Medium won 82%: this limit leaves room for luck)
    let wins = 0;
    for (let g = 0; g < 40; g++) wins += playOut(['medium', 'easy'], { first: g % 2 }).winner === 0 ? 1 : 0;
    expect(wins).toBeGreaterThan(22);
  });
});
