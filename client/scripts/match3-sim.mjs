// Garden Match difficulty check: plays every level many times with three
// pretend players and prints how often each one wins.
//   human  – makes the biggest match it can see (what the levels are tuned for)
//   greedy – tries every swap and sees what drops in afterwards (no person can)
//   random – any swap that makes a match
// Run from client/:  node scripts/match3-sim.mjs        (N=500 for more games)
// The 'human' player is the in-game hint: the best move it can see on the board.
import * as L from '../src/games/match3/match3Logic.js';

const { ROWS, COLS } = L;
// FROM and TO pick out some levels, e.g. FROM=450 TO=550
const LEVELS = L.LEVELS.filter(lv => lv.id >= (Number(process.env.FROM) || 1) && lv.id <= (Number(process.env.TO) || Infinity));
const N = Number(process.env.N) || 200;

/** Every swap that does something: the board after it and the move. */
function swapsThatMatch(b) {
  const out = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (L.isFixed(b[r][c])) continue;
    for (const [r2, c2] of [[r, c + 1], [r + 1, c]]) {
      if (r2 >= ROWS || c2 >= COLS || L.isFixed(b[r2][c2])) continue;
      const s = L.trySwapBoard(b, r, c, r2, c2);
      if (L.getMatchGroups(s).length || L.nudgesAcorn(b, r, c, r2, c2)) out.push([r, c, r2, c2]);
    }
  }
  return out;
}

function play(lv, who) {
  const goals = L.levelGoals(lv);
  let b = L.initBoard(lv);
  if (!L.hasValidMove(b)) b = L.reshuffleBoard(b);
  let toCome = L.levelAcorns(lv) - L.countAcorns(b), prog = L.newProgress();
  for (let m = 0; m < lv.moves; m++) {
    let res;
    if (who === 'random') {
      const options = swapsThatMatch(b);
      const [r, c, r2, c2] = options[Math.floor(Math.random() * options.length)];
      res = L.playMove(b, r, c, r2, c2, -1, toCome);
    } else if (who === 'human') {
      const h = L.findHint(b, goals, prog);
      res = L.playMove(b, h.r1, h.c1, h.r2, h.c2, -1, toCome);
    } else {
      // Sees what drops in: the move that makes most progress on the goals left
      let best = -1;
      for (const [r, c, r2, c2] of swapsThatMatch(b)) {
        const rr = L.playMove(b, r, c, r2, c2, -1, toCome);
        const p = L.addProgress(prog, rr);
        const v = goals.reduce((sum, g) => sum + L.goalFraction(g, p), 0) * 1e6 + rr.totalScore;
        if (v > best) { best = v; res = rr; }
      }
    }
    toCome = res.acornsToCome;
    prog = L.addProgress(prog, res);
    b = L.hasValidMove(res.board) ? res.board : L.reshuffleBoard(res.board);
    if (L.goalsMet(lv, prog)) return true;
  }
  return false;
}

const pct = (lv, who) => `${Math.round(100 * Array.from({ length: N }, () => play(lv, who)).filter(Boolean).length / N)}%`.padStart(4);
console.log(`Win rates over ${N} games each\nlevel  goal                 human greedy random`);
for (const lv of LEVELS) {
  const goal = `${L.levelGoals(lv).map(g => `${g.type} ${g.value}`).join(' + ')} in ${lv.moves}`.padEnd(20);
  console.log(`${String(lv.id).padStart(5)}  ${goal} ${pct(lv, 'human')}  ${pct(lv, 'greedy')}  ${pct(lv, 'random')}`);
}
