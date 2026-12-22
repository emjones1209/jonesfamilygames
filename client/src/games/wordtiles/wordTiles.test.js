import { describe, it, expect, beforeAll } from 'vitest';
import * as data from './wordListData';
import { fromData, makeDictionary } from './dictionary';
import { SIZE, CENTER, SQUARES, allTiles, judge, findPlays, withTiles, rackPoints } from './tilesRules';
import { newGame, act, robotAction, setDictionary, viewFor, rotate, waitingFor } from './tilesEngine';

const dict = fromData(data);
beforeAll(() => setDictionary(dict));

const rackOf = text => [...text].map((ch, i) => ({ id: 900 + i, letter: ch === '?' ? null : ch }));
const lay = (word, at, step = 1) => [...word].map((letter, i) => ({ id: 500 + at + i, at: at + i * step, letter, blank: false }));
const boardWith = (...plays) => { const b = Array(SIZE * SIZE).fill(null); for (const p of plays) for (const t of p) b[t.at] = t; return b; };
const EMPTY = boardWith();

describe('Word Tiles', () => {
  it('has a full dictionary, without the rude words', () => {
    expect(dict.words.length).toBeGreaterThan(160000);
    for (const w of ['aa', 'cat', 'quiz', 'spice', 'zyzzyva', 'jukebox']) expect(dict.has(w)).toBe(true);
    for (const w of ['', 'a', 'catt', 'qzx', 'zzzz', 'shit']) expect(dict.has(w)).toBe(false);
    expect(dict.words.every((w, i) => !i || dict.words[i - 1] < w)).toBe(true);
  });

  it('has 100 tiles and a board that is the same from every side', () => {
    expect(allTiles().length).toBe(100);
    for (let i = 0; i < 225; i++) {
      expect(SQUARES[i]).toBe(SQUARES[224 - i]);
      expect(SQUARES[i]).toBe(SQUARES[(i % 15) * 15 + Math.floor(i / 15)]);
    }
    expect(SQUARES[CENTER]).toBe('D');
  });

  it('scores the first word, doubled on the star', () => {
    // CAT: 3 + 1 + 1, doubled
    expect(judge(EMPTY, lay('cat', CENTER)).score).toBe(10);
    expect(() => judge(EMPTY, lay('cat', 0))).toThrow('star');
    expect(() => judge(EMPTY, lay('a', CENTER))).toThrow('two letters');
  });

  it('checks that tiles join up', () => {
    const b = boardWith(lay('cat', CENTER));
    expect(() => judge(b, lay('dog', 0))).toThrow('join on');
    expect(() => judge(b, [...lay('s', CENTER + 3), ...lay('x', CENTER + 6)])).toThrow('gaps');
    expect(() => judge(b, [...lay('s', CENTER + 3), ...lay('x', CENTER + 16)])).toThrow('one line');
    expect(() => judge(b, lay('s', CENTER))).toThrow('already a tile');
    expect(() => judge(b, [])).toThrow('Put some tiles');
    expect(() => judge(b, lay('s', 999))).toThrow('on the board');
  });

  it('doesn\'t join words round the edge of the board', () => {
    const b = boardWith(lay('cat', 12));                        // ends in the last column of the top row
    expect(() => judge(b, lay('sit', 15))).toThrow('join on');
  });

  it('counts every word made, and squares only the first time', () => {
    const b = boardWith(lay('cat', CENTER));
    const { words, score } = judge(b, lay('sit', CENTER + 3, SIZE));
    expect(words.map(w => w.word)).toEqual(['sit', 'cats']);
    expect(words[1].score).toBe(7);                             // the S is on a new double letter; the star isn't counted again
    expect(score).toBe(words[0].score + 7);
  });

  it('gives 40 more for all seven tiles, and nothing for a blank', () => {
    const plain = judge(EMPTY, lay('trains', CENTER - 3)).score;
    expect(plain).toBeLessThan(40);
    expect(judge(EMPTY, lay('strains', CENTER - 3)).score).toBeGreaterThan(plain + 40);
    expect(judge(EMPTY, lay('cat', CENTER).map(t => ({ ...t, blank: true }))).score).toBe(0);
  });

  it('finds every play there is, scored right', () => {
    // Against trying everything, with a small dictionary
    const small = makeDictionary(['at', 'ate', 'cat', 'cats', 'eat', 'eats', 'sat', 'sea', 'seat', 'set', 'ta', 'tea', 'teas'].sort());
    const b = boardWith(lay('cat', CENTER - 1));
    const rack = rackOf('seat');
    const key = play => play.map(t => `${t.at}${t.letter}`).sort().join();
    const found = new Map(findPlays(b, rack, small).map(p => [key(p.play), p.score]));
    const brute = new Map();
    for (const w of small.words) for (const step of [1, SIZE]) for (let at = 0; at < 225; at++) {
      if (step === 1 ? at % 15 + w.length > 15 : Math.floor(at / 15) + w.length > 15) continue;
      const cells = [...w].map((letter, i) => ({ at: at + i * step, letter, blank: false }));
      if (cells.some(t => b[t.at] && b[t.at].letter !== t.letter)) continue;
      const play = cells.filter(t => !b[t.at]);
      const need = play.map(t => t.letter).sort().join('');
      if (!play.length || !/^a?e?s?t?$/.test(need)) continue;
      try { const j = judge(b, play); if (j.words.every(x => small.has(x.word))) brute.set(key(play), j.score); } catch { /* doesn't fit */ }
    }
    expect(brute.size).toBeGreaterThan(20);
    expect([...found].sort()).toEqual([...brute].sort());
  });

  it('refuses a word that isn\'t real without costing the turn', () => {
    const s = { ...newGame(), racks: [rackOf('xqzcat?'), rackOf('aeioust')] };
    const tiles = [900, 901, 902].map((id, i) => ({ id, at: CENTER + i }));
    expect(() => act(s, { type: 'place', seat: 0, tiles })).toThrow('XQZ isn\'t in the dictionary.');
    expect(() => act(s, { type: 'place', seat: 0, tiles: [{ id: 1, at: CENTER }] })).toThrow('isn\'t in your rack');
    expect(() => act(s, { type: 'place', seat: 0, tiles: [tiles[0], tiles[0]] })).toThrow('went wrong');
    expect(() => act(s, { type: 'place', seat: 0, tiles: [{ id: 903, at: CENTER }, { id: 906, at: CENTER + 1 }] })).toThrow('letter for your blank');
    const t = act(s, { type: 'place', seat: 0, tiles: [{ id: 903, at: CENTER, letter: 'z' }, { id: 906, at: CENTER + 1, letter: 'a' }, { id: 905, at: CENTER + 2 }] });
    expect(t.last.words[0].word).toBe('cat');                   // (only a blank's letter can be chosen)
    expect(t.scores).toEqual([8, 0]);
    expect(t.racks[0].length).toBe(7);
    expect(t.turn).toBe(1);
  });

  it('swaps, passes, and ends when nobody can go on', () => {
    let s = newGame();
    const ids = s.racks[0].slice(0, 3).map(t => t.id);
    s = act(s, { type: 'swap', seat: 0, ids });
    expect(s.racks[0].length).toBe(7);
    expect(s.bag.length).toBe(86);
    expect(() => act(s, { type: 'swap', seat: 1, ids: [] })).toThrow('Choose');
    expect(() => act({ ...s, bag: [] }, { type: 'swap', seat: 1, ids: [s.racks[1][0].id] })).toThrow('empty');
    for (const seat of [1, 0, 1]) s = act(s, { type: 'pass', seat });
    expect(s.phase).toBe('gameOver');
    expect(s.scores).toEqual(s.racks.map(r => -rackPoints(r)));
  });

  it('gives whoever goes out what the others have left', () => {
    const s = { ...newGame(), racks: [rackOf('at'), rackOf('qz')], bag: [], scores: [10, 20] };
    const t = act(s, { type: 'place', seat: 0, tiles: [{ id: 900, at: CENTER }, { id: 901, at: CENTER + 1 }] });
    expect(t).toMatchObject({ phase: 'gameOver', scores: [34, 0], winners: [0], wins: [1, 0] });
    expect(act(t, { type: 'newGame' })).toMatchObject({ turn: 1, phase: 'playing', wins: [1, 0] });
  });

  it('hides the other racks and the bag', () => {
    const v = rotate(viewFor(newGame({ players: 3 }), 2), 2);
    expect(v.racks[0].every(Boolean)).toBe(true);
    expect([...v.racks[1], ...v.racks[2], ...v.bag].some(Boolean)).toBe(false);
    expect(v.turn).toBe(1);
  });

  const playOut = levels => {
    let s = newGame({ players: levels.length });
    for (let n = 0; s.phase !== 'gameOver'; n++) {
      if (n > 300) throw new Error('never ends');
      const seat = waitingFor(s);
      s = act(s, robotAction(viewFor(s, seat), seat, levels[seat]));
      expect([...s.board.filter(Boolean), ...s.racks.flat(), ...s.bag].length).toBe(100);
    }
    return s;
  };
  it('robots play whole games, and better ones score more', () => {
    const totals = { easy: 0, medium: 0, hard: 0 };
    for (const levels of [['easy', 'medium', 'hard'], ['hard', 'easy', 'medium'], ['medium', 'hard', 'easy']]) playOut(levels).scores.forEach((n, i) => { totals[levels[i]] += n; });
    playOut(['medium', 'medium', 'easy', 'easy']);
    expect(totals.hard).toBeGreaterThan(totals.medium);
    expect(totals.medium).toBeGreaterThan(totals.easy);
  });

  it('gives a play the right tiles from the rack', () => {
    expect(withTiles(rackOf('ab?a'), [{ at: 1, letter: 'a', blank: false }, { at: 2, letter: 'a', blank: false }, { at: 3, letter: 'z', blank: true }]).map(t => t.id)).toEqual([900, 903, 902]);
  });
});
