import { describe, it, expect } from 'vitest';
import { PUZZLES } from './puzzles';
import {
  MAX_MISTAKES, MAX_WORD, newGame, guess, outcome, mistakesIn, scoreFor, describeScore, squaresFor, dailyIndex, draftProblem, encodePuzzle, decodePuzzle, tidy,
} from './groupsLogic';

const P = PUZZLES[0], words = n => P[n].words;
const mixed = k => [P[0].words[k], P[1].words[k], P[2].words[k], P[3].words[k]];

describe('Word Groups', () => {
  it('has whole puzzles: four named groups, sixteen different words that fit their tiles', () => {
    expect(PUZZLES.length).toBeGreaterThanOrEqual(50);
    for (const puzzle of PUZZLES) {
      const all = puzzle.flatMap(g => g.words), label = all.join();
      expect(puzzle.length, label).toBe(4);
      expect(puzzle.every(g => g.name && g.words.length === 4), label).toBe(true);
      expect(new Set(all).size, label).toBe(16);
      expect(all.every(w => w === w.toUpperCase() && w.length <= MAX_WORD), label).toBe(true);
    }
    expect(new Set(PUZZLES.map(p => p.flatMap(g => g.words).sort().join())).size).toBe(PUZZLES.length);
  });

  it('is the same for everyone each day, and goes through them all', () => {
    const days = PUZZLES.map((_, i) => new Date(Date.UTC(2026, 11, 22 + i)).toISOString().slice(0, 10));
    expect(new Set(days.map(dailyIndex)).size).toBe(PUZZLES.length);
    expect(newGame(P, days[0]).order).toEqual(newGame(P, days[0]).order);
    expect([...newGame(P).order].sort()).toEqual(P.flatMap(g => g.words).sort());
  });

  it('finds groups, whatever order the words are in', () => {
    let g = newGame(P);
    for (const n of [2, 0, 3, 1]) {
      const r = guess(g, [...words(n)].reverse());
      expect(r.result).toBe('right');
      g = r.game;
    }
    expect(g).toMatchObject({ found: [2, 0, 3, 1], order: [] });
    expect([outcome(g), scoreFor(g), describeScore(scoreFor(g))]).toEqual(['won', 1000, 'Perfect!']);
    expect(squaresFor(g).split('\n')[0]).toBe('🟦🟦🟦🟦');
  });

  it('says when you\'re one away, and doesn\'t charge for the same guess twice', () => {
    const close = [...words(0).slice(0, 3), words(1)[0]];
    const a = guess(newGame(P), close);
    expect(a.result).toBe('close');
    const b = guess(a.game, [...close].reverse());
    expect(b.result).toBe('again');
    expect(mistakesIn(b.game)).toBe(1);
    expect(guess(b.game, mixed(0)).result).toBe('wrong');
    expect(guess(b.game, words(0).slice(0, 3)).result).toBe(null);
  });

  it('ends after four mistakes', () => {
    let g = guess(newGame(P), words(0)).game;
    for (let k = 0; k < MAX_MISTAKES; k++) {
      expect(outcome(g)).toBe(null);
      g = guess(g, [words(1)[k], words(1)[(k + 1) % 4], words(2)[k], words(3)[k]]).game;
    }
    expect([outcome(g), scoreFor(g), describeScore(scoreFor(g))]).toEqual(['lost', 50, '1 of 4']);
    expect(guess(g, words(1)).game).toBe(g);
    expect(describeScore(400)).toBe('3 mistakes');
  });

  it('checks a puzzle you\'ve made, and sends it in a link', () => {
    const draft = P.map(g => ({ name: ` ${g.name} `, words: g.words.map(w => w.toLowerCase()) }));
    expect(draftProblem(draft)).toBe(null);
    expect(draftProblem(draft.map((g, i) => (i ? g : { ...g, name: ' ' })))).toMatch(/in common/);
    expect(draftProblem(draft.map((g, i) => (i ? g : { ...g, words: ['pig', 'pig', 'a', 'b'] })))).toMatch(/twice/);
    expect(draftProblem(draft.map((g, i) => (i ? g : { ...g, words: ['', 'pig', 'a', 'b'] })))).toMatch(/sixteen/);
    const mine = tidy([{ name: 'Café “regulars” 🎉', words: ['zoë', 'josé', 'c', 'd'] }, ...draft.slice(1)]);
    const text = encodePuzzle(mine);
    expect(text).toMatch(/^[\w-]+$/);
    expect(decodePuzzle(text)).toEqual(mine);
    for (const bad of ['', 'nonsense', text.slice(0, 40), btoa('[1,2,3,4]'), btoa('null')]) expect(decodePuzzle(bad)).toBe(null);
  });
});
