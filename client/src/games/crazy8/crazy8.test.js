import { describe, it, expect } from 'vitest';
import { buildDeck } from '../../utils/cardEngine';
import { newGame, act, robotAction, waitingFor, playable, viewFor, rotate, handPoints, topCard, handSize } from './crazyEngine';

const c = id => { const [rank, s] = id.split('-'); return { rank, suit: { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }[s], id }; };
const cards = text => text.split(' ').filter(Boolean).map(c);
/** A hand part way through, with just these cards. */
const set = (hands, pile, extra = {}) => ({
  ...newGame({ players: hands.length }), hands: hands.map(cards), pile: cards(pile), suit: cards(pile).at(-1).suit, stock: cards('3-c 4-c 5-c 6-c 7-c 9-c'), ...extra,
});

describe('Crazy Eights', () => {
  it('deals a full deck and starts on a plain card', () => {
    for (const players of [2, 3, 4]) {
      const s = newGame({ players });
      expect(s.hands.every(h => h.length === handSize(players))).toBe(true);
      expect(new Set([...s.hands.flat(), ...s.stock, ...s.pile].map(x => x.id)).size).toBe(52);
      expect(['8', '2', 'Q', 'A']).not.toContain(topCard(s).rank);
    }
  });

  it('matches suit or rank, or an 8 that names a suit', () => {
    const s = set(['5-h 9-s 8-c K-d', '3-s 4-s'], '9-h');
    expect(playable(s, 0).map(x => x.id)).toEqual(['5-h', '9-s', '8-c']);
    expect(() => act(s, { type: 'play', seat: 0, cardId: 'K-d' })).toThrow('Play a heart, a 9 or an 8.');
    expect(() => act(s, { type: 'play', seat: 0, cardId: '8-c' })).toThrow('Choose a suit');
    expect(() => act(s, { type: 'play', seat: 1, cardId: '3-s' })).toThrow('not your turn');
    const t = act(s, { type: 'play', seat: 0, cardId: '8-c', suit: 'spades' });
    expect(t.suit).toBe('spades');
    expect(playable(t, 1).length).toBe(2);
  });

  it('draws one: play it if it fits, or the turn passes', () => {
    const s = set(['K-d 5-d', '3-s 4-s'], '9-h', { stock: cards('2-h 7-c 9-c') });
    const t = act(s, { type: 'draw', seat: 0 });
    expect(t.turn).toBe(0);
    expect(playable(t, 0).map(x => x.id)).toEqual(['2-h']);
    expect(() => act(t, { type: 'draw', seat: 0 })).toThrow('drawn already');
    expect(act(t, { type: 'pass', seat: 0 }).turn).toBe(1);
    const u = act({ ...s, stock: cards('7-c') }, { type: 'draw', seat: 0 });
    expect(u.turn).toBe(1);
    expect(u.hands[0].length).toBe(3);
    expect(() => act(s, { type: 'pass', seat: 0 })).toThrow('Draw a card first');
  });

  it('adds up 2s until someone has to draw them', () => {
    let s = set(['2-h 5-d', '2-s 4-s', '6-h 7-h'], '9-h');
    s = act(s, { type: 'play', seat: 0, cardId: '2-h' });
    expect(playable(s, 1).map(x => x.id)).toEqual(['2-s']);
    s = act(s, { type: 'play', seat: 1, cardId: '2-s' });
    expect(() => act(s, { type: 'play', seat: 2, cardId: '6-h' })).toThrow('Play a 2, or draw 4.');
    s = act(s, { type: 'draw', seat: 2 });
    expect(s.hands[2].length).toBe(6);
    expect([s.turn, s.owed]).toEqual([0, 0]);
  });

  it('skips with a Queen and turns round with an Ace', () => {
    const three = set(['Q-h A-h 5-d', '3-h 4-s', '6-h 7-h'], '9-h');
    expect(act(three, { type: 'play', seat: 0, cardId: 'Q-h' }).turn).toBe(2);
    expect(act(three, { type: 'play', seat: 0, cardId: 'A-h' })).toMatchObject({ turn: 2, dir: -1 });
    const two = set(['Q-h A-h 5-d', '3-h 4-s'], '9-h');
    expect(act(two, { type: 'play', seat: 0, cardId: 'Q-h' }).turn).toBe(0);
    expect(act(two, { type: 'play', seat: 0, cardId: 'A-h' }).turn).toBe(0);
    const plain = { ...three, special: false };
    expect(act(plain, { type: 'play', seat: 0, cardId: 'Q-h' }).turn).toBe(1);
  });

  it('scores what is left in the other hands', () => {
    const s = set(['5-h', '8-s K-s 3-d', 'A-c'], '9-h');
    const t = act(s, { type: 'play', seat: 0, cardId: '5-h' });
    expect(t).toMatchObject({ phase: 'handOver', handWinner: 0, handScore: 64, scores: [64, 0, 0] });
    const u = act(t, { type: 'nextHand' });
    expect(u).toMatchObject({ phase: 'playing', turn: 1, handNo: 2, scores: [64, 0, 0] });
    expect(act({ ...s, target: 50 }, { type: 'play', seat: 0, cardId: '5-h' })).toMatchObject({ phase: 'gameOver', winner: 0 });
  });

  it('turns the pile over when the stock runs out, and ends a blocked hand', () => {
    const s = set(['K-d 5-d', '3-s'], '4-c 6-c 9-h', { stock: [] });
    const t = act(s, { type: 'draw', seat: 0 });
    expect(t.pile.map(x => x.id)).toEqual(['9-h']);
    expect(t.stock.length).toBe(1);
    let b = set(['K-d 5-d', '3-s'], '9-h', { stock: [] });
    b = act(act(b, { type: 'draw', seat: 0 }), { type: 'draw', seat: 1 });
    expect(b).toMatchObject({ phase: 'handOver', blocked: true, handWinner: 1, handScore: 12 });
  });

  it('hides the other hands, and turns round for each seat', () => {
    const s = newGame({ players: 3 });
    const v = rotate(viewFor(s, 1), 1);
    expect(v.hands[0]).toEqual(s.hands[1]);
    expect([...v.hands[1], ...v.hands[2], ...v.stock].every(x => x === null)).toBe(true);
    expect(v.turn).toBe(2);
  });

  const playOut = (levels, special = true) => {
    let s = newGame({ players: levels.length, target: 100, special, first: Math.floor(Math.random() * levels.length) });
    for (let n = 0; s.phase !== 'gameOver'; n++) {
      if (n > 20000) throw new Error('never ends');
      if (s.phase === 'handOver') { s = act(s, { type: 'nextHand' }); continue; }
      const seat = waitingFor(s);
      s = act(s, robotAction(viewFor(s, seat), seat, levels[seat]));
      expect(new Set([...s.hands.flat(), ...s.stock, ...s.pile].map(x => x.id)).size).toBe(buildDeck().length);
      if (s.phase === 'handOver' && !s.blocked) expect(handPoints(s.hands[s.handWinner])).toBe(0);
    }
    return s;
  };

  it('robots finish whole games, seeing only what they may', () => {
    for (let i = 0; i < 20; i++) for (const n of [2, 3, 4]) playOut(Array.from({ length: n }, (_, k) => ['easy', 'medium', 'hard'][(k + i) % 3]), i % 2 === 0);
  });

  it('Hard beats Easy more often than not', () => {
    let wins = 0;
    for (let i = 0; i < 300; i++) if (playOut(i % 2 ? ['hard', 'easy'] : ['easy', 'hard']).winner === (i % 2 ? 0 : 1)) wins++;
    expect(wins).toBeGreaterThan(170);
  });
});
