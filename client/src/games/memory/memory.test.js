import { describe, it, expect } from 'vitest';
import { SIZES, THEMES, choosePictures, newGame, flip, hide, missed, stars, scoreFor, winners } from './memoryLogic';

const pics = ids => [...ids].map(id => ({ id, emoji: id }));
/** A game with its cards in a known order. */
const set = (order, players = 1) => {
  const g = newGame({ pictures: pics(new Set(order)), players });
  return { ...g, cards: [...order].map((pic, i) => ({ key: `${pic}${i}`, pic, owner: null })) };
};
const play = (g, ...taps) => taps.reduce(flip, g);

describe('Memory Match', () => {
  it('has plenty of different pictures, and boards that fill their grid', () => {
    for (const { pairs, cols, wide } of Object.values(SIZES)) {
      expect((pairs * 2) % cols).toBe(0);
      expect((pairs * 2) % wide).toBe(0);
      for (const { set: all } of Object.values(THEMES)) expect(new Set(all).size).toBeGreaterThanOrEqual(pairs);
    }
  });

  it('deals two of everything', () => {
    for (const size of Object.keys(SIZES)) {
      const g = newGame({ pictures: choosePictures({ size, theme: 'food' }) });
      const seen = {};
      for (const c of g.cards) seen[c.pic] = (seen[c.pic] ?? 0) + 1;
      expect(Object.keys(seen).length).toBe(SIZES[size].pairs);
      expect(Object.values(seen).every(n => n === 2)).toBe(true);
    }
  });

  it('uses family photos first, topped up from the theme', () => {
    const photos = [1, 2].map(id => ({ id, dataUrl: `data:${id}` }));
    const chosen = choosePictures({ size: 'easy', theme: 'animals', photos });
    expect(chosen.filter(p => p.photo).length).toBe(2);
    expect(chosen.filter(p => p.emoji).length).toBe(4);
    const many = Array.from({ length: 40 }, (_, id) => ({ id, dataUrl: 'x' }));
    expect(choosePictures({ size: 'easy', theme: 'animals', photos: many }).filter(p => p.photo).length).toBe(6);
  });

  it('keeps a match and turns back a miss', () => {
    let g = play(set('abab'), 0, 1);
    expect(missed(g)).toBe(true);
    g = hide(g);
    expect(g).toMatchObject({ up: [], turns: 1, scores: [0] });
    g = play(g, 0, 2);
    expect(g).toMatchObject({ up: [], turns: 2, scores: [1], done: false });
    expect(play(g, 0)).toBe(g);                    // already found
    expect(play(g, 1, 3)).toMatchObject({ done: true, turns: 3 });
  });

  it('ignores the same card tapped twice, and lets a quick tap start the next go', () => {
    const g = play(set('abab'), 0, 0);
    expect(g.up).toEqual([0]);
    expect(play(g, 1, 3)).toMatchObject({ up: [3], turns: 1 });
  });

  it('passes the turn on a miss, and gives another go for a match', () => {
    let g = hide(play(set('abab', 3), 0, 1));
    expect(g.turn).toBe(1);
    g = play(g, 0, 2);
    expect(g).toMatchObject({ turn: 1, scores: [0, 1, 0] });
    g = play(g, 1, 3);
    expect(g.done).toBe(true);
    expect(winners(g)).toEqual([1]);
    expect(winners({ ...g, scores: [3, 3, 1] })).toEqual([0, 1]);
  });

  it('gives more for fewer turns', () => {
    const g = set('abab');
    expect(stars({ ...g, turns: 2 })).toBe(3);
    expect(stars({ ...g, turns: 4 })).toBe(2);
    expect(stars({ ...g, turns: 40 })).toBe(1);
    expect(scoreFor({ ...g, turns: 2 })).toBeGreaterThan(scoreFor({ ...g, turns: 5 }));
  });
});
