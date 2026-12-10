/**
 * A whole game of Hand and Foot (four rounds) as a pure state machine, shared
 * by the single-player game (run in the browser) and play-together tables (run
 * on the server). The rules of a round are in handFootRules.js and the
 * computer players in handFootAI.js.
 *
 * Seats clockwise. Four players play in partnerships (side 0 = seats 0 & 2,
 * side 1 = seats 1 & 3); three play each for themselves (side = seat).
 * `act(state, action)` returns the
 * next state or throws an Error explaining why the move isn't allowed. Moves
 * name the acting seat (see handFootRules.js):
 *   { type: 'draw', seat }  { type: 'takePile', seat, ids }  { type: 'meld', seat, ids, rank?, target? }
 *   { type: 'undo', seat }  { type: 'discard', seat, id }
 *   { type: 'askOut', seat }  "may I go out?" — then it's the partner's move:
 *   { type: 'answerOut', seat, yes }  (Jones family rules: partners need permission to go out)
 *   { type: 'nextHand' }    { type: 'newGame' }
 *
 * A computer player plans its whole turn at once but plays it a step at a
 * time: the rest of the plan waits in `robotPlan`, which nobody is ever sent.
 */
import { dealRound, act as rulesAct, scoreHand, teamOf, couldGoOutNow, nextSeat, partnerOf, topOfPile, isNatural, isWild, ROUNDS, TAKE } from './handFootRules.js';
import { chooseDraw, choosePlay, chooseAnswer } from './handFootAI.js';

const MOVES = ['draw', 'takePile', 'meld', 'undo', 'discard', 'askOut'];

function deal({ players, scores, history, log = [], gameId }, round, dealer) {
  const s = dealRound({ players, round, dealer, scores });
  // The whole stock in order (the next card drawn first): with it a round can be replayed card
  // for card, played differently — secret, like the feet, until the round is over (see logFor)
  const dealt = { round, kind: 'deal', dealer, hands: s.hands.map(ids), feet: s.feet.map(ids), up: s.discard[0].id, stock: ids([...s.stock].reverse()) };
  return { ...s, gameId, history, log: [...log, dealt], moves: [], robotPlan: null, result: null, winners: null };
}

/** A name for this game, so its saved log is updated round by round rather than saved again. */
const gameId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function newGame({ players = 4, dealer = players - 1 } = {}) {
  return { ...deal({ players, scores: undefined, history: [] }, 0, dealer), gameId: gameId() };
}

// ── The move log ─────────────────────────────────────────────────────────────
/**
 * Every move of the game, so the players can look back over it (and check the computer
 * players play fair): the deal, each draw, pile taken, meld, discard and Undo, feet picked
 * up, "may I go out?", and what everyone was left holding when the hand ended. Cards are
 * named by id. What was secret at the time stays secret until the hand is over: see logFor.
 */
const ids = cards => cards.map(c => c.id);

function logEntries(before, after, seat, a) {
  const round = before.round;
  const coach = coachNotes(before, seat, a);
  const entry = (() => {
    switch (a.type) {
      case 'draw': return after.phase === 'over' && !after.drawn?.length ? { kind: 'stockOut' } : { kind: 'draw', cards: after.drawn ?? [] };
      case 'takePile': return { kind: 'takePile', cards: ids(before.discard.slice(-TAKE)), with: [...a.ids] };
      case 'meld': return { kind: 'meld', cards: [...a.ids], rank: a.ids.map(id => before.hands[seat].find(c => c.id === id)).find(c => c && isNatural(c))?.rank
        ?? (Number.isInteger(a.target) ? before.melds[teamOf(before, seat)][a.target]?.rank : a.rank) };
      case 'discard': return { kind: 'discard', cards: [a.id] };
      case 'answerOut': return { kind: 'answerOut', yes: !!a.yes, asker: before.turn };
      default: return { kind: a.type };              // undo, askOut
    }
  })();
  const out = [{ round, seat, ...entry, ...(coach && { coach }) }];
  if (!before.inFoot[seat] && after.inFoot[seat]) out.push({ round, seat, kind: 'foot', cards: ids(before.feet[seat]) });
  return out;
}

/**
 * What the coach notices about a choice, at the moment it's made (for the round's report:
 * see handFootCoach.js). Only from what the player could see — their own cards, the pile
 * and the melds — so it's fair advice, not hindsight. Null when there's nothing to say.
 *   draw:    the pile could have been taken (and the Hard computer player would have): { pile: [ids of the pair], size }
 *   discard: { wild } threw away a wild card; { meldable } it could have gone on one of the side's melds
 */
function coachNotes(s, seat, a) {
  try {
    if (a.type === 'draw' && s.phase === 'draw') {
      const best = chooseDraw(s, 'hard');
      return best.type === 'takePile' ? { pile: best.ids, size: Math.min(s.discard.length, TAKE) } : null;
    }
    if (a.type === 'discard' && s.phase === 'play') {
      const card = s.hands[seat].find(c => c.id === a.id);
      if (!card) return null;
      if (isWild(card)) return { wild: true };
      const team = teamOf(s, seat);
      // (a card of a rank the side has a meld of, once it's made its first meld, when keeping it was allowed)
      if (isNatural(card) && s.initialDone[team] && s.melds[team].some(m => m.rank === card.rank)) {
        try { rulesAct(s, { type: 'meld', ids: [card.id] }); return { meldable: true }; } catch { return null; }
      }
    }
  } catch { /* advice is never worth breaking a move for */ }
  return null;
}

/**
 * The log as `seat` may see it. While a hand is being played: of the deal, only their own
 * hand (feet are face down, theirs too); the cards others drew and the feet they picked up
 * are hidden (shown as null, so the count still shows). Once the hand is over, everything.
 */
export function logFor(s, seat) {
  const playing = s.phase === 'draw' || s.phase === 'play';
  const hide = cards => cards.map(() => null);
  return (s.log ?? []).map(e => {
    if (!playing || e.round !== s.round) return e;
    if (e.kind === 'deal') {
      const deal = { ...e };
      delete deal.stock;                               // (the stock's order is left out altogether)
      return { ...deal, hands: e.hands.map((h, i) => (i === seat ? h : hide(h))), feet: e.feet.map(hide) };
    }
    // (Coaching on others' choices would give their cards away: it waits for the round's end too)
    const { coach, ...rest } = e;
    const mine = e.seat === seat;
    if ((e.kind === 'draw' || e.kind === 'foot') && !mine) return { ...rest, cards: hide(e.cards) };
    return mine || !coach ? e : rest;
  });
}

// ── Queries ──────────────────────────────────────────────────────────────────
/**
 * The seat whose move it is (null between hands): the player whose turn it is —
 * or, while they're asking to go out, their partner. Phases: draw | play | handOver | gameOver.
 */
export const waitingFor = s => (s.phase !== 'draw' && s.phase !== 'play' ? null
  : s.outAsk === 'asking' ? partnerOf(s, s.turn) : s.turn);

/** What a move did, for "Phoebe takes the pile (7 cards) with the 9s!" */
function describe(before, after, seat, a) {
  const team = teamOf(before, seat);
  const foot = !before.inFoot[seat] && after.inFoot[seat];
  switch (a.type) {
    case 'draw': return { seat, kind: 'draw' };
    case 'takePile': return { seat, kind: 'takePile', count: Math.min(before.discard.length, TAKE), rank: topOfPile(before).rank };
    case 'meld': {
      const cards = a.ids.map(id => before.hands[seat].find(c => c.id === id)).filter(Boolean);
      const rank = cards.find(isNatural)?.rank ?? a.rank;
      const meld = after.melds[team].find(m => m.rank === rank && cards.every(c => m.cards.some(x => x.id === c.id)));
      // "finishes a book" only when this move takes it to 7 (cards added to a book later don't count)
      const book = !!meld && meld.cards.length >= 7 && meld.cards.length - cards.length < 7;
      return { seat, kind: 'meld', rank, count: cards.length, book, onBook: !!meld && !book && meld.cards.length - cards.length >= 7, foot };
    }
    case 'discard': return { seat, kind: 'discard', card: before.hands[seat].find(c => c.id === a.id), foot };
    case 'answerOut': return { seat, kind: 'answerOut', yes: !!a.yes, asker: before.turn };
    default: return { seat, kind: a.type };
  }
}

// ── Actions ──────────────────────────────────────────────────────────────────
export function act(s, a) {
  if (a.type === 'answerOut') {
    if (s.phase !== 'draw' && s.phase !== 'play') throw new Error('The hand is over.');
    if (s.outAsk !== 'asking') throw new Error('Nobody has asked to go out.');
    if (s.players !== 4 || a.seat !== partnerOf(s, s.turn)) throw new Error('Only their partner can answer that.');
    const next = rulesAct(s, { type: 'answerOut', yes: !!a.yes });
    return { ...next, moves: [describe(s, next, a.seat, a), ...s.moves].slice(0, 2), log: [...(s.log ?? []), ...logEntries(s, next, a.seat, a)] };
  }
  if (MOVES.includes(a.type)) {
    if (s.phase !== 'draw' && s.phase !== 'play') throw new Error('The hand is over.');
    if (a.seat !== s.turn) throw new Error('It\'s not your turn.');
    const { seat, plan, ...move } = a;
    const next = rulesAct(s, move);
    const moved = {
      ...next,
      moves: [describe(s, next, seat, a), ...s.moves].slice(0, 2),     // the latest move, and the one before
      log: [...(s.log ?? []), ...logEntries(s, next, seat, a)],
      robotPlan: Array.isArray(plan) && plan.length && next.phase === 'play' ? { seat, steps: plan } : null,
    };
    return next.phase === 'over' ? finishHand(moved) : moved;
  }
  switch (a.type) {
    case 'nextHand':
      if (s.phase !== 'handOver') return s;
      return deal(s, s.round + 1, nextSeat(s, s.dealer));
    case 'newGame':
      if (s.phase !== 'gameOver') return s;
      return newGame({ players: s.players, dealer: nextSeat(s, s.dealer) });
    default:
      throw new Error(`Unknown action ${a.type}`);
  }
}

function finishHand(s) {
  const res = scoreHand(s);
  const scores = s.scores.map((total, side) => total + res[side].total);
  const last = s.round + 1 >= ROUNDS;
  const best = Math.max(...scores);
  // What everyone was left holding (it counts against them)
  const ended = { round: s.round, kind: 'end', outBy: s.outBy, left: s.hands.map((h, seat) => ids([...h, ...s.feet[seat]])), totals: res.map(r => r.total),
    books: res.map(r => ({ clean: r.clean, dirty: r.dirty })) };
  return {
    ...s, scores, robotPlan: null,
    log: [...(s.log ?? []), ended],
    history: [...s.history, res.map(r => r.total)],
    result: { res, outBy: s.outBy },
    phase: last ? 'gameOver' : 'handOver',
    winners: last ? scores.map((t, side) => (t === best ? side : -1)).filter(side => side >= 0) : null,
  };
}

// ── Computer players ─────────────────────────────────────────────────────────
const works = (s, step) => { try { rulesAct(s, step); return true; } catch { return false; } };

/** This turn's plan if the partner said yes — when it goes out (otherwise null). */
function goingOutPlan(s, seat, level, bold) {
  const steps = choosePlay({ ...s, outAsk: 'yes' }, level, bold);
  let cur = { ...s, outAsk: 'yes' };
  for (const step of steps) {
    try { cur = rulesAct(cur, step); } catch { return null; }
  }
  return cur.phase === 'over' && cur.outBy === seat ? steps : null;
}

/** The next step of a computer player's turn (or its answer, when its partner asks to go out). */
export function robotAction(s, seat, level, style) {
  const bold = style?.bold ?? 0;
  if (s.outAsk === 'asking') return { type: 'answerOut', seat, yes: chooseAnswer(s, seat, level, bold) };
  if (s.phase === 'draw') return { ...chooseDraw(s, level, bold), seat };
  // Partners ask before going out (Jones family rules) — which they may do once they could go
  // out this turn. (When the rules can't tell that, with a big hand, books this turn finishes
  // get made first, and they ask after)
  if (s.players === 4 && !s.outAsk && s.inFoot[seat]) {
    const outPlan = goingOutPlan(s, seat, level, bold);
    if (outPlan && couldGoOutNow(s)) return { type: 'askOut', seat };
    if (outPlan && works(s, outPlan[0])) return { ...outPlan[0], seat, plan: [] };
  }
  let steps = s.robotPlan?.seat === seat ? s.robotPlan.steps : null;
  if (!steps?.length || !works(s, steps[0])) steps = choosePlay(s, level, bold);     // plan (or re-plan) the turn
  if (!steps.length) return { type: 'undo', seat };        // no way to finish (after taking the pile): put it back and draw
  const [step, ...rest] = steps;
  return { ...step, seat, plan: rest };
}

// ── What each player may see ─────────────────────────────────────────────────
/** Only your own hand. Feet stay face down (yours too, until you pick it up), and so does the stock. */
export function viewFor(s, seat) {
  const hide = cards => cards.map(() => null);
  return {
    ...s,
    robotPlan: undefined, turnStart: undefined,          // (left out when sent)
    drawn: s.turn === seat ? s.drawn ?? [] : [],         // (what someone else drew stays secret)
    log: logFor(s, seat),
    hands: s.hands.map((h, i) => (i === seat ? h : hide(h))),
    feet: s.feet.map(hide),
    stock: hide(s.stock),
  };
}

/**
 * Turn a state (or view) round so that `seat` becomes seat 0 (and so side 0).
 * With partners the two sides swap when `seat` is odd; playing alone, sides
 * turn round with the seats.
 */
export function rotate(s, seat) {
  if (!seat) return s;
  const n = s.players;
  const r = x => (x == null ? x : (x - seat + n) % n);
  const arr = a => a.map((_, i) => a[(i + seat) % n]);
  const teams = a => (!a ? a : n === 4 ? (seat % 2 ? [a[1], a[0]] : a) : arr(a));
  const side = t => (n === 4 ? (seat % 2 ? 1 - t : t) : r(t));
  return {
    ...s,
    turn: r(s.turn), dealer: r(s.dealer), outBy: r(s.outBy),
    hands: arr(s.hands), feet: arr(s.feet), inFoot: arr(s.inFoot),
    melds: teams(s.melds), initialDone: teams(s.initialDone), scores: teams(s.scores),
    history: s.history.map(teams),
    log: (s.log ?? []).map(e => ({
      ...e,
      ...(e.seat != null && { seat: r(e.seat) }),
      ...(e.asker != null && { asker: r(e.asker) }),
      ...(e.hands && { hands: arr(e.hands), feet: arr(e.feet) }),
      ...(e.left && { left: arr(e.left), totals: teams(e.totals), books: e.books && teams(e.books), outBy: r(e.outBy) }),
    })),
    discardLog: s.discardLog.map(d => ({ ...d, seat: r(d.seat) })),
    moves: s.moves.map(m => ({ ...m, seat: r(m.seat), ...(m.asker != null && { asker: r(m.asker) }) })),
    result: s.result && { res: teams(s.result.res), outBy: r(s.result.outBy) },
    winners: s.winners && s.winners.map(side).sort(),
  };
}
