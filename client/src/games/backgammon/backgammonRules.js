/**
 * Backgammon: the board, legal moves, and the computer's judgement.
 *
 * The rules work on a position seen from one player's side (a "side"):
 *   own[p]  how many of your checkers are on your point p (1–24; 25 is the bar)
 *   opp[p]  how many of the other player's checkers are on your point p
 *   off     how many of yours you've borne off
 *   oppBar  how many of theirs are on the bar
 * You move from your 24 point down to your 1 point (your home board is 1–6)
 * and bear off from there. The other player moves the opposite way round, so
 * their checkers come in from the bar on your points 1–6.
 *
 * A step is { from, to, die, hit }: from 25 is the bar, to 0 is borne off.
 */

export const CHECKERS = 15;
export const BAR = 25;
export const OFF = 0;

/** A side's position, empty. */
const blank = () => ({ own: Array(26).fill(0), opp: Array(26).fill(0), off: 0, oppBar: 0 });

/** Where everyone starts, from your side. */
export function startSide() {
  const s = blank();
  for (const [p, n] of [[24, 2], [13, 5], [8, 3], [6, 5]]) {
    s.own[p] = n;
    s.opp[25 - p] = n;
  }
  return s;
}

export const copySide = s => ({ own: [...s.own], opp: [...s.opp], off: s.off, oppBar: s.oppBar });
export const sideKey = s => `${s.own.join(',')}|${s.opp.join(',')}|${s.off}|${s.oppBar}`;
/** The same position seen from the other player's side. */
export function flipSide(s, theirOff) {
  const f = blank();
  for (let p = 1; p <= 24; p++) { f.own[p] = s.opp[25 - p]; f.opp[p] = s.own[25 - p]; }
  f.own[BAR] = s.oppBar;
  f.oppBar = s.own[BAR];
  f.off = theirOff;
  return f;
}

const allHome = s => {
  if (s.own[BAR]) return false;
  for (let p = 7; p <= 24; p++) if (s.own[p]) return false;
  return true;
};
const highest = s => { for (let p = 24; p >= 1; p--) if (s.own[p]) return p; return 0; };

/** Every single step you could make with one of `dice` (not yet checking the rest of the roll). */
export function steps(s, dice) {
  const out = [];
  const home = allHome(s);
  const top = highest(s);
  for (const die of new Set(dice)) {
    const sources = s.own[BAR] ? [BAR] : Array.from({ length: 24 }, (_, k) => 24 - k).filter(p => s.own[p]);
    for (const from of sources) {
      const dest = from - die;
      if (dest >= 1) {
        if (s.opp[dest] >= 2) continue;
        out.push({ from, to: dest, die, hit: s.opp[dest] === 1 });
      } else if (home && (dest === 0 || from === top)) {
        out.push({ from, to: OFF, die, hit: false });
      }
    }
  }
  return out;
}

export function applyStep(s, st) {
  const n = copySide(s);
  n.own[st.from] -= 1;
  if (st.to === OFF) n.off += 1;
  else {
    if (n.opp[st.to] === 1) { n.opp[st.to] = 0; n.oppBar += 1; }
    n.own[st.to] += 1;
  }
  return n;
}

const without = (dice, die) => { const i = dice.indexOf(die); return [...dice.slice(0, i), ...dice.slice(i + 1)]; };

/** The most dice you can use from here (you must use as many as you can). */
export function maxDice(s, dice, memo = new Map()) {
  if (!dice.length || s.off === CHECKERS) return 0;
  const key = `${sideKey(s)}#${[...dice].sort().join('')}`;
  if (memo.has(key)) return memo.get(key);
  let best = 0;
  for (const st of steps(s, dice)) {
    best = Math.max(best, 1 + maxDice(applyStep(s, st), without(dice, st.die), memo));
    if (best === dice.length) break;
  }
  memo.set(key, best);
  return best;
}

/** The dice for a roll: doubles play four times. */
export const diceFor = ([a, b]) => (a === b ? [a, a, a, a] : [a, b]);

/**
 * The steps you may make next, part-way through playing `roll` (the dice
 * still to use: `left`): only ones that still let you use as many dice as the
 * rules say you must. If you can only use one die of two, it must be the
 * larger when that's possible.
 */
export function nextSteps(s, left, full) {
  const memo = new Map();
  const need = maxDice(s, left, memo);
  if (!need) return [];
  let ok = steps(s, left).filter(st => 1 + maxDice(applyStep(s, st), without(left, st.die), memo) === need);
  // Only one die of two can be played: the larger if it can be
  if (full && left.length === 2 && left[0] !== left[1] && need === 1) {
    const big = Math.max(...left);
    if (ok.some(st => st.die === big)) ok = ok.filter(st => st.die === big);
  }
  return ok;
}

/**
 * Check a whole turn ([[from, to]]) against the roll. Returns the steps (with
 * the dice they used) and the side afterwards, or null if it isn't allowed.
 */
export function checkTurn(s, roll, moves) {
  const dice = diceFor(roll);
  const go = (side, left, rest, done) => {
    if (!rest.length) return maxDice(side, left) === 0 ? { steps: done, side } : null;
    const [from, to] = rest[0];
    // (Bearing off may be done with more than one die: try each)
    for (const st of nextSteps(side, left, left.length === dice.length).filter(x => x.from === from && x.to === to)) {
      const r = go(applyStep(side, st), without(left, st.die), rest.slice(1), [...done, st]);
      if (r) return r;
    }
    return null;
  };
  return go(s, dice, moves, []);
}

/** Every different position you could end the turn in, with a way of getting there. */
export function allTurns(s, roll) {
  const dice = diceFor(roll);
  const seen = new Set();
  const ends = new Map();
  const go = (side, left, done) => {
    const key = `${sideKey(side)}#${left.join('')}`;
    if (seen.has(key)) return;
    seen.add(key);
    const next = nextSteps(side, left, left.length === dice.length);
    if (!next.length) {
      const k = sideKey(side);
      if (!ends.has(k)) ends.set(k, { steps: done, side });
      return;
    }
    for (const st of next) go(applyStep(side, st), without(left, st.die), [...done, st]);
  };
  go(s, dice, []);
  return [...ends.values()];
}

// ── Counting ─────────────────────────────────────────────────────────────────
/** Pips to bear everything off: [yours, theirs]. */
export function pips(s) {
  let mine = 0, theirs = s.oppBar * 25;
  for (let p = 1; p <= 25; p++) mine += s.own[p] * p;
  for (let p = 1; p <= 24; p++) theirs += s.opp[p] * (25 - p);
  return [mine, theirs];
}

/** Still able to hit each other (or has everyone gone past)? */
export function contact(s) {
  if (s.own[BAR] || s.oppBar) return true;
  let myTop = 0, theirLow = 25;
  for (let p = 1; p <= 24; p++) {
    if (s.own[p]) myTop = Math.max(myTop, p);
    if (s.opp[p]) theirLow = Math.min(theirLow, p);
  }
  return myTop > theirLow;
}

// Out of 36 rolls, how many hit a blot this far away (if nothing's in the way)
const SHOTS = [0, 11, 12, 14, 15, 15, 17, 6, 6, 5, 3, 2, 3, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 1];

/** The chance (0–1) the other player can hit your checker on point p next roll. */
function danger(s, p) {
  let shots = 0;
  for (let q = 0; q < p; q++) {
    const theirs = q === 0 ? s.oppBar : s.opp[q];
    if (theirs) shots += SHOTS[p - q] ?? 0;
  }
  return Math.min(36, shots) / 36;
}

/**
 * How good a position is for you, just after your move (the other player to
 * roll next). Higher is better. `w` tunes how much the robot minds what.
 */
export function evaluate(s, w = {}) {
  const { blots = 1, points = 1, prime = 1 } = w;
  const [mine, theirs] = pips(s);
  let score = (theirs - mine) + s.off * 2;
  if (!contact(s)) {
    // A race: count, and get them off
    return score * 1.5;
  }
  let run = 0, best = 0;
  for (let p = 1; p <= 24; p++) {
    const n = s.own[p];
    if (n >= 2) {
      run += 1;
      best = Math.max(best, run);
      score += points * (p <= 6 ? 4 : p === 7 ? 3.5 : p <= 11 ? 2 : p >= 18 ? 2.5 : 1);
      if (n > 3) score -= (n - 3) * 0.7;             // too many on one point
    } else {
      run = 0;
      if (n === 1) score -= blots * danger(s, p) * (25 - p) * (p <= 6 ? 0.7 : 1);
    }
  }
  score += prime * best * best * 0.8;
  // Them on the bar is good — more so against a strong home board
  if (s.oppBar) {
    let closed = 0;
    for (let p = 1; p <= 6; p++) if (s.own[p] >= 2) closed++;
    score += s.oppBar * (4 + closed * 2.5);
  }
  return score;
}

/** A rough chance (0–1) you win from here, with you to roll. */
export function winChance(s) {
  const [mine, theirs] = pips(s);
  const lead = theirs - mine + 4;                       // (being on roll is worth about 4 pips)
  if (!contact(s)) return 1 / (1 + Math.exp(-lead / Math.max(6, Math.sqrt(mine + theirs) * 0.9)));
  const pos = evaluate(s) - evaluate(flipSide(s, 0));
  return 1 / (1 + Math.exp(-(lead + pos * 0.3) / 18));
}
