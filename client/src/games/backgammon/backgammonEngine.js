/**
 * A game (or match) of Backgammon for two, as a pure state machine shared by
 * the single-player game (run in the browser) and play-together tables (run
 * on the server). Moves and judgement are in backgammonRules.js.
 *
 * The board is kept as seat 0 sees it: points[i] is point i+1 for seat 0,
 * positive for seat 0's checkers and negative for seat 1's. Seat 0 moves from
 * 24 down to 1, seat 1 the other way. A move is given from the mover's own
 * side: their point numbers, 25 for the bar, 0 for off — so each player can
 * see the board as if they were seat 0.
 *
 * Each game starts with each player rolling one die: the higher goes first and
 * plays both. Before rolling you may double the stakes (if the cube is in the
 * middle or yours); the other player takes (and owns the cube) or drops (and
 * loses at the old stakes). First to bear off all 15 wins: a single game is
 * worth the cube, a gammon (they've borne none off) twice that, a backgammon
 * (and they've still a checker on the bar or in your home board) three times.
 * In a match the cube rests for one game when someone first gets within a
 * point of winning (the Crawford game). A single game has no cube.
 *
 * `act(state, action)`:
 *   { type: 'roll', seat }
 *   { type: 'double', seat } · { type: 'take', seat } · { type: 'drop', seat }
 *   { type: 'move', seat, moves: [[from, to]] }   the whole turn
 *   { type: 'newGame' }     the next game of the match (or a new match once it's over)
 */
import {
  CHECKERS, BAR, startSide, flipSide, checkTurn, allTurns, nextSteps, diceFor, evaluate, winChance, pips,
} from './backgammonRules.js';

export const MATCH_CHOICES = [1, 3, 5];
export const other = seat => 1 - seat;

const die = s => (s.nextDice?.length ? s.nextDice.shift() : 1 + Math.floor(Math.random() * 6));

/** The starting points, as seat 0 sees them. */
function startPoints() {
  const side = startSide();
  return Array.from({ length: 24 }, (_, i) => side.own[i + 1] - side.opp[i + 1]);
}

function startGame(base) {
  const s = {
    ...base,
    points: startPoints(), bar: [0, 0], off: [0, 0],
    cube: 1, cubeOwner: null,             // null: in the middle (either may double)
    turn: 0, phase: 'roll',               // roll | doubled | move | gameOver
    dice: null, opening: null,            // the opening roll: [seat 0's die, seat 1's die]
    lastMove: null,                       // { seat, dice, moves: [[from, to]] (their side), hits, blocked }
    result: null,                         // { winner, kind: 'single' | 'gammon' | 'backgammon' | 'dropped', points }
    matchWinner: null,
    moveNo: (base.moveNo ?? 0) + 1,
  };
  // The opening roll: each rolls one die; the higher plays both
  let a, b;
  do { a = die(s); b = die(s); } while (a === b);
  s.opening = [a, b];
  s.turn = a > b ? 0 : 1;
  s.dice = s.turn === 0 ? [a, b] : [b, a];
  s.phase = 'move';
  return s;
}

export function newGame({ matchTo = 1, first, nextDice } = {}) {
  void first;
  return startGame({ matchTo, score: [0, 0], crawford: false, crawfordDone: false, gameNo: 1, ...(nextDice ? { nextDice: [...nextDice] } : {}) });
}

// ── Queries ──────────────────────────────────────────────────────────────────
export const waitingFor = s => (s.phase === 'gameOver' ? null : s.phase === 'doubled' ? other(s.turn) : s.turn);

/** The position from `seat`'s side. */
export function sideOf(s, seat) {
  const own = Array(26).fill(0), opp = Array(26).fill(0);
  for (let p = 1; p <= 24; p++) {
    const v = seat === 0 ? s.points[p - 1] : -s.points[24 - p];
    if (v > 0) own[p] = v; else if (v < 0) opp[p] = -v;
  }
  own[BAR] = s.bar[seat];
  return { own, opp, off: s.off[seat], oppBar: s.bar[other(seat)] };
}

function putSide(s, seat, side) {
  const points = Array.from({ length: 24 }, (_, i) => {
    const p = seat === 0 ? i + 1 : 24 - i;
    return seat === 0 ? side.own[p] - side.opp[p] : side.opp[p] - side.own[p];
  });
  const bar = [0, 0], off = [...s.off];
  bar[seat] = side.own[BAR];
  bar[other(seat)] = side.oppBar;
  off[seat] = side.off;
  return { ...s, points, bar, off };
}

export const cubeInPlay = s => s.matchTo > 1 && !s.crawford;
export const canDouble = (s, seat) => s.phase === 'roll' && s.turn === seat && cubeInPlay(s)
  && (s.cubeOwner == null || s.cubeOwner === seat) && s.score[seat] + s.cube < s.matchTo;

/** The steps `seat` may take next, part-way through their turn (for the table to show). */
export function legalNext(s, seat, side, left) {
  if (s.phase !== 'move' || s.turn !== seat) return [];
  return nextSteps(side, left, left.length === diceFor(s.dice).length);
}

/** Pips left to bear off: [seat 0, seat 1]. */
export const pipCounts = s => pips(sideOf(s, 0));

// ── Actions ──────────────────────────────────────────────────────────────────
function finish(s, winner, kind, points) {
  const score = s.score.map((n, i) => (i === winner ? n + points : n));
  const matchWinner = score[winner] >= s.matchTo ? winner : null;
  return { ...s, phase: 'gameOver', score, result: { winner, kind, points }, matchWinner };
}

/** How the game was won, once `winner` has borne off their last checker. */
function winKind(s, winner) {
  const loser = other(winner);
  if (s.off[loser] > 0) return 'single';
  const side = sideOf(s, loser);
  // Backgammon: still on the bar, or in the winner's home board (the loser's 19–24)
  for (let p = 19; p <= BAR; p++) if (side.own[p]) return 'backgammon';
  return 'gammon';
}
const MULT = { single: 1, gammon: 2, backgammon: 3 };

export function act(s, a) {
  if (a.type === 'newGame') {
    if (s.phase !== 'gameOver') return s;
    if (s.matchWinner != null) return newGame({ matchTo: s.matchTo, nextDice: s.nextDice });   // (newGame copies them)
    const nearly = s.score.some(n => n === s.matchTo - 1);
    return startGame({
      matchTo: s.matchTo, score: s.score, gameNo: s.gameNo + 1, moveNo: s.moveNo, ...(s.nextDice ? { nextDice: [...s.nextDice] } : {}),
      crawford: nearly && !s.crawfordDone, crawfordDone: s.crawfordDone || nearly,
    });
  }
  if (s.phase === 'gameOver') throw new Error('The game is over.');
  if (a.seat !== waitingFor(s)) throw new Error('It\'s not your turn.');
  const seat = a.seat;
  const bump = x => ({ ...x, moveNo: s.moveNo + 1 });

  switch (a.type) {
    case 'roll': {
      if (s.phase !== 'roll') throw new Error('You\'ve already rolled.');
      const n = { ...s, nextDice: s.nextDice ? [...s.nextDice] : undefined };
      if (!n.nextDice) delete n.nextDice;
      const dice = [die(n), die(n)];
      const next = bump({ ...n, dice, phase: 'move', opening: null });
      // Nothing you can play: your turn passes
      if (!allTurns(sideOf(next, seat), dice).some(t => t.steps.length)) {
        return { ...next, phase: 'roll', turn: other(seat), lastMove: { seat, dice, moves: [], hits: 0, blocked: true } };
      }
      return next;
    }

    case 'double':
      if (!canDouble(s, seat)) throw new Error(s.phase !== 'roll' ? 'Double before you roll.' : 'You can\'t double now.');
      return bump({ ...s, phase: 'doubled' });

    case 'take':
      if (s.phase !== 'doubled') throw new Error('Nobody has doubled.');
      return bump({ ...s, phase: 'roll', cube: s.cube * 2, cubeOwner: seat });

    case 'drop':
      if (s.phase !== 'doubled') throw new Error('Nobody has doubled.');
      return finish(bump(s), s.turn, 'dropped', s.cube);

    case 'move': {
      if (s.phase !== 'move') throw new Error('Roll first.');
      const turn = checkTurn(sideOf(s, seat), s.dice, a.moves ?? []);
      if (!turn) throw new Error('That isn\'t a legal way to play your roll (you must use as many dice as you can).');
      let next = putSide(s, seat, turn.side);
      next = bump({
        ...next, turn: other(seat), phase: 'roll',
        lastMove: { seat, dice: s.dice, moves: turn.steps.map(st => [st.from, st.to]), hits: turn.steps.filter(st => st.hit).length, blocked: false },
      });
      if (next.off[seat] === CHECKERS) {
        const kind = winKind(next, seat);
        return finish({ ...next, turn: seat }, seat, kind, next.cube * MULT[kind]);
      }
      return next;
    }

    default:
      throw new Error(`Unknown action ${a.type}`);
  }
}

// ── Computer players ─────────────────────────────────────────────────────────
const WEIGHTS = {
  easy: { blots: 0.3, points: 0.5, prime: 0 },
  medium: { blots: 0.6, points: 1, prime: 0 },
  hard: { blots: 1, points: 1, prime: 1 },
};
// The 21 different rolls, and how many of the 36 ways each comes up
const ROLLS = [];
for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) ROLLS.push([[a, b], a === b ? 1 : 2]);
const LOOK_AT = 6;                     // (hard looks a roll ahead from its best few moves)

/** The best way to play `seat`'s roll: [[from, to]]. */
export function bestMove(s, seat, level = 'hard', bold = 0) {
  const turns = allTurns(sideOf(s, seat), s.dice);
  const w = { ...WEIGHTS[level] };
  w.blots *= 1 - bold * 0.3;
  const noise = level === 'easy' ? 25 : level === 'medium' ? 8 : 0;
  const ranked = turns
    .map(t => ({ t, score: evaluate(t.side, w) + (noise ? (Math.random() - 0.5) * noise : 0) }))
    .sort((a, b) => b.score - a.score);
  let best = ranked[0].t;
  if (level === 'hard' && ranked.length > 1 && ranked[0].t.side.off < CHECKERS) {
    // What's the other player's best answer to each, on average over their rolls?
    const theirOff = s.off[other(seat)];
    let lowest = Infinity;
    for (const { t } of ranked.slice(0, LOOK_AT)) {
      if (t.side.off === CHECKERS) { best = t; break; }
      const theirs = flipSide(t.side, theirOff);
      let total = 0;
      for (const [roll, ways] of ROLLS) {
        let top = -Infinity;
        for (const r of allTurns(theirs, roll)) top = Math.max(top, r.side.off === CHECKERS ? 1000 : evaluate(r.side));
        total += ways * top;
      }
      if (total < lowest) { lowest = total; best = t; }
    }
  }
  return best.steps.map(st => [st.from, st.to]);
}

export function robotAction(s, seat, level = 'medium', style) {
  const bold = style?.bold ?? 0;
  if (s.phase === 'doubled') {
    const mine = 1 - winChance(sideOf(s, s.turn));        // (the doubler is on roll)
    const takeAt = level === 'easy' ? 0.12 : 0.24 - bold * 0.04;
    return { type: mine >= takeAt ? 'take' : 'drop', seat };
  }
  if (s.phase === 'roll') {
    if (level !== 'easy' && canDouble(s, seat)) {
      const p = winChance(sideOf(s, seat));
      if (p >= (level === 'hard' ? 0.7 : 0.75) - bold * 0.05) return { type: 'double', seat };
    }
    return { type: 'roll', seat };
  }
  return { type: 'move', seat, moves: bestMove(s, seat, level, bold) };
}

// ── What each player may see ─────────────────────────────────────────────────
/** Nothing is hidden (but the dice to come, which only tests set). */
export function viewFor(s) {
  const { nextDice, ...rest } = s;
  void nextDice;
  return rest;
}

/** Turn the board round so that `seat` becomes seat 0. (Moves are already from the mover's side.) */
export function rotate(s, seat) {
  if (!seat) return s;
  const r = x => (x == null ? x : other(x));
  return {
    ...s,
    points: s.points.map((_, i) => -s.points[23 - i]),
    bar: [s.bar[1], s.bar[0]], off: [s.off[1], s.off[0]], score: [s.score[1], s.score[0]],
    opening: s.opening && [s.opening[1], s.opening[0]],
    turn: r(s.turn), cubeOwner: r(s.cubeOwner), matchWinner: r(s.matchWinner),
    lastMove: s.lastMove && { ...s.lastMove, seat: r(s.lastMove.seat) },
    result: s.result && { ...s.result, winner: r(s.result.winner) },
  };
}
