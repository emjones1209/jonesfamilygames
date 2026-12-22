import { describe, it, expect } from 'vitest';
import { ANSWERS } from './dailyWords';
import { mark, keyMarks, guessProblem, isWord, outcome, wordForDay, extraWord, scoreFor, guessesFrom } from './dailyWordLogic';

const short = (g, a) => mark(g, a).map(m => m[0]).join('');

describe('Daily Word', () => {
  it('marks letters, counting repeats properly', () => {
    expect(short('crane', 'crane')).toBe('hhhhh');
    expect(short('react', 'crane')).toBe('nnhnm');
    expect(short('sleep', 'eagle')).toBe('mnnnm');      // both of sleep's Es are in eagle
    expect(short('eerie', 'eagle')).toBe('hmmmh');      // …but not a third
    expect(short('allow', 'label')).toBe('nnnmm');
    expect(short('llama', 'label')).toBe('hnnmm');
  });

  it('remembers the best mark for each key', () => {
    expect(keyMarks(['react', 'crane'], 'crane')).toEqual({ r: 'hit', e: 'hit', a: 'hit', c: 'hit', t: 'miss', n: 'hit' });
  });

  it('checks guesses', () => {
    expect(guessProblem('cat', [])).toMatch(/enough/);
    expect(guessProblem('zzzzz', [])).toMatch(/ZZZZZ/);
    expect(guessProblem('crane', ['crane'])).toMatch(/tried/);
    expect(guessProblem('crane', [])).toBe(null);
  });

  it('knows when it is over, and what it was worth', () => {
    expect(outcome([], 'crane')).toBe(null);
    expect(outcome(['react', 'crane'], 'crane')).toBe('won');
    const lost = ['react', 'trace', 'stone', 'bread', 'cloud', 'plant'];
    expect(outcome(lost, 'crane')).toBe('lost');
    expect(scoreFor(lost, 'crane')).toBe(0);
    expect(guessesFrom(0)).toBe(null);
    for (let n = 1; n <= 6; n++) expect(guessesFrom(scoreFor([...lost.slice(0, n - 1), 'crane'], 'crane'))).toBe(n);
  });

  it('has only good answers, each of which can be guessed', () => {
    expect(ANSWERS.length).toBeGreaterThan(1000);
    expect(new Set(ANSWERS).size).toBe(ANSWERS.length);
    expect(ANSWERS.filter(w => !isWord(w))).toEqual([]);
  });

  it('gives a different word every day until they have all been used', () => {
    const days = Array.from({ length: ANSWERS.length }, (_, i) => new Date(Date.UTC(2026, 11, 21 + i)).toISOString().slice(0, 10));
    expect(new Set(days.map(wordForDay)).size).toBe(ANSWERS.length);
    expect(extraWord('2026-12-21', () => 0.9999)).toBeTruthy();
  });
});
