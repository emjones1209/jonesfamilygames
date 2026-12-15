/**
 * A game of Tile Rummy for two to four players, as a pure state machine shared
 * by the single-player game (run in the browser) and play-together tables (run
 * on the server). What makes a set is in tileRules.js; the computer players are
 * in tileAI.js.
 *
 * Everyone starts with 14 tiles; the rest are face down in the pool. On your
 * turn either put tiles down — the whole table must be good sets afterwards,
 * and you may rearrange the sets already there however you like — or draw a
 * tile. Your first play (the "opening") must be sets made only from your own
 * tiles, worth at least 30 points, and leaves the table's sets alone. The first
 * to put down all their tiles wins the round. If the pool runs out and nobody
 * can play all the way round, the lowest tiles in hand win.
 *
 * Scoring: everyone else loses what's left in their hand (a joker 30), and the
 * winner gains it all. A game is one or more rounds; the highest total wins.
 *
 * `act(state, action)` returns the next state or throws an Error whose message
 * explains why the move isn't allowed:
 *   { type: 'play', seat, melds: [[tileId]] }   the whole table after your turn
 *   { type: 'draw', seat }                       (or pass, when the pool is empty)
 *   { type: 'nextRound' }                        deal the next round
 *   { type: 'newGame' }                          play again
 */
import { shuffle } from '../../utils/cardEngine.js';
import { TILE, OPENING, buildTiles, meldInfo, handValue, whyNotMeld, tileName } from './tileRules.js';
import { planTurn } from './tileAI.js';

export const ROUND_CHOICES = [1, 3, 5];
export const HAND_SIZE = 14;

function deal({ players, rounds, round, first, totals, history }, tiles = shuffle(buildTiles())) {
  return {
    players, rounds, round, first, totals, history,
    hands: Array.from({ length: players }, (_, seat) => tiles.slice(seat * HAND_SIZE, (seat + 1) * HAND_SIZE)),
    pool: tiles.slice(players * HAND_SIZE),
    table: [],                                   // the sets on the table: [[tile]], each in order
    opened: Array(players).fill(false),          // made their opening play
    turn: first,
    passes: 0,                                   // turns in a row with the pool empty and nothing played
    phase: 'playing',                            // playing | roundOver | gameOver
    lastMove: null,                              // { seat, kind: 'play' | 'draw' | 'pass', placed: [id], count, opening }
    lastRound: null,                             // { scores, left (hand values), outBy (seat or null) }
    winners: null,                               // seats with the best total (game over)
    moveNo: 0,
  };
}

export function newGame({ players = 4, rounds = 1, first = 0, tiles } = {}) {
  return deal({ players, rounds, round: 0, first, totals: Array(players).fill(0), history: [] }, tiles);
}

// ── Queries ──────────────────────────────────────────────────────────────────
export const waitingFor = s => (s.phase === 'playing' ? s.turn : null);
export const poolCount = s => s.pool.length;

/**
 * Why `melds` (the whole table, as tile ids) isn't an allowed play for `seat`,
 * or null if it is. Used to check a move, and by the table to say what's wrong
 * while you're still arranging tiles.
 */
export function playProblem(s, seat, melds) {
  if (s.phase !== 'playing') return 'The round is over.';
  if (seat !== s.turn) return 'It\'s not your turn.';
  const mine = new Set(s.hands[seat].map(t => t.id));
  const onTable = new Set(s.table.flat().map(t => t.id));
  const seen = new Set();
  for (const id of melds.flat()) {
    if (seen.has(id)) return 'A tile is in two places at once.';
    seen.add(id);
    if (!mine.has(id) && !onTable.has(id)) return 'That tile isn\'t yours to play.';
  }
  for (const id of onTable) if (!seen.has(id)) return 'Every tile on the table has to stay on the table.';
  const played = [...seen].filter(id => mine.has(id));
  if (!played.length) return 'Put at least one of your tiles down — or draw a tile.';
  for (const ids of melds) {
    const why = whyNotMeld(ids.map(id => TILE[id]));
    if (why) return `Every set needs to be complete: ${why}.`;
  }
  if (!s.opened[seat]) {
    // The opening: the table's sets stay as they are, and the new ones are all your own tiles
    const sameSet = (a, b) => a.length === b.length && a.every(id => b.includes(id));
    const before = s.table.map(set => set.map(t => t.id));
    const fresh = melds.filter(ids => ids.some(id => mine.has(id)));
    if (fresh.some(ids => ids.some(id => onTable.has(id)))
      || !before.every(old => melds.some(ids => sameSet(ids, old)))) {
      return 'Your first play must be new sets from your own tiles — you can change the table\'s sets after that.';
    }
    const points = openingPoints(fresh);
    if (points < OPENING) return `Your first play must be worth at least ${OPENING} points (this is ${points}).`;
  }
  return null;
}

/** What new sets (as tile ids) are worth towards the opening 30. */
export const openingPoints = melds => melds.reduce((sum, ids) => sum + (meldInfo(ids.map(id => TILE[id]))?.value ?? 0), 0);

// ── Actions ──────────────────────────────────────────────────────────────────
const nextSeat = (s, seat) => (seat + 1) % s.players;

function finishRound(s, outBy) {
  const left = s.hands.map(handValue);
  // Out: the winner. Stuck: the lowest hand (or hands) win
  const low = Math.min(...left);
  const won = outBy != null ? [outBy] : left.map((v, i) => (v === low ? i : -1)).filter(i => i >= 0);
  const pot = left.reduce((sum, v, i) => (won.includes(i) ? sum : sum + v), 0);
  const scores = left.map((v, i) => (won.includes(i) ? Math.round(pot / won.length) : -v));
  const totals = s.totals.map((t, i) => t + scores[i]);
  const last = s.round + 1 >= s.rounds;
  const top = Math.max(...totals);
  return {
    ...s, totals,
    history: [...s.history, scores],
    lastRound: { scores, left, outBy, won },
    phase: last ? 'gameOver' : 'roundOver',
    winners: last ? totals.map((t, i) => (t === top ? i : -1)).filter(i => i >= 0) : null,
  };
}

export function act(s, a) {
  if (a.type === 'play' || a.type === 'draw') {
    if (s.phase !== 'playing') throw new Error('The round is over.');
    if (a.seat !== s.turn) throw new Error('It\'s not your turn.');
  }
  switch (a.type) {
    case 'play': {
      const why = playProblem(s, a.seat, a.melds);
      if (why) throw new Error(why);
      const mine = new Set(s.hands[a.seat].map(t => t.id));
      const placed = a.melds.flat().filter(id => mine.has(id));
      const table = a.melds.map(ids => meldInfo(ids.map(id => TILE[id])).tiles);
      const hand = s.hands[a.seat].filter(t => !placed.includes(t.id));
      const next = {
        ...s, table,
        hands: s.hands.map((h, i) => (i === a.seat ? hand : h)),
        opened: s.opened.map((o, i) => o || i === a.seat),
        turn: nextSeat(s, a.seat), passes: 0, moveNo: s.moveNo + 1,
        lastMove: { seat: a.seat, kind: 'play', placed, count: placed.length, opening: !s.opened[a.seat] },
      };
      return hand.length ? next : finishRound({ ...next, turn: a.seat }, a.seat);
    }

    case 'draw': {
      if (!s.pool.length) {
        const passes = s.passes + 1;
        const next = { ...s, turn: nextSeat(s, a.seat), passes, moveNo: s.moveNo + 1, lastMove: { seat: a.seat, kind: 'pass' } };
        return passes >= s.players ? finishRound(next, null) : next;
      }
      const [tile, ...pool] = s.pool;
      return {
        ...s, pool,
        hands: s.hands.map((h, i) => (i === a.seat ? [...h, tile] : h)),
        turn: nextSeat(s, a.seat), passes: 0, moveNo: s.moveNo + 1,
        lastMove: { seat: a.seat, kind: 'draw', drawn: tile.id },
      };
    }

    case 'nextRound':
      if (s.phase !== 'roundOver') return s;
      return deal({ ...s, round: s.round + 1, first: nextSeat(s, s.first) });

    case 'newGame':
      if (s.phase !== 'gameOver') return s;
      return newGame({ players: s.players, rounds: s.rounds, first: nextSeat(s, s.first) });

    default:
      throw new Error(`Unknown action ${a.type}`);
  }
}

// ── Computer players ─────────────────────────────────────────────────────────
/** A robot's (or Suggest's) plan from what `seat` can see: { melds, played } or null (draw). */
export const planFor = (s, seat, level = 'hard') => planTurn(s.table, s.hands[seat], s.opened[seat], level);

export function robotAction(s, seat, level = 'medium') {
  const plan = planFor(s, seat, level);
  return plan ? { type: 'play', seat, melds: plan.melds } : { type: 'draw', seat };
}

/** "Phoebe plays 4 tiles", for the table. */
export function describeMove(m, names) {
  if (!m) return '';
  const who = names[m.seat], you = m.seat === 0;
  if (m.kind === 'draw') return `${who} ${you ? 'draw' : 'draws'} a tile${you && m.drawn ? ` (the ${tileName(TILE[m.drawn])})` : ''}.`;
  if (m.kind === 'pass') return `${who} ${you ? 'pass' : 'passes'} (the pool is empty).`;
  const tiles = `${m.count} tile${m.count > 1 ? 's' : ''}`;
  return m.opening ? `${who} ${you ? 'open' : 'opens'} with ${tiles}! 🎉` : `${who} ${you ? 'play' : 'plays'} ${tiles}.`;
}

// ── What each player may see ─────────────────────────────────────────────────
const hide = tiles => tiles.map(() => null);

/** Your own tiles and the table; the other hands and the pool stay face down. */
export function viewFor(s, seat) {
  const lastMove = s.lastMove?.drawn && s.lastMove.seat !== seat ? { ...s.lastMove, drawn: null } : s.lastMove;
  return {
    ...s,
    hands: s.phase === 'playing' ? s.hands.map((h, i) => (i === seat ? h : hide(h))) : s.hands,
    pool: hide(s.pool),
    lastMove,
  };
}

/** Turn a state (or view) round so that `seat` becomes seat 0 (the others in order after). */
export function rotate(s, seat) {
  if (!seat) return s;
  const n = s.players;
  const r = x => (x == null ? x : (x - seat + n) % n);
  const bySeat = a => a && a.map((_, i) => a[(i + seat) % n]);
  return {
    ...s,
    hands: bySeat(s.hands), opened: bySeat(s.opened), totals: bySeat(s.totals),
    history: s.history.map(bySeat),
    first: r(s.first), turn: r(s.turn),
    winners: s.winners && s.winners.map(r),
    lastMove: s.lastMove && { ...s.lastMove, seat: r(s.lastMove.seat) },
    lastRound: s.lastRound && {
      ...s.lastRound, scores: bySeat(s.lastRound.scores), left: bySeat(s.lastRound.left),
      outBy: r(s.lastRound.outBy), won: s.lastRound.won.map(r),
    },
  };
}
