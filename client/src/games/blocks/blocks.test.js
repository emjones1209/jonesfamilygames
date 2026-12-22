import { describe, it, expect } from 'vitest';
import { SIZE, SHAPE_COUNT, shapeOf, fitAt, placesFor, drop, deal, newGame, place, pointsFor } from './blocksLogic';

const empty = () => Array(SIZE * SIZE).fill(null);
const find = (rows, cols, squares) => Array.from({ length: SHAPE_COUNT }, (_, i) => i).find(i => shapeOf(i).rows === rows && shapeOf(i).cols === cols && shapeOf(i).cells.length === squares);
const ONE = find(1, 1, 1), BIG = find(3, 3, 9), FIVE = find(1, 5, 5);

describe('Block Puzzle', () => {
  it('keeps shapes on the board and off each other', () => {
    expect(fitAt(empty(), BIG, 7, 7).length).toBe(9);
    expect(fitAt(empty(), BIG, 8, 7)).toBe(null);
    expect(fitAt(empty(), BIG, -1, 0)).toBe(null);
    expect(placesFor(empty(), BIG).length).toBe(64);
    const { board } = drop(empty(), ONE, 4, 4);
    expect(fitAt(board, BIG, 3, 3)).toBe(null);
    expect(new Set(Array.from({ length: SHAPE_COUNT }, (_, i) => JSON.stringify(shapeOf(i).cells))).size).toBe(SHAPE_COUNT);
  });

  it('clears full rows and columns, both at once', () => {
    let b = drop(empty(), FIVE, 0, 0).board;
    const row = drop(b, FIVE, 0, 5);
    expect(row).toMatchObject({ lines: 1 });
    expect(row.board.every(x => x === null)).toBe(true);
    b = empty();
    for (let i = 1; i < SIZE; i++) { b[i] = 0; b[i * SIZE] = 0; }
    b[55] = 0;
    const both = drop(b, ONE, 0, 0);
    expect(both.lines).toBe(2);
    expect(both.cleared.length).toBe(19);
    expect(both.board.filter(x => x !== null).length).toBe(1);
    expect(pointsFor(1, 2)).toBeGreaterThan(2 * pointsFor(1, 1));
  });

  it('deals again only when all three are used', () => {
    let g = { ...newGame(), tray: [ONE, ONE, ONE] };
    g = place(g, 1, 0, 0);
    expect(g.tray).toEqual([ONE, null, ONE]);
    expect(place(g, 1, 5, 5)).toBe(g);
    expect(place(g, 0, 0, 0)).toBe(g);
    g = place(place(g, 0, 0, 1), 2, 0, 2);
    expect(g.tray.every(x => x !== null)).toBe(true);
    expect(g.score).toBe(3);
  });

  it('ends when nothing left will fit', () => {
    // A checkerboard with one bigger gap: only single squares fit
    const board = empty().map((_, i) => ((Math.floor(i / SIZE) + i) % 2 ? 0 : null));
    const g = { ...newGame(), board, tray: [ONE, BIG, BIG] };
    expect(place(g, 0, 0, 0).over).toBe(true);
    expect(place({ ...g, tray: [ONE, ONE, BIG] }, 0, 0, 0).over).toBe(false);
  });

  it('plays on for a good while, even with careless play, and always ends or keeps going cleanly', () => {
    const scores = [];
    for (let i = 0; i < 15; i++) {
      let g = newGame(), n = 0;
      while (!g.over && n++ < 400) {
        const k = g.tray.findIndex(id => id !== null && placesFor(g.board, id).length);
        const spots = placesFor(g.board, g.tray[k]);
        const next = place(g, k, ...spots[0]);
        expect(next.score).toBeGreaterThan(g.score);
        g = next;
      }
      scores.push(g.score);
    }
    expect(scores.sort((a, b) => a - b)[7]).toBeGreaterThan(80);
  });

  it('deals quickly, even on a crowded board', () => {
    const board = empty().map((_, i) => (i % 3 ? 0 : null));
    const t = Date.now();
    for (let i = 0; i < 20; i++) expect(deal(board).length).toBe(3);
    expect(Date.now() - t).toBeLessThan(2000);
  });
});
