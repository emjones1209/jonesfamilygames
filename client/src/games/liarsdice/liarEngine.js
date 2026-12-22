/**
 * Liar's Dice for two to six players, as a pure state machine shared by the
 * single-player game (run in the browser) and play-together tables (run on the
 * server).
 *
 * Everyone rolls their dice in secret. In turn, bid how many of a number (2 to
 * 6) there are among everyone's dice together. 1s are wild: they count as every
 * number. Each bid must be higher than the last: more dice, or as many of a
 * higher number. Or call the last bidder a liar: everyone shows their dice, and
 * whoever was wrong loses one. Last player with any dice wins.
 *
 * `act(state, action)` returns the next state or throws an Error whose message
 * explains why the move isn't allowed:
 *   { type: 'bid', seat, n, face }
 *   { type: 'call', seat }           "Liar!"
 *   { type: 'nextRound' } / { type: 'newGame' }
 */
export const DICE_CHOICES = [3, 5];
export const FACES = [2, 3, 4, 5, 6];
export const MAX_PLAYERS = 6;

const roll = n => Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 6)).sort((a, b) => a - b);

function startRound(s, turn) {
  return { ...s, dice: s.counts.map(roll), turn, bid: null, bids: [], result: null, phase: 'playing' };
}

export function newGame({ players = 2, dice = 5, first = 0, wins } = {}) {
  return startRound({
    players, startDice: dice, first, roundNo: 1,
    counts: Array(players).fill(dice),        // how many dice each player has left
    winner: null, wins: wins ?? Array(players).fill(0),
    // dice: each player's roll · turn · bid: the last one, { seat, n, face } · bids: all of this round's
    // result: { bid, caller, actual, honest, loser } once someone's called
  }, first);
}

// ── Queries ──────────────────────────────────────────────────────────────────
export const waitingFor = s => (s.phase === 'playing' ? s.turn : null);
export const totalDice = s => s.counts.reduce((a, b) => a + b, 0);
/** How many of these dice count towards a number (1s are wild). */
export const matching = (dice, face) => dice.filter(d => d === face || d === 1).length;
export const beats = (a, b) => !b || a.n > b.n || (a.n === b.n && a.face > b.face);

/** The lowest bid on each number that beats the last one (leaving out any that need more dice than there are). */
export const lowestBids = s => FACES.map(face => ({ face, n: !s.bid ? 1 : face > s.bid.face ? s.bid.n : s.bid.n + 1 }))
  .filter(b => b.n <= totalDice(s));

const nextIn = (s, seat) => {
  for (let i = 1; i <= s.players; i++) if (s.counts[(seat + i) % s.players]) return (seat + i) % s.players;
  return seat;
};

// ── Actions ──────────────────────────────────────────────────────────────────
export function act(s, a) {
  if (a.type === 'bid' || a.type === 'call') {
    if (s.phase !== 'playing') throw new Error('The round is over.');
    if (a.seat !== s.turn) throw new Error('It\'s not your turn.');
  }
  switch (a.type) {
    case 'bid': {
      const { n, face } = a;
      if (!FACES.includes(face)) throw new Error('Bid on a number from 2 to 6. (1s are wild.)');
      if (!Number.isInteger(n) || n < 1) throw new Error('Bid at least one.');
      if (n > totalDice(s)) throw new Error(`There are only ${totalDice(s)} dice.`);
      if (!beats(a, s.bid)) throw new Error('Bid more dice, or as many of a higher number.');
      const bid = { seat: a.seat, n, face };
      return { ...s, bid, bids: [...s.bids, bid], turn: nextIn(s, a.seat) };
    }
    case 'call': {
      if (!s.bid) throw new Error('There\'s no bid to call yet.');
      const actual = matching(s.dice.flat(), s.bid.face);
      const honest = actual >= s.bid.n, loser = honest ? a.seat : s.bid.seat;
      const counts = s.counts.map((n, i) => (i === loser ? n - 1 : n));
      const left = counts.map((n, i) => (n ? i : -1)).filter(i => i >= 0);
      const over = left.length === 1;
      return {
        ...s, counts, result: { bid: s.bid, caller: a.seat, actual, honest, loser },
        phase: over ? 'gameOver' : 'handOver', winner: over ? left[0] : null,
        wins: over ? s.wins.map((n, i) => (i === left[0] ? n + 1 : n)) : s.wins,
      };
    }
    // Whoever lost a die starts the next round (or, if they're out, the next player round)
    case 'nextRound': {
      if (s.phase !== 'handOver') return s;
      const { loser } = s.result;
      return startRound({ ...s, roundNo: s.roundNo + 1 }, s.counts[loser] ? loser : nextIn(s, loser));
    }
    case 'newGame':
      if (s.phase !== 'gameOver') return s;
      return newGame({ players: s.players, dice: s.startDice, first: (s.first + 1) % s.players, wins: s.wins });
    default:
      throw new Error(`Unknown action ${a.type}`);
  }
}

// ── The odds ─────────────────────────────────────────────────────────────────
/** The chance that at least `need` of `n` hidden dice count towards a number (each does 1 time in 3). */
export function oddsOf(need, n, p = 1 / 3) {
  if (need <= 0) return 1;
  if (need > n) return 0;
  let term = (1 - p) ** n, below = 0;
  for (let k = 0; k < need; k++) { below += term; term *= ((n - k) / (k + 1)) * (p / (1 - p)); }
  return Math.max(0, 1 - below);
}
/** How likely a bid is to be true, going by just this player's own dice. */
export const chanceOf = (s, seat, bid) => oddsOf(bid.n - matching(s.dice[seat], bid.face), totalDice(s) - s.counts[seat]);

// ── Computer players ─────────────────────────────────────────────────────────
/**
 * How likely a bid is to be true if the others' bids mean something: people mostly bid on
 * numbers they have, so each hidden die of someone who has bid on this one is likelier to match.
 */
function readChance(s, seat, bid) {
  const need = bid.n - matching(s.dice[seat], bid.face);
  const others = totalDice(s) - s.counts[seat];
  const fans = new Set(s.bids.filter(b => b.seat !== seat && b.face === bid.face).map(b => b.seat));
  const liked = [...fans].reduce((n, i) => n + s.counts[i], 0);
  return oddsOf(need, others, others ? (liked * 0.45 + (others - liked) * 0.32) / others : 1 / 3);
}

export function robotAction(s, seat, level = 'medium', style, rng = Math.random) {
  const bold = style?.bold ?? 0, total = totalDice(s);
  const chance = level === 'hard' ? b => readChance(s, seat, b) : b => chanceOf(s, seat, b);
  const call = { type: 'call', seat };
  const lowest = lowestBids(s);
  if (!lowest.length) return call;
  if (level === 'easy') {
    // Goes by feel: calls when a bid sounds high, and otherwise bids a little more
    if (s.bid && chance(s.bid) + (rng() - 0.5) * 0.5 < 0.35) return call;
    const mine = lowest.filter(b => s.dice[seat].includes(b.face));
    const from = mine.length && rng() < 0.7 ? mine : lowest;
    return { type: 'bid', seat, ...from[Math.floor(rng() * from.length)] };
  }
  // Each bid is worth the chance it's true, or that nobody calls it: the lower it sounds, the
  // likelier that is. Opening (or jumping) a little higher leaves the next player less room.
  const unknown = b => oddsOf(b.n, total);
  const options = lowest.flatMap(b => [0, 1, 2].map(up => ({ face: b.face, n: b.n + up }))).filter(b => b.n <= total);
  // Now and then, talk up a number we haven't got (but never far beyond belief)
  const bluff = level === 'hard' && rng() < 0.12 + bold * 0.08 ? FACES[Math.floor(rng() * FACES.length)] : null;
  const judged = options.map(b => {
    const real = chance(b), believed = unknown(b);
    let worth = real + (1 - real) * believed * (level === 'hard' ? 0.65 : 0.4);
    worth += Math.min(b.n / total, 0.34) * 0.12 * (level === 'hard' ? 1 + bold * 0.5 : 0);
    if (b.face === bluff && believed > 0.35) worth += 0.2;
    return { b, worth: worth + rng() * 0.03 };
  }).sort((x, y) => y.worth - x.worth);
  const [best] = judged;
  if (s.bid && 1 - chance(s.bid) > best.worth + bold * 0.05) return call;
  return { type: 'bid', seat, n: best.b.n, face: best.b.face };
}

// ── What each player may see ─────────────────────────────────────────────────
/** Your own dice; everyone's once someone's called. */
export const viewFor = (s, seat) => ({ ...s, dice: s.phase === 'playing' ? s.dice.map((d, i) => (i === seat ? d : d.map(() => null))) : s.dice });

/** Turn a view round so that `seat` becomes seat 0, the others in order after. */
export function rotate(s, seat) {
  if (!seat) return s;
  const n = s.players;
  const r = x => (x == null ? x : (x - seat + n) % n);
  const bySeat = a => a.map((_, i) => a[(i + seat) % n]);
  const bid = b => b && { ...b, seat: r(b.seat) };
  return {
    ...s, dice: bySeat(s.dice), counts: bySeat(s.counts), wins: bySeat(s.wins), turn: r(s.turn), first: r(s.first), winner: r(s.winner),
    bid: bid(s.bid), bids: s.bids.map(bid),
    result: s.result && { ...s.result, bid: bid(s.result.bid), caller: r(s.result.caller), loser: r(s.result.loser) },
  };
}
