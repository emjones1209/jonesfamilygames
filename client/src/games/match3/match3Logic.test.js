import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  LEVELS, ROWS, COLS, FLOWERS, loadReached, saveReached, reachedFromScores,
  blastArea, getMatchGroups, processMatches, CHAPTERS, findHint, trySwapBoard,
  comboBlast, isComboSwap, playMove, fullCascade, leftoverBonus, hasValidMove,
  LAYOUTS, layoutObstacles, parseLevelTable,
  SHAPES, VINE_PATTERNS, buildLayout, layoutParts, breakables, levelGoals, levelAcorns, newProgress, addProgress,
  goalsMet, INTRODUCTIONS, initBoard, applyGravity, countAcorns, isFixed, nudgesAcorn, reshuffleBoard,
  ACORN, EMPTY, ACORNS_AT_ONCE,
} from './match3Logic';

describe('Garden Match levels', () => {
  it('are numbered 1, 2, 3, … in order', () => {
    LEVELS.forEach((lv, i) => expect(lv.id).toBe(i + 1));
  });

  it('have sensible goals, and blockers on the board with no repeats', () => {
    for (const lv of LEVELS) {
      expect(lv.moves).toBeGreaterThan(0);
      expect(lv.target.value).toBeGreaterThan(0);
      const spots = (lv.obstacles ?? []).map(({ row, col }) => {
        expect(row).toBeGreaterThanOrEqual(0); expect(row).toBeLessThan(ROWS);
        expect(col).toBeGreaterThanOrEqual(0); expect(col).toBeLessThan(COLS);
        return `${row},${col}`;
      });
      expect(new Set(spots).size).toBe(spots.length);
      for (const g of levelGoals(lv)) {
        if (g.type === 'clear') expect(g.value).toBe(breakables(lv));
        if (g.type === 'collect') expect(FLOWERS[g.flowerType]).toBeDefined();
      }
    }
  });

  it('leave room for flowers: holes, blockers and vines never fill the garden', () => {
    for (const lv of LEVELS) {
      const taken = new Set([...(lv.obstacles ?? []), ...(lv.holes ?? []), ...(lv.vines ?? [])].map(({ row, col }) => `${row},${col}`));
      expect(ROWS * COLS - taken.size, `level ${lv.id}`).toBeGreaterThanOrEqual(28);
    }
  });

  it('bring in each new thing on the level its "new!" card is shown, and not before', () => {
    const first = has => LEVELS.find(has)?.id;
    expect(first(lv => lv.obstacles?.some(o => o.hp === 2))).toBe(450);
    expect(first(lv => lv.holes)).toBe(461);
    expect(first(lv => lv.target2)).toBe(481);
    expect(first(lv => levelAcorns(lv) > 0)).toBe(501);
    expect(first(lv => lv.vines)).toBe(541);
    expect(Object.keys(INTRODUCTIONS).map(Number)).toEqual([450, 461, 481, 501, 541]);
  });

  it('can all be set up and played a move', () => {
    for (const lv of LEVELS.filter(l => l.id >= 450)) {
      let b = initBoard(lv);
      if (!hasValidMove(b)) b = reshuffleBoard(b);
      expect(countAcorns(b)).toBe(Math.min(ACORNS_AT_ONCE, levelAcorns(lv)));
      const h = findHint(b, levelGoals(lv));
      expect(h, `level ${lv.id}`).not.toBeNull();
      expect(playMove(b, h.r1, h.c1, h.r2, h.c2, -1, levelAcorns(lv) - countAcorns(b))).not.toBeNull();
    }
  });

  it('ask for a little more each time among the score levels of a chapter', () => {
    // Each chapter starts a little easier than the last ended
    const chapter = id => CHAPTERS.findIndex(ch => id >= ch.from && id <= ch.to);
    const score = LEVELS.filter(lv => lv.target.type === 'score');
    for (let i = 1; i < score.length; i++) {
      if (chapter(score[i].id) !== chapter(score[i - 1].id)) continue;
      expect(score[i].target.value).toBeGreaterThanOrEqual(score[i - 1].target.value);
    }
  });

  it('go up to level 1000, every one in exactly one chapter', () => {
    expect(LEVELS).toHaveLength(1000);
    let next = 1;
    for (const ch of CHAPTERS) { expect(ch.from).toBe(next); next = ch.to + 1; }
    expect(next).toBe(LEVELS.length + 1);
  });
});

describe('Garden Match layouts', () => {
  it('are pictures of the 7×7 board with at least one blocker', () => {
    for (const [name, rows] of Object.entries(LAYOUTS)) {
      expect(rows, name).toHaveLength(ROWS);
      rows.forEach(line => expect(line, name).toMatch(new RegExp(`^[.#]{${COLS}}$`)));
      expect(layoutObstacles(name).length, name).toBeGreaterThan(0);
    }
  });

  it('turn into blocker squares, and a level table into levels', () => {
    expect(layoutObstacles('corners')).toEqual([
      { row: 0, col: 0 }, { row: 0, col: 6 }, { row: 3, col: 3 }, { row: 6, col: 0 }, { row: 6, col: 6 },
    ]);
    expect(parseLevelTable(`
      7 score:900     20 corners
      8 collect:12:3  21 corners
      9 clear         9 corners
    `)).toEqual([
      { id: 7, target: { type: 'score', value: 900 }, moves: 20, obstacles: layoutObstacles('corners') },
      { id: 8, target: { type: 'collect', value: 12, flowerType: 3 }, moves: 21, obstacles: layoutObstacles('corners') },
      { id: 9, target: { type: 'clear', value: 5 }, moves: 9, obstacles: layoutObstacles('corners') },
    ]);
    expect(() => layoutObstacles('nope')).toThrow();
  });

  it('shapes and vine patterns are pictures of the 7×7 board too', () => {
    for (const [set, ch] of [[SHAPES, '_'], [VINE_PATTERNS, 'v']]) {
      for (const [name, rows] of Object.entries(set)) {
        expect(rows, name).toHaveLength(ROWS);
        rows.forEach(line => expect(line, name).toMatch(new RegExp(`^[.${ch}]{${COLS}}$`)));
      }
    }
  });

  it('build up from a layout, stones, a shape and vines', () => {
    expect(buildLayout('corners+stone')[0]).toBe('@.....@');
    expect(buildLayout('corners+somestone').join('').replace(/[^#@]/g, '')).toBe('@#@#@');
    // Holes win over blockers; vines only go on flowers
    expect(buildLayout('corners+cutCorners')[0]).toBe('__...__');
    expect(buildLayout('wall+vineRow')[3]).toBe('###.###');
    expect(buildLayout('corners+vineCorners')[1]).toBe('.v...v.');
    const parts = layoutParts('corners+stone+pond+vineCorners');
    expect(parts.obstacles).toEqual([{ row: 0, col: 0, hp: 2 }, { row: 0, col: 6, hp: 2 }, { row: 6, col: 0, hp: 2 }, { row: 6, col: 6, hp: 2 }]);
    expect(parts.holes).toHaveLength(5);
    expect(parts.vines).toHaveLength(4);
    expect(() => buildLayout('corners+nope')).toThrow();
  });

  it('read two goals, acorns, and clear counting vines too', () => {
    const [a, b] = parseLevelTable(`
      600 acorns:4+collect:12:3  30 corners+pond
      601 collect:15:0+clear     25 corners+stone+vineCorners
    `);
    expect(a.target).toEqual({ type: 'acorns', value: 4 });
    expect(a.target2).toEqual({ type: 'collect', value: 12, flowerType: 3 });
    expect(a.holes).toHaveLength(5);
    expect(levelAcorns(a)).toBe(4);
    expect(b.target2).toEqual({ type: 'clear', value: 9 });   // 5 stones and 4 vines
    expect(levelGoals(b)).toHaveLength(2);
  });
});

describe('Garden Match stones, holes, vines and acorns', () => {
  let id = 0;
  // A board with no matches, as in the other tests
  const board = () => Array.from({ length: ROWS }, (_, r) =>
    Array.from({ length: COLS }, (_, c) => ({ id: ++id, type: (r * 2 + c) % 3 + (r % 2) * 3, special: null, isBlocker: false })));
  const matchBottom = b => { for (let c = 0; c < 3; c++) b[6][c] = { ...b[6][c], type: 5 }; };

  it('a stone cracks into dirt on the first match next to it, and breaks on the second', () => {
    const b = board();
    matchBottom(b);
    b[5][1] = { ...b[5][1], type: -1, isBlocker: true, hp: 2 };
    // An L of 💐 down column 0 and along the bottom: two of its squares sit
    // next to the stone, but it only takes one hit a match
    b[4][0] = { ...b[4][0], type: 5 }; b[5][0] = { ...b[5][0], type: 5 };
    const first = processMatches(b, getMatchGroups(b));
    expect(first.board[5][1]).toMatchObject({ isBlocker: true, hp: 1 });
    expect(first.blockersRemoved).toBe(0);
    expect(first.hits).toBe(1);
    const again = first.board.map(row => row.map(cl => ({ ...cl })));
    for (let c = 0; c < 3; c++) again[6][c] = { ...board()[6][c], type: 5 };
    const second = processMatches(again, getMatchGroups(again));
    expect(second.board[5][1].isBlocker).toBe(false);
    expect(second.blockersRemoved).toBe(1);
  });

  it('holes never break, and flowers fall straight past them', () => {
    const b = board();
    matchBottom(b);
    b[5][0] = { ...b[5][0], type: -1, isBlocker: true, hole: true };
    const res = processMatches(b, getMatchGroups(b));
    expect(res.board[5][0]).toMatchObject({ hole: true, isBlocker: true });
    expect(res.blockersRemoved).toBe(0);
    const above = b[4][0].id;
    expect(applyGravity(res.board)[6][0].id).toBe(above);
  });

  it('a flower held by a vine can\'t be swapped, but a match cuts it free', () => {
    const b = board();
    matchBottom(b);
    b[6][1] = { ...b[6][1], vine: true };
    expect(isFixed(b[6][1])).toBe(true);
    const res = processMatches(b, getMatchGroups(b));
    expect(res.board[6][1]).toMatchObject({ type: 5, vine: false });   // freed, still there
    expect(res.blockersRemoved).toBe(1);
    expect(res.flowers[5]).toBe(2);
  });

  it('a flower held by a vine stays put while the others fall past it', () => {
    const b = board();
    b[5][1] = { ...b[5][1], vine: true };
    b[6][1] = { ...b[6][1], type: EMPTY };
    const after = applyGravity(b);
    expect(after[5][1].id).toBe(b[5][1].id);
    expect(after[6][1].id).toBe(b[4][1].id);
  });

  it('a hint never moves a flower held by a vine', () => {
    const b = board();
    // 🌼 at (6,0), (6,1) and (5,2): swapping (5,2) down would make three…
    b[6][0] = { ...b[6][0], type: 3 }; b[6][1] = { ...b[6][1], type: 3 }; b[5][2] = { ...b[5][2], type: 3 };
    expect(findHint(b)).toEqual({ r1: 5, c1: 2, r2: 6, c2: 2 });
    // …but not while a vine holds it
    b[5][2] = { ...b[5][2], vine: true };
    expect(findHint(b)).toBeNull();
  });

  it('acorns can\'t be matched or blasted, and are collected at the bottom', () => {
    const b = board();
    b[3][3] = { ...b[3][3], type: ACORN };
    expect(blastArea(b, 3, 0, 'row')).not.toContain('3,3');
    // Nudge it down a square at a time: always a move, and at the bottom it's collected
    expect(nudgesAcorn(b, 3, 3, 4, 3)).toBe(true);
    expect(nudgesAcorn(b, 3, 3, 2, 3)).toBe(false);
    let cur = b, got = 0;
    for (let r = 3; r < 6; r++) {
      const res = playMove(cur, r, 3, r + 1, 3, -1, 0);
      expect(res).not.toBeNull();
      got += res.totalAcorns;
      cur = res.board;
    }
    expect(got).toBe(1);
    expect(countAcorns(cur)).toBe(0);
  });

  it('acorns drop in, a few at a time, until all have come', () => {
    const lv = { id: 1, target: { type: 'acorns', value: 5 }, moves: 30, obstacles: [] };
    const b = initBoard(lv);
    expect(countAcorns(b)).toBe(ACORNS_AT_ONCE);
    // Bring one down: another drops in
    const [r, c] = b.flatMap((row, r) => row.map((cl, c) => [r, c])).find(([r, c]) => b[r][c].type === ACORN);
    let cur = b.map(row => row.map(cl => ({ ...cl })));
    cur[6][c] = { ...cur[r][c] }; cur[r][c] = { ...cur[6][c], type: 0, id: -5 };
    const res = fullCascade(cur, -1, null, 3);
    expect(res.totalAcorns).toBeGreaterThanOrEqual(1);
    expect(res.acornsToCome).toBe(3 - res.totalAcorns);
    expect(countAcorns(res.board)).toBe(ACORNS_AT_ONCE);
  });

  it('need every goal met when there are two', () => {
    const lv = { id: 1, target: { type: 'collect', value: 3, flowerType: 0 }, target2: { type: 'clear', value: 2 } };
    let p = newProgress();
    p = addProgress(p, { totalScore: 100, totalFlowers: [3, 0, 0, 0, 0, 0], totalBlockers: 1, totalAcorns: 0 });
    expect(goalsMet(lv, p)).toBe(false);
    p = addProgress(p, { totalBlockers: 1 });
    expect(goalsMet(lv, p)).toBe(true);
  });
});

describe('Garden Match progress', () => {
  let store;
  beforeEach(() => {
    store = new Map();
    globalThis.localStorage = {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    };
  });
  afterEach(() => { delete globalThis.localStorage; });

  it('starts at level 1 with nothing saved', () => {
    expect(loadReached({ id: 7 })).toBe(1);
  });

  it('remembers the furthest level, separately for each player', () => {
    saveReached({ id: 7 }, 6);
    expect(loadReached({ id: 7 })).toBe(6);
    expect(loadReached({ id: 8 })).toBe(1);
  });

  it('keeps saved values to real levels (or one past the last, meaning all done)', () => {
    saveReached({ id: 1 }, 99999);
    expect(loadReached({ id: 1 })).toBe(LEVELS.length + 1);
    store.set('match3:progress:1', 'not json');
    expect(loadReached({ id: 1 })).toBe(1);
  });

  it('works without storage (private mode)', () => {
    delete globalThis.localStorage;
    expect(() => saveReached({ id: 1 }, 3)).not.toThrow();
    expect(loadReached({ id: 1 })).toBe(1);
  });

  it('works out the level after the highest win from saved scores', () => {
    expect(reachedFromScores([])).toBe(1);
    expect(reachedFromScores([
      { metadata: { level: 3 } },
      { metadata: '{"level":5}' },     // SQLite hands metadata back as text
      { metadata: {} },                // scores saved before levels were recorded
      { metadata: 'garbage' },
    ])).toBe(6);
    expect(reachedFromScores([{ metadata: { level: LEVELS.length } }])).toBe(LEVELS.length + 1);
  });
});

describe('Garden Match special tiles', () => {
  // A board with no matches: flower types cycle so no three line up
  let id = 0;
  const board = () => Array.from({ length: ROWS }, (_, r) =>
    Array.from({ length: COLS }, (_, c) => ({ id: ++id, type: (r * 2 + c) % 3 + (r % 2) * 3, special: null, isBlocker: false })));

  it('blast bigger the harder the match: star 7, sun 9, rainbow 13 squares', () => {
    const b = board();
    expect(blastArea(b, 3, 3, 'row')).toHaveLength(7);
    expect(blastArea(b, 3, 3, 'area')).toHaveLength(9);
    const cross = blastArea(b, 3, 3, 'cross');
    expect(cross).toHaveLength(13);
    expect(new Set(cross).size).toBe(13);
  });

  it('never blast blockers', () => {
    const b = board();
    b[3][0] = { ...b[3][0], type: -1, isBlocker: true };
    expect(blastArea(b, 3, 3, 'cross')).not.toContain('3,0');
  });

  it('a match of 4 across makes a column star, a match of 5 makes a rainbow', () => {
    for (const [len, kind] of [[4, 'col'], [5, 'cross']]) {
      const b = board();
      expect(getMatchGroups(b)).toHaveLength(0);
      for (let c = 0; c < len; c++) b[6][c] = { ...b[6][c], type: 5 };
      const groups = getMatchGroups(b);
      expect(groups).toHaveLength(1);
      const made = processMatches(b, groups).board[6].filter(cl => cl.special);
      expect(made.map(cl => cl.special)).toEqual([kind]);
    }
  });
});

describe('Garden Match stars, combos and bonuses', () => {
  let id = 0;
  const board = () => Array.from({ length: ROWS }, (_, r) =>
    Array.from({ length: COLS }, (_, c) => ({ id: ++id, type: (r * 2 + c) % 3 + (r % 2) * 3, special: null, isBlocker: false })));
  const special = (b, r, c, kind) => { b[r][c] = { ...b[r][c], special: kind }; };
  const cleared = res => res.board.flat().filter(cl => !cl.isBlocker && cl.type < 0).length;

  it('a match of 4 up-and-down makes a row star; a column star clears its column', () => {
    const b = board();
    for (let r = 0; r < 4; r++) b[r][6] = { ...b[r][6], type: 5 };
    const groups = getMatchGroups(b);
    expect(groups).toHaveLength(1);
    expect(processMatches(b, groups).board.flat().filter(cl => cl.special).map(cl => cl.special)).toEqual(['row']);
    expect(blastArea(b, 2, 4, 'col').sort()).toEqual(Array.from({ length: ROWS }, (_, r) => `${r},4`).sort());
  });

  it('a 3×3 block of one flower makes one sun at most per match, and clears', () => {
    const b = board();
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) b[r][c] = { ...b[r][c], type: 5 };
    const groups = getMatchGroups(b);
    expect(groups).toHaveLength(6);
    const res = processMatches(b, groups);
    const suns = res.board.flat().filter(cl => cl.special === 'area');
    expect(suns.length).toBeGreaterThan(0);
    expect(suns.length).toBeLessThanOrEqual(3);
    expect(cleared(res)).toBe(9 - suns.length);
  });

  it('a special set off by another earns a chain bonus', () => {
    const b = board();
    special(b, 3, 3, 'row');
    const alone = processMatches(b, [], -1, { ignite: ['3,3'] });
    special(b, 3, 5, 'col');   // in the first star's row: it goes off too
    const chain = processMatches(b, [], -1, { ignite: ['3,3'] });
    expect(chain.specials).toBe(2);
    // 6 more flowers from the column, plus the bonus for the 2nd special
    expect(chain.score).toBe(alone.score + 6 * 60 + 200);
    // No bonus when asked not to (the leftover-moves bonus)
    expect(processMatches(b, [], -1, { ignite: ['3,3'], chainBonus: false }).score).toBe(alone.score + 6 * 60);
  });

  it('two specials swapped together are a combo, even with no match', () => {
    const b = board();
    special(b, 3, 3, 'row'); special(b, 3, 4, 'area');
    expect(getMatchGroups(trySwapBoard(b, 3, 3, 3, 4))).toHaveLength(0);
    expect(isComboSwap(b, 3, 3, 3, 4)).toBe(true);
    expect(isComboSwap(b, 3, 3, 2, 3)).toBe(false);
    expect(hasValidMove(b)).toBe(true);
    const res = playMove(b, 3, 3, 3, 4);
    expect(cleared({ board: res.steps[0] })).toBe(33);   // three rows and three columns
    expect(res.totalScore).toBeGreaterThan(0);
    // With no specials, a swap that makes no match does nothing
    expect(playMove(board(), 0, 0, 0, 1)).toBeNull();
  });

  it('combos clear more the bigger the specials', () => {
    const b = board();
    const size = (k1, k2) => comboBlast(b, 3, 3, k1, k2).length;
    expect(size('row', 'col')).toBe(13);          // a row and a column
    expect(size('row', 'area')).toBe(33);         // three rows and three columns
    expect(size('area', 'area')).toBe(25);        // 5×5
    expect(size('cross', 'area')).toBe(37);       // three rows, three columns and 5×5's corners
    expect(size('cross', 'cross')).toBe(ROWS * COLS);
    expect(comboBlast(b, 3, 3, 'area', 'row').sort()).toEqual(comboBlast(b, 3, 3, 'row', 'area').sort());
  });

  it('the swapped specials are used up by the combo, not set off alone', () => {
    const b = board();
    special(b, 0, 0, 'row'); special(b, 0, 1, 'row');
    const res = playMove(b, 0, 0, 0, 1);
    // Star+star clears row 0 and column 1 (13 squares), not just row 0 twice
    expect(cleared({ board: res.steps[0] })).toBe(13);
  });

  it('each new wave of matches in a cascade scores more', () => {
    // Stub the refill so the second wave is known: replace Math.random
    const real = Math.random;
    try {
      const b = board();
      // Wave 1: three 🌷 across the bottom. The three flowers that drop in
      // across the top are all 🌸, a second wave; after that, mixed flowers
      for (let c = 0; c < 3; c++) b[6][c] = { ...b[6][c], type: 4 };
      let calls = 0;
      Math.random = () => (calls++ < 3 ? 0 : ((calls % 5) + 1) / 6 + 0.01);
      const res = fullCascade(b);
      expect(res.steps.length).toBeGreaterThanOrEqual(4);   // at least two waves
      // Wave 1 alone would be 300; the 🌸 wave scores at least 300 × 2
      expect(res.totalScore).toBeGreaterThanOrEqual(300 + 300 * 2);
    } finally { Math.random = real; }
  });

  it('moves left over on a win turn into bonus stars', () => {
    const b = board();
    const none = leftoverBonus(b, 0);
    expect(none.totalScore).toBe(0);
    const bonus = leftoverBonus(b, 3);
    expect(bonus.steps[0].flat().filter(cl => cl.special)).toHaveLength(3);
    expect(bonus.totalScore).toBeGreaterThanOrEqual(3 * 500);
  });
});

describe('Garden Match hints', () => {
  let id = 0;
  // A board where flowers never line up and no swap makes a match
  const stuckBoard = () => Array.from({ length: ROWS }, (_, r) =>
    Array.from({ length: COLS }, (_, c) => ({ id: ++id, type: (r * 2 + c) % 3 + (r % 2) * 3, special: null, isBlocker: false })));
  const set = (b, cells, type) => cells.forEach(([r, c]) => { b[r][c] = { ...b[r][c], type }; });
  // Plant moves: 🌷 (4) along the top makes 3 when (0,2)↔(1,2) swap;
  // 💐 (5) along the bottom makes 3 (or 5) when (5,2)↔(6,2) swap
  const plantTop = b => set(b, [[0, 0], [0, 1]], 4);
  const plantBottom = (b, five) => { set(b, [[6, 0], [6, 1], [5, 2], ...(five ? [[6, 3], [6, 4]] : [])], 5); };
  const swapOf = h => [h.r1, h.c1, h.r2, h.c2];

  it('finds nothing on a board with no moves', () => {
    expect(findHint(stuckBoard())).toBeNull();
  });

  it('suggests the swap that makes a match', () => {
    const b = stuckBoard(); plantBottom(b);
    expect(getMatchGroups(b)).toHaveLength(0);
    const h = findHint(b);
    expect(Math.abs(h.r1 - h.r2) + Math.abs(h.c1 - h.c2)).toBe(1);   // neighbours
    expect(getMatchGroups(trySwapBoard(b, ...swapOf(h)))).not.toHaveLength(0);
  });

  it('prefers the bigger match when going for points', () => {
    const b = stuckBoard(); plantTop(b); plantBottom(b, true);
    expect(getMatchGroups(b)).toHaveLength(0);
    expect(swapOf(findHint(b))).toEqual([5, 2, 6, 2]);
  });

  it('goes for the flower being collected', () => {
    const b = stuckBoard(); plantTop(b); plantBottom(b, true);
    expect(swapOf(findHint(b, { type: 'collect', flowerType: 4 }))).toEqual([0, 2, 1, 2]);
  });

  it('suggests swapping two specials together', () => {
    const b = stuckBoard();
    b[3][3] = { ...b[3][3], special: 'area' }; b[4][3] = { ...b[4][3], special: 'area' };
    expect(swapOf(findHint(b))).toEqual([3, 3, 4, 3]);
  });

  it('never moves a blocker', () => {
    const b = stuckBoard(); plantBottom(b);
    b[5][2] = { ...b[5][2], type: -1, isBlocker: true };
    expect(findHint(b)).toBeNull();
  });
});
