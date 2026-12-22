import { describe, it, expect } from 'vitest';
import { newGame, act, robotAction, rankColumns, suggest, landing, rotate, colourOf, COLS, ROWS } from './fourRowEngine';

/** Drops discs in these columns, turn and turn about. */
const play = (cols, s = newGame()) => [...cols].reduce((g, c) => act(g, { type: 'drop', seat: g.turn, col: Number(c) }), s);

describe('Four in a Row', () => {
  it('drops discs to the lowest space, and turns them away from a full column', () => {
    const s = play('33');
    expect(s.board[5 * COLS + 3]).toBe(0);
    expect(s.board[4 * COLS + 3]).toBe(1);
    expect(s.turn).toBe(0);
    const full = play('333333');
    expect(landing(full.board, 3)).toBe(-1);
    expect(() => play('3', full)).toThrow('column is full');
    expect(() => act(s, { type: 'drop', seat: 1, col: 0 })).toThrow('not your turn');
    expect(() => act(s, { type: 'drop', seat: 0, col: 9 })).toThrow('Pick a column');
  });

  it('wins across, up and both ways diagonally', () => {
    for (const moves of ['0011223', '0101010', '01122323303', '65544343363']) {
      const s = play(moves);
      expect(s).toMatchObject({ phase: 'gameOver', winner: 0, wins: [1, 0] });
      expect(s.line.length).toBe(4);
    }
    expect(() => play('4', play('0011223'))).toThrow('over');
  });

  it('does not join a line round the edge of the board', () => {
    // Bottom row 4, 5, 6 and the next row's 0 are side by side in the list, but not on the board
    const s = newGame();
    s.board[4 * COLS + 4] = s.board[4 * COLS + 5] = s.board[4 * COLS + 6] = 0;
    s.board[5 * COLS + 1] = 1;
    expect(play('0', s).phase).toBe('playing');
  });

  it('is a draw when the board fills up, and the other player starts the next game', () => {
    // Columns filled in pairs of colours so nobody gets four
    const s = newGame();
    s.board = Array.from({ length: ROWS * COLS }, (_, i) => (Math.floor((i % COLS) / 2) + Math.floor(i / COLS)) % 2);
    s.board[0] = null;
    const t = play('0', s);
    expect(t).toMatchObject({ phase: 'gameOver', winner: null, draws: 1 });
    expect(act(t, { type: 'newGame' })).toMatchObject({ first: 1, turn: 1, phase: 'playing', draws: 1 });
  });

  it('suggests a win, then a block', () => {
    expect(suggest(play('001122'), 0)).toMatchObject({ col: 3, reason: expect.stringContaining('wins') });
    expect(suggest(play('60516'), 1).reason).not.toContain('blocks');
    expect(suggest(play('00112'), 1)).toMatchObject({ col: 3, reason: expect.stringContaining('blocks') });
  });

  it('robots take a win and stop one, and move quickly', () => {
    for (const level of ['medium', 'hard']) {
      expect(robotAction(play('001122'), 0, level).col).toBe(3);
      expect(robotAction(play('00112'), 1, level).col).toBe(3);
    }
    const t = Date.now();
    rankColumns(play('3324'), 0, 'hard');
    expect(Date.now() - t).toBeLessThan(1500);
  });

  it('turns round for the other player', () => {
    const s = play('01234');
    const v = rotate(s, 1);
    expect(v.turn).toBe(1 - s.turn);
    expect(v.board[5 * COLS]).toBe(1);
    expect(colourOf(v, 1)).toBe(colourOf(s, 0));
    expect(rotate(v, 1)).toEqual(s);
  });

  const match = levels => {
    let s = newGame();
    while (s.phase === 'playing') s = act(s, robotAction(s, s.turn, levels[s.turn]));
    return s.winner;
  };
  const wins = (a, b, games) => {
    let n = 0;
    for (let i = 0; i < games; i++) if (match(i % 2 ? [a, b] : [b, a]) === (i % 2 ? 0 : 1)) n++;
    return n;
  };
  it('medium beats easy', () => { expect(wins('medium', 'easy', 40)).toBeGreaterThan(30); });
  it('hard beats medium', () => { expect(wins('hard', 'medium', 10)).toBeGreaterThanOrEqual(5); }, 60000);
});
