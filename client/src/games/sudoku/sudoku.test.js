import { describe, it, expect } from 'vitest';
import {
  DIFFICULTIES, PEERS, solve, grade, hint, makePuzzle, dailyPuzzle, clashes, scoreFor,
} from './sudokuLogic';

const parse = text => [...text].map(Number);
// A well-known puzzle and its answer
const PUZZLE = parse('530070000600195000098000060800060003400803001700020006060000280000419005000080079');
const ANSWER = parse('534678912672195348198342567859761423426853791713924856961537284287419635345286179');

describe('Sudoku', () => {
  it('knows which cells see each other', () => {
    expect(PEERS.every(p => p.length === 20)).toBe(true);
  });

  it('solves a puzzle, and tells one answer from many or none', () => {
    expect(solve(PUZZLE).solution).toEqual(ANSWER);
    expect(solve(PUZZLE).count).toBe(1);
    expect(solve(Array(81).fill(0)).count).toBe(2);
    expect(solve([5, 5, ...Array(79).fill(0)]).count).toBe(0);
  });

  it('spots clashes', () => {
    const g = [...PUZZLE];
    g[2] = 5;
    expect([...clashes(g)]).toEqual([0, 2]);
    expect(clashes(ANSWER).size).toBe(0);
  });

  for (const difficulty of Object.keys(DIFFICULTIES)) {
    it(`makes ${difficulty} puzzles with one answer and the right grade, and hints that solve them`, () => {
      const { min, max } = DIFFICULTIES[difficulty];
      for (let seed = 1; seed <= 6; seed++) {
        const { givens, solution, level } = makePuzzle(difficulty, seed);
        expect(solve(givens)).toEqual({ count: 1, solution });
        expect(level).toBeGreaterThanOrEqual(min);
        expect(level).toBeLessThanOrEqual(max);
        expect(grade(givens)).toBe(level);
        // Following the hints fills in the whole answer, each with a reason
        const g = [...givens];
        for (let h = hint(g, solution); h; h = hint(g, solution)) {
          expect(h.digit).toBe(solution[h.cell]);
          expect(h.reasons.length).toBeGreaterThan(0);
          expect(h.reasons[0]).not.toMatch(/^This one is/);      // (never "just because")
          g[h.cell] = h.digit;
        }
        expect(g).toEqual(solution);
      }
    });
  }

  it('points out a mistake before anything else', () => {
    const g = [...PUZZLE];
    g[2] = 1;
    expect(hint(g, ANSWER)).toMatchObject({ cell: 2, wrong: true });
    expect(hint(ANSWER, ANSWER)).toBe(null);
  });

  it('gives everyone the same puzzle each day, and a new one the next', () => {
    expect(dailyPuzzle('2026-12-21', 'easy')).toEqual(dailyPuzzle('2026-12-21', 'easy'));
    expect(dailyPuzzle('2026-12-21', 'easy').givens).not.toEqual(dailyPuzzle('2026-12-22', 'easy').givens);
  });

  it('scores quicker and harder games higher, and hints lower', () => {
    expect(scoreFor(300, 'easy')).toBeGreaterThan(scoreFor(900, 'easy'));
    expect(scoreFor(900, 'expert')).toBeGreaterThan(scoreFor(900, 'hard'));
    expect(scoreFor(300, 'easy', 2)).toBeLessThan(scoreFor(300, 'easy'));
    expect(scoreFor(99999, 'easy', 50)).toBeGreaterThan(0);
  });
});
