/**
 * Scenic Rails for two to four players, as a pure state machine shared by the
 * single-player game (run in the browser) and play-together tables (run on the
 * server).
 *
 * Everyone has secret trips to make between two places. On your turn do one thing:
 * take two train cards (a wild one from the open cards counts as both), lay a
 * track by paying cards of its colour, or take more trips. When someone is down
 * to two trains or fewer, everyone (them too) has one more turn. Trips made
 * score points and trips missed lose them; the longest unbroken line scores 10.
 *
 * `act(state, action)` returns the next state or throws an Error whose message
 * explains why the move isn't allowed:
 *   { type: 'keep', seat, trips: [id…] }       which of the trips offered to keep
 *   { type: 'draw', seat, from }               an open card (0 to 4), or 'deck'
 *   { type: 'lay', seat, route, color }        pay with this colour (and wild cards to make it up)
 *   { type: 'trips', seat }                    look at three more trips
 *   { type: 'pass', seat }                     only when there's nothing else you can do
 *   { type: 'newGame' }
 */
import { ROUTES, TRIPS, COLORS, NEAR, distancesFrom } from './parks.js';

export const WILD = 'wild';
export const CARDS = [...COLORS, WILD];
export const TRAIN_CHOICES = [25, 40];
export const POINTS = [0, 1, 2, 4, 7, 10, 15];           // for a track of each length
export const LONGEST_BONUS = 10;

const shuffle = list => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};

export function newGame({ players = 2, trains = 25, first = 0, wins } = {}) {
  let deck = shuffle([...COLORS.flatMap(c => Array(12).fill(c)), ...Array(14).fill(WILD)]);
  const hands = Array.from({ length: players }, (_, i) => deck.slice(i * 4, i * 4 + 4));
  deck = deck.slice(players * 4);
  const pile = shuffle(TRIPS.map(t => t.id));
  const offers = Array.from({ length: players }, (_, i) => pile.slice(i * 3, i * 3 + 3));
  return refill({
    players, startTrains: trains, first, turn: first,
    phase: 'choosing',                             // choosing (everyone's first trips) → playing → gameOver
    deck, discard: [], open: Array(5).fill(null), hands,
    trips: Array.from({ length: players }, () => []), offers, pile: pile.slice(players * 3),
    owner: Array(ROUTES.length).fill(null),        // who has laid each track
    trains: Array(players).fill(trains), scores: Array(players).fill(0),
    drawn: 0,                                      // cards taken so far this turn
    turnsLeft: null,                               // once someone's nearly out of trains
    last: null, moveNo: 0,                         // the last thing that happened, for everyone to see
    got: null,                                     // the last card taken from the deck, for its owner to see
    result: null, winner: null, wins: wins ?? Array(players).fill(0),
  });
}

// ── Cards ────────────────────────────────────────────────────────────────────
/** Fill the gaps in the open cards. Three wild ones showing? All five are swept away and dealt again. */
function refill(s) {
  let { deck, discard, open } = s;
  const take = () => {
    if (!deck.length && discard.length) { deck = shuffle(discard); discard = []; }
    if (!deck.length) return null;
    const [card, ...rest] = deck;
    deck = rest;
    return card;
  };
  open = open.map(c => c ?? take());
  for (let n = 0; n < 5 && open.filter(c => c === WILD).length >= 3 && [...deck, ...discard].some(c => c !== WILD); n++) {
    discard = [...discard, ...open.filter(Boolean)];
    open = open.map(() => null).map(take);
  }
  return { ...s, deck, discard, open };
}
export const cardsLeft = s => s.deck.length + s.discard.length;
export const countCards = hand => Object.fromEntries(CARDS.map(c => [c, hand.filter(x => x === c).length]));

// ── Queries ──────────────────────────────────────────────────────────────────
/** Everyone who has a choice to make now. */
export const waitingOn = s => (s.phase === 'choosing' ? s.offers.map((o, i) => (o ? i : -1)).filter(i => i >= 0) : s.phase === 'playing' ? [s.turn] : []);
export const waitingFor = s => waitingOn(s)[0] ?? null;
/** The fewest you must keep of the trips you're looking at. */
export const mustKeep = s => (s.phase === 'choosing' ? 2 : 1);

/** Why this player can't lay this track (whatever cards they have), or null. With two or three playing, only one of a pair may be used. */
export function blocked(s, seat, id) {
  const r = ROUTES[id];
  if (s.owner[id] !== null) return 'That track has been laid already.';
  if (r.twin !== null && s.owner[r.twin] === seat) return 'You\'ve laid the track beside it.';
  if (r.twin !== null && s.owner[r.twin] !== null && s.players < 4) return 'Only one of a pair can be laid with two or three playing.';
  if (s.trains[seat] < r.n) return 'You don\'t have enough trains left.';
  return null;
}
/** The ways this player could pay for a track: [{ color, wild }], how many wild cards each would use, fewest first. */
export function waysToPay(s, seat, id) {
  if (blocked(s, seat, id)) return [];
  const { n, color } = ROUTES[id], have = countCards(s.hands[seat]);
  const ways = (color ? [color] : COLORS).filter(c => have[c] > 0 && have[c] + have[WILD] >= n).map(c => ({ color: c, wild: Math.max(0, n - have[c]) }));
  if (!ways.length && have[WILD] >= n) ways.push({ color: WILD, wild: n });
  return ways.sort((a, b) => a.wild - b.wild);
}
const canLay = (s, seat) => ROUTES.some(r => waysToPay(s, seat, r.id).length);
/** Nothing to draw, lay or look at? Then (and only then) you may pass. */
export const mustPass = (s, seat) => !s.drawn && !s.offers[seat] && !s.open.some(Boolean) && !cardsLeft(s) && !s.pile.length && !canLay(s, seat);

/** Every place this player's line reaches from here. */
function reach(owner, seat, from) {
  const seen = new Set([from]), todo = [from];
  while (todo.length) {
    const at = todo.pop();
    for (const r of NEAR[at]) {
      const to = r.a === at ? r.b : r.a;
      if (owner[r.id] === seat && !seen.has(to)) { seen.add(to); todo.push(to); }
    }
  }
  return seen;
}
export const tripMade = (s, seat, id) => reach(s.owner, seat, TRIPS[id].a).has(TRIPS[id].b);

/** A player's longest line that uses no track twice: { length, routes }. */
export function longestLine(owner, seat) {
  const mine = ROUTES.filter(r => owner[r.id] === seat), near = {};
  for (const r of mine) { (near[r.a] ??= []).push(r); (near[r.b] ??= []).push(r); }
  let best = { length: 0, routes: [] };
  const used = new Set();
  const walk = (at, length) => {
    if (length > best.length) best = { length, routes: [...used] };
    for (const r of near[at]) {
      if (used.has(r.id)) continue;
      used.add(r.id);
      walk(r.a === at ? r.b : r.a, length + r.n);
      used.delete(r.id);
    }
  };
  for (const at of Object.keys(near)) walk(at, 0);
  return best;
}

// ── Actions ──────────────────────────────────────────────────────────────────
function endTurn(s) {
  let { turnsLeft } = s;
  if (turnsLeft !== null) turnsLeft -= 1;
  else if (s.trains[s.turn] <= 2) turnsLeft = s.players;
  const next = { ...s, drawn: 0, turnsLeft, turn: (s.turn + 1) % s.players };
  return turnsLeft === 0 ? finish(next) : next;
}

function finish(s) {
  const seats = s.hands.map((_, i) => i);
  const lines = seats.map(i => longestLine(s.owner, i)), most = Math.max(...lines.map(l => l.length));
  const rows = seats.map(i => {
    const made = s.trips[i].filter(id => tripMade(s, i, id)), missed = s.trips[i].filter(id => !made.includes(id));
    const sum = ids => ids.reduce((n, id) => n + TRIPS[id].points, 0);
    const longest = most > 0 && lines[i].length === most ? LONGEST_BONUS : 0;
    return { tracks: s.scores[i], made: made.length, trips: sum(made) - sum(missed), line: lines[i].length, longest, total: s.scores[i] + sum(made) - sum(missed) + longest };
  });
  // Level? Then whoever made more trips, then the longer line
  const order = [...seats].sort((a, b) => rows[b].total - rows[a].total || rows[b].made - rows[a].made || rows[b].line - rows[a].line);
  const [winner] = order;
  return {
    ...s, phase: 'gameOver', result: { rows, order, lines: lines.map(l => l.routes) }, winner, scores: rows.map(r => r.total),
    wins: s.wins.map((n, i) => (i === winner ? n + 1 : n)),
  };
}

export function act(s, a) {
  if (a.type === 'newGame') {
    return s.phase === 'gameOver' ? newGame({ players: s.players, trains: s.startTrains, first: (s.first + 1) % s.players, wins: s.wins }) : s;
  }
  const { seat } = a;
  if (s.phase === 'gameOver') throw new Error('The game is over.');
  if (!waitingOn(s).includes(seat)) throw new Error(s.phase === 'choosing' ? 'You\'ve chosen your trips.' : 'It\'s not your turn.');
  const note = extra => ({ last: { seat, type: a.type, ...extra }, moveNo: s.moveNo + 1, got: null });
  const setAt = (list, value) => list.map((x, i) => (i === seat ? value : x));

  if (a.type === 'keep') {
    const offer = s.offers[seat];
    if (!offer) throw new Error('There are no trips to choose from.');
    const keep = [...new Set(Array.isArray(a.trips) ? a.trips : [])];
    if (!keep.every(id => offer.includes(id))) throw new Error('Choose from the trips you were offered.');
    if (keep.length < Math.min(mustKeep(s), offer.length)) throw new Error(`Keep at least ${mustKeep(s) === 2 ? 'two' : 'one'}.`);
    const next = {
      ...s, ...note({ n: keep.length }), trips: setAt(s.trips, [...s.trips[seat], ...keep]), offers: setAt(s.offers, null),
      pile: [...s.pile, ...offer.filter(id => !keep.includes(id))],
    };
    if (s.phase === 'playing') return endTurn(next);
    return next.offers.every(o => !o) ? { ...next, phase: 'playing' } : next;
  }
  if (s.phase === 'choosing') throw new Error('First choose which trips to keep.');
  if (s.offers[seat]) throw new Error('First choose which trips to keep.');
  if (s.drawn && a.type !== 'draw') throw new Error('Take your second card first.');

  switch (a.type) {
    case 'draw': {
      let next, card, whole = false;
      if (a.from === 'deck') {
        const full = s.deck.length ? s : { ...s, deck: shuffle(s.discard), discard: [] };
        if (!full.deck.length) throw new Error('There are no cards left to draw.');
        [card] = full.deck;
        next = { ...full, deck: full.deck.slice(1) };
      } else {
        card = Number.isInteger(a.from) ? s.open[a.from] : null;
        if (!card) throw new Error('There\'s no card there.');
        if (card === WILD && s.drawn) throw new Error('A wild card from the open ones counts as both cards, so it can only be your first.');
        whole = card === WILD;
        next = refill({ ...s, open: s.open.map((c, i) => (i === a.from ? null : c)) });
      }
      next = { ...next, ...note({ card: a.from === 'deck' ? null : card }), got: a.from === 'deck' ? card : null, hands: setAt(s.hands, [...s.hands[seat], card]), drawn: s.drawn + 1 };
      // (No second card to be had? Then that's the turn)
      const more = cardsLeft(next) || next.open.some(c => c && c !== WILD);
      return whole || next.drawn === 2 || !more ? endTurn(next) : next;
    }
    case 'lay': {
      const r = ROUTES[a.route];
      if (!r) throw new Error('There\'s no such track.');
      const why = blocked(s, seat, r.id);
      if (why) throw new Error(why);
      const way = waysToPay(s, seat, r.id).find(w => w.color === a.color);
      if (!way) throw new Error(r.color ? `You need ${r.n} ${r.color} cards (wild ones count).` : `You need ${r.n} cards of one color (wild ones count).`);
      const paid = [...Array(r.n - way.wild).fill(way.color), ...Array(way.wild).fill(WILD)];
      const hand = [...s.hands[seat]];
      for (const c of paid) hand.splice(hand.indexOf(c), 1);
      return endTurn(refill({
        ...s, ...note({ route: r.id, points: POINTS[r.n] }), hands: setAt(s.hands, hand), discard: [...s.discard, ...paid], owner: s.owner.map((o, i) => (i === r.id ? seat : o)),
        trains: setAt(s.trains, s.trains[seat] - r.n), scores: setAt(s.scores, s.scores[seat] + POINTS[r.n]),
      }));
    }
    case 'trips':
      if (!s.pile.length) throw new Error('There are no more trips.');
      return { ...s, ...note(), offers: setAt(s.offers, s.pile.slice(0, 3)), pile: s.pile.slice(3) };
    case 'pass':
      if (!mustPass(s, seat)) throw new Error('You can only pass when there\'s nothing else you can do.');
      return endTurn({ ...s, ...note() });
    default:
      throw new Error(`Unknown action ${a.type}`);
  }
}

// ── Computer players ─────────────────────────────────────────────────────────
/** The cheapest way to make these trips with what's still free (Hard would sooner go by long tracks, which score more): { routes (still to lay), cost, made: how many trips it makes }. */
function plan(s, seat, trips, level) {
  const planned = new Set();
  const cost = r => (s.owner[r.id] === seat || planned.has(r.id) ? 0 : s.owner[r.id] !== null || blocked({ ...s, trains: s.trains.map(() => 99) }, seat, r.id) ? Infinity : level === 'hard' ? r.n - POINTS[r.n] * 0.12 : r.n);
  let spare = s.trains[seat], total = 0;
  const made = [];
  for (const id of trips) {
    const { a, b } = TRIPS[id], { dist, via } = distancesFrom(a, cost);
    if (dist[b] === undefined || dist[b] === Infinity) continue;
    const path = [];
    for (let at = b; at !== a;) { const r = via[at]; if (cost(r) !== 0) path.push(r); at = r.a === at ? r.b : r.a; }
    const track = path.reduce((n, r) => n + r.n, 0);
    if (track > spare) continue;                           // can't be done (any more)
    made.push(id);
    spare -= track;
    total += track;
    for (const r of path) planned.add(r.id);
  }
  return { routes: [...planned].map(id => ROUTES[id]), cost: total, made };
}
/** The best set of these trips to go for: most points for the trains it takes. */
function bestSet(s, seat, held, offer, least, level) {
  let best = null;
  for (let mask = 1; mask < 1 << offer.length; mask++) {
    const keep = offer.filter((_, i) => mask & (1 << i));
    if (keep.length < least || (level === 'medium' && keep.length > least)) continue;
    const { cost, made } = plan(s, seat, [...held, ...keep].sort((a, b) => TRIPS[b].points - TRIPS[a].points), level);
    const points = [...held, ...keep].reduce((n, id) => n + (made.includes(id) ? 1 : -1) * TRIPS[id].points, 0);
    // Leave some room to be blocked: a plan that takes every last train rarely works. (Hard may keep all three)
    const tight = Math.max(0, cost - s.trains[seat] * (level === 'hard' ? 0.55 : 0.65));
    const worth = points - cost * 0.35 - tight * 2.5;
    if (!best || worth > best.worth) best = { keep, worth };
  }
  return best;
}

export function robotAction(s, seat, level = 'medium', style, rng = Math.random) {
  const bold = style?.bold ?? 0, mine = s.trips[seat], offer = s.offers[seat], trains = s.trains[seat];
  if (offer) {
    const least = Math.min(mustKeep(s), offer.length);
    if (level === 'easy') return { type: 'keep', seat, trips: [...offer].sort((a, b) => TRIPS[a].points - TRIPS[b].points).slice(0, least) };
    return { type: 'keep', seat, trips: bestSet(s, seat, mine, offer, least, level).keep };
  }
  const have = countCards(s.hands[seat]);
  const open = mine.filter(id => !tripMade(s, seat, id)).sort((a, b) => TRIPS[b].points - TRIPS[a].points);
  const { routes: wanted } = plan(s, seat, open, level);
  const pay = r => waysToPay(s, seat, r.id);
  const lay = (r, way = bestWay(r)) => ({ type: 'lay', seat, route: r.id, color: way.color });
  // Paying for an "any colour" track: not with a colour another track needs, and saving the wild ones
  const needed = Object.fromEntries(COLORS.map(c => [c, Math.max(0, ...wanted.filter(r => r.color === c).map(r => r.n))]));
  const bestWay = r => [...pay(r)].sort((a, b) => score(b) - score(a))[0];
  const score = w => -w.wild * 2 - (needed[w.color] ? 3 : 0) + (have[w.color] ?? 0) * 0.3;
  const nearEnd = s.turnsLeft !== null || Math.min(...s.trains) <= (level === 'hard' ? 4 : 6);

  if (!s.drawn) {
    if (level === 'easy' && rng() < 0.1) {
      // Lays whatever catches its eye
      const any = ROUTES.filter(r => pay(r).length);
      if (any.length) return lay(any[Math.floor(rng() * any.length)]);
    }
    const ready = wanted.filter(r => pay(r).length);
    if (ready.length) {
      // The ones likeliest to be taken first: those with no track beside them, that others are building towards
      const urge = r => {
        if (level !== 'hard') return r.n + rng() * 3;
        const busy = [r.a, r.b].reduce((n, p) => n + NEAR[p].filter(x => s.owner[x.id] !== null && s.owner[x.id] !== seat).length, 0);
        return r.n + busy * 1.2 + (r.twin === null ? 1.5 : 0) + (r.n <= 2 ? 1 : 0) - bestWay(r).wild * 0.8;
      };
      const [next] = [...ready].sort((a, b) => urge(b) - urge(a));
      // Medium uses whichever cards it has most of, even if another track needs them; Hard thinks ahead
      return lay(next, level === 'hard' ? bestWay(next) : [...pay(next)].sort((a, b) => have[b.color] - have[a.color])[0]);
    }
    if (!wanted.length || nearEnd) {
      // Every trip made (or out of reach): more trips if there's time for them…
      const time = trains - 16 + bold * 3;
      if (!wanted.length && !nearEnd && level === 'hard' && time > 0 && s.pile.length && Math.min(...s.trains) > 9) return { type: 'trips', seat };
      // …otherwise, points for track, longest first
      const any = ROUTES.filter(r => pay(r).length && (r.n >= (level === 'hard' ? 4 : 2) || nearEnd || s.hands[seat].length > 12)).sort((a, b) => b.n - a.n);
      if (any.length) return lay(any[0]);
    }
  }
  // Take cards: the ones we're closest to having enough of
  const goals = wanted.length ? wanted : ROUTES.filter(r => r.n >= 4 && !blocked(s, seat, r.id));
  const value = Object.fromEntries(COLORS.map(c => [c, 0]));
  for (const r of goals) {
    const best = Math.max(...COLORS.map(c => have[c]));
    for (const c of r.color ? [r.color] : COLORS.filter(x => have[x] === best)) {
      const short = r.n - have[c];
      if (short > 0) value[c] = Math.max(value[c], (r.n + 2) / (short + 1) * (r.color ? 1 : 0.6));
    }
  }
  const options = s.open.map((c, from) => ({ c, from })).filter(o => o.c && (o.c !== WILD || !s.drawn));
  const worth = o => (o.c === WILD ? (level === 'easy' ? 1 : 1.9 + Math.max(...Object.values(value)) * 0.25) : value[o.c]) + rng() * { easy: 1.7, medium: 1.4, hard: 0.05 }[level];
  const [best] = options.map(o => ({ ...o, worth: worth(o) })).sort((a, b) => b.worth - a.worth);
  if (best && (best.worth > (level === 'hard' ? 1 : 1.5) || !cardsLeft(s))) return { type: 'draw', seat, from: best.from };
  if (cardsLeft(s)) return { type: 'draw', seat, from: 'deck' };
  // Nothing to draw: anything at all
  const any = ROUTES.filter(r => !s.drawn && pay(r).length).sort((a, b) => b.n - a.n);
  if (any.length) return lay(any[0]);
  return s.pile.length ? { type: 'trips', seat } : { type: 'pass', seat };
}

// ── What each player may see ─────────────────────────────────────────────────
/** Your own cards and trips (everyone's trips at the end), and how many the others have. The deck only as how many are in it. */
export function viewFor(s, seat) {
  const hide = list => list.map(() => null), over = s.phase === 'gameOver';
  return {
    ...s, deck: hide(s.deck), pile: hide(s.pile),
    hands: s.hands.map((h, i) => (i === seat ? h : hide(h))), trips: over ? s.trips : s.trips.map((t, i) => (i === seat ? t : hide(t))),
    offers: s.offers.map((o, i) => (i === seat || !o ? o : hide(o))), got: s.last?.seat === seat ? s.got : null,
  };
}

/** Turn a view round so that `seat` becomes seat 0, the others in order after. */
export function rotate(s, seat) {
  if (!seat) return s;
  const n = s.players;
  const r = x => (x == null ? x : (x - seat + n) % n);
  const bySeat = a => a.map((_, i) => a[(i + seat) % n]);
  return {
    ...s, first: r(s.first), turn: r(s.turn), winner: r(s.winner), owner: s.owner.map(r), last: s.last && { ...s.last, seat: r(s.last.seat) },
    hands: bySeat(s.hands), trips: bySeat(s.trips), offers: bySeat(s.offers), trains: bySeat(s.trains), scores: bySeat(s.scores), wins: bySeat(s.wins),
    result: s.result && { rows: bySeat(s.result.rows), order: s.result.order.map(r), lines: bySeat(s.result.lines) },
  };
}
