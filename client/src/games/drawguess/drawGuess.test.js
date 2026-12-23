import { describe, it, expect } from 'vitest';
import { DRAW_WORDS } from './drawWords';
import { newGame, act, viewFor, rotate, clockOf, inkFor, isRight, isClose, patternOf, gotCount, teamResult } from './drawEngine';
import { readOp, applyOp } from './ink';

const drawing = (players = 3, word = 'ice cream') => ({ ...act(newGame({ players }), { type: 'choose', seat: 0, choice: 1 }), word });
const guess = (s, seat, text) => act(s, { type: 'guess', seat, text });

describe('Draw and Guess', () => {
  it('has plenty of different words at each level', () => {
    const all = Object.values(DRAW_WORDS).flat();
    expect(new Set(all).size).toBe(all.length);
    for (const list of Object.values(DRAW_WORDS)) {
      expect(list.length).toBeGreaterThan(95);
      expect(list.every(w => /^[a-z]+( [a-z]+)*$/.test(w))).toBe(true);
    }
  });

  it('is kind about spelling out the right answer, and spots a near miss', () => {
    for (const g of ['Ice Cream', 'icecream', 'an ice-cream', 'ICE CREAMS!']) expect(isRight(g, 'ice cream')).toBe(true);
    expect(isRight('glasse', 'glasses')).toBe(true);
    expect(isRight('cream', 'ice cream')).toBe(false);
    for (const g of ['girafe', 'girraffe', 'girafef', 'giruffe']) expect(isClose(g, 'giraffe')).toBe(true);
    for (const g of ['giant', 'gaffe', '']) expect(isClose(g, 'giraffe')).toBe(false);
    expect(isClose('car', 'cat')).toBe(false);
  });

  it('keeps the word secret until you have earned it', () => {
    const start = newGame({ players: 3 });
    expect(viewFor(start, 0).options.length).toBe(3);
    expect(viewFor(start, 1).options).toBe(null);
    let s = guess(guess(drawing(), 1, 'ise cream'), 2, 'ice cream');
    expect(viewFor(s, 0).word).toBe('ice cream');
    expect(viewFor(s, 2).word).toBe('ice cream');
    const v = viewFor(s, 1);
    expect(v.word).toBe(null);
    expect(v.pattern.join('')).toBe('___ _____');
    expect(v.chat).toEqual([{ seat: 1, text: 'ise cream', close: true }, { seat: 2, got: true }]);
    expect(viewFor(s, 2).chat[0].close).toBe(false);
    expect(JSON.stringify(v)).not.toMatch(/ice cream/);
    s = act(act(s, { type: 'tick' }), { type: 'tick' });
    expect(viewFor(s, 1).pattern.filter(x => x === '_').length).toBe(6);
  });

  it('scores quicker guesses higher, and the artist for each', () => {
    let s = guess(drawing(4), 1, 'ice cream');
    s = act(s, { type: 'tick' });
    s = guess(s, 3, 'ice cream');
    expect(s.phase).toBe('draw');
    expect(() => guess(s, 3, 'x')).toThrow('already');
    expect(() => guess(s, 0, 'x')).toThrow('no telling');
    s = guess(act(s, { type: 'tick' }), 2, 'ice cream');
    expect(s).toMatchObject({ phase: 'reveal', reason: 'all', scores: [100, 125, 50, 75] });
  });

  it('runs on the clock: choosing, two letters, time up, next', () => {
    let s = newGame({ players: 3, seconds: 60, rounds: 1 });
    const seen = [];
    while (s.phase !== 'gameOver') {
      const c = clockOf(s);
      seen.push([s.phase, c.ms + (c.after ?? 0)]);
      s = act(s, c.action);
    }
    expect(seen.slice(0, 5)).toEqual([['choose', 20000], ['draw', 60000], ['draw', 30000], ['draw', 15000], ['reveal', 10000]]);
    expect(seen.length).toBe(15);                              // everyone had a turn
    expect(s.history.map(h => [h.key, h.drawer, h.by])).toEqual([['0.0', 0, []], ['0.1', 1, []], ['0.2', 2, []]]);
    expect(teamResult(s)).toBe(null);
    expect(clockOf(s)).toBe(null);
    const t = act(s, { type: 'newGame' });
    expect(t).toMatchObject({ drawer: 1, game: 1, n: 0 });
    expect(inkFor(t)).toEqual({ key: '1.0', seat: null });
  });

  it('two play as a team: one clock, swapping the pen, counting pictures', () => {
    let s = newGame({ players: 2, minutes: 2, words: 'medium' });
    expect(s.phase).toBe('ready');
    expect(clockOf(s)).toBe(null);                             // the clock waits for them
    s = act(s, { type: 'go' });
    const clock = clockOf(s);
    expect(clock).toMatchObject({ ms: 120000, action: { type: 'tick' } });
    s = act(s, { type: 'choose', seat: 0, choice: 0 });
    const first = s.word;
    s = guess(s, 1, first);
    expect(s).toMatchObject({ phase: 'choose', drawer: 1, n: 1 });      // straight on, the other way round
    expect(clockOf(s).key).toBe(clock.key);                    // …on the same clock
    expect(rotate(viewFor(s, 1), 1).history).toEqual([{ key: '0.0', word: first, drawer: 1, by: [0] }]);

    // Either may pass, but a second tap doesn't pass the next one too
    s = act(s, { type: 'choose', seat: 1, choice: 2 });
    s = act(act(s, { type: 'skip', seat: 0, n: 1 }), { type: 'skip', seat: 0, n: 1 });
    expect(s).toMatchObject({ phase: 'choose', drawer: 0, n: 2 });
    s = act(s, { type: 'choose', seat: 0, choice: 0 });
    s = act(s, clock.action);
    expect(s).toMatchObject({ phase: 'gameOver' });
    expect(s.history.length).toBe(3);
    expect(gotCount(s)).toBe(1);
    expect(teamResult(s)).toEqual({ score: 1, durationS: 120, difficulty: 'medium-2' });
    expect(clockOf(s)).toBe(null);
    expect(act(s, { type: 'newGame' })).toMatchObject({ phase: 'ready', drawer: 1, minutes: 2, history: [], game: 1 });
  });

  it('gives a team a letter for every three wrong guesses, twice at most', () => {
    let s = { ...act(act(newGame({ players: 2 }), { type: 'go' }), { type: 'choose', seat: 0, choice: 1 }), word: 'elephant' };
    const letters = Array.from({ length: 12 }, () => { s = guess(s, 1, 'zebra'); return s.letters.length; });
    expect(letters).toEqual([0, 0, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2]);
  });

  it('always has fresh words, however long you play', () => {
    let s = act(newGame({ players: 2 }), { type: 'go' }), before = [];
    for (let i = 0; i < 100; i++) {
      expect(s.options.some(w => before.includes(w))).toBe(false);
      before = [...before, ...s.options].slice(-60);
      s = act(s, { type: 'skip', seat: 0 });
    }
  });

  it('gives away letters, but never the last two', () => {
    expect(patternOf('bow and arrow', [0, 4])).toEqual([...'b__ a__ _____']);
    let s = drawing(3, 'cat');
    s = act(act(s, { type: 'tick' }), { type: 'tick' });
    expect(s.letters.length).toBe(1);
  });

  it('only the artist draws, only while drawing; and seats turn round', () => {
    const s = act(act(drawing(), { type: 'skip', seat: 0 }), { type: 'next' });
    expect(s).toMatchObject({ drawer: 1, phase: 'choose' });
    expect(inkFor(s)).toEqual({ key: '0.1', seat: null });
    expect(inkFor(act(s, { type: 'choose', seat: 1, choice: 0 })).seat).toBe(1);
    expect(() => act(s, { type: 'choose', seat: 0, choice: 0 })).toThrow('not your turn');
    expect(rotate(viewFor(s, 1), 1).drawer).toBe(0);
  });

  it('checks ink before passing it on', () => {
    expect(readOp({ t: 's', id: 1, c: 3, w: 1, p: [1, 2], extra: 'x' })).toEqual({ t: 's', id: 1, c: 3, w: 1, p: [1, 2] });
    for (const bad of [null, {}, { t: 's', id: 1, c: 99, w: 1, p: [1, 2] }, { t: 'm', id: 1, p: [1] }, { t: 'm', id: 1, p: [1, 2000] }, { t: 'm', id: 1, p: [1.5, 2] }, { t: 'm', id: 1, p: 'x' }, { t: 'm', id: 1, p: Array(602).fill(1) }]) expect(readOp(bad)).toBe(null);
    const strokes = [];
    applyOp(strokes, { t: 's', id: 1, c: 0, w: 0, p: [1, 1] });
    applyOp(strokes, { t: 'm', id: 1, p: [2, 2] });
    expect(applyOp(strokes, { t: 'm', id: 7, p: [9, 9] })).toBe(false);      // its start never came
    applyOp(strokes, { t: 's', id: 2, c: 0, w: 0, p: [5, 5] });
    applyOp(strokes, { t: 'u' });
    expect(strokes).toEqual([{ id: 1, c: 0, w: 0, p: [1, 1, 2, 2] }]);
    applyOp(strokes, { t: 'c' });
    expect(strokes).toEqual([]);
  });
});
