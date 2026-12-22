/**
 * A game of Word Tiles for two to four players, as a pure state machine shared
 * by the single-player game (run in the browser) and play-together tables (run
 * on the server). The board, scoring and word-finding are in tilesRules.js.
 *
 * Everyone holds seven tiles. On your turn, put tiles on the board to make a
 * word joined to those already there, or swap some, or pass. The game ends
 * when the bag is empty and someone plays their last tile (they score what
 * everyone else has left), or when everyone passes or swaps twice running.
 *
 * `act(state, action)` returns the next state or throws an Error whose message
 * explains why the move isn't allowed (a word that isn't in the dictionary
 * just comes back: it doesn't cost you your turn):
 *   { type: 'place', seat, tiles: [{ id, at, letter }] }   letter: for a blank
 *   { type: 'swap', seat, ids }
 *   { type: 'pass', seat }
 *   { type: 'newGame' }
 */
import { shuffle } from '../../utils/cardEngine.js';
import { SIZE, RACK, allTiles, judge, findPlays, withTiles, rackPoints } from './tilesRules.js';

let dictionary = null, open = null;
/** Give it the dictionary, or a function that makes it when it's first needed. */
export function setDictionary(d) { if (typeof d === 'function') { open = d; dictionary = null; } else dictionary = d; }
const dict = () => (dictionary ??= open());

export function newGame({ players = 2, first = 0, wins, game = 0, bag = shuffle(allTiles()) } = {}) {
  return {
    players, game, first, turn: first, phase: 'playing',
    board: Array(SIZE * SIZE).fill(null),
    racks: Array.from({ length: players }, (_, i) => bag.slice(i * RACK, (i + 1) * RACK)),
    bag: bag.slice(players * RACK),
    scores: Array(players).fill(0), idle: 0, moveNo: 0, last: null, log: [],
    winners: null, leftover: null, wins: wins ?? Array(players).fill(0),
  };
}

export const waitingFor = s => (s.phase === 'playing' ? s.turn : null);

/** Ends the turn (and the game, if that's it). */
function moveOn(s, last, scored) {
  const seat = s.turn;
  const next = {
    ...s, last, log: [...s.log, { seat, kind: last.kind, word: last.words?.[0].word, score: last.score }].slice(-60),
    turn: (seat + 1) % s.players, moveNo: s.moveNo + 1, idle: scored ? 0 : s.idle + 1,
  };
  const out = !next.bag.length && !next.racks[seat].length;
  if (!out && next.idle < s.players * 2) return next;
  const left = next.racks.map(rackPoints);
  const all = left.reduce((a, b) => a + b, 0);
  const leftover = left.map((n, i) => (out && i === seat ? all : -n));
  const scores = next.scores.map((n, i) => n + leftover[i]);
  const top = Math.max(...scores);
  const winners = scores.map((n, i) => (n === top ? i : -1)).filter(i => i >= 0);
  return { ...next, phase: 'gameOver', scores, leftover, winners, wins: s.wins.map((n, i) => n + (winners.includes(i) ? 1 : 0)) };
}

export function act(s, a) {
  if (['place', 'swap', 'pass'].includes(a.type)) {
    if (s.phase !== 'playing') throw new Error('The game is over.');
    if (a.seat !== s.turn) throw new Error('It\'s not your turn.');
  }
  const rack = s.racks[a.seat];
  const newRack = (keep, taken) => s.racks.map((r, i) => (i === a.seat ? [...keep, ...taken] : r));
  switch (a.type) {
    case 'place': {
      if (!Array.isArray(a.tiles) || new Set(a.tiles.map(t => t?.id)).size !== a.tiles.length) throw new Error('Something went wrong with those tiles: try again.');
      const play = a.tiles.map(t => {
        const own = rack.find(x => x.id === t.id);
        if (!own) throw new Error('That tile isn\'t in your rack.');
        return { id: own.id, at: t.at, letter: own.letter ?? t.letter, blank: !own.letter };
      });
      const { words, score } = judge(s.board, play);
      const wrong = words.filter(w => !dict().has(w.word)).map(w => w.word.toUpperCase());
      if (wrong.length) throw new Error(`${wrong.join(' and ')} ${wrong.length > 1 ? 'aren\'t' : 'isn\'t'} in the dictionary.`);
      const board = [...s.board];
      for (const t of play) board[t.at] = { id: t.id, letter: t.letter, blank: t.blank };
      const ids = new Set(play.map(t => t.id));
      return moveOn({
        ...s, board, racks: newRack(rack.filter(t => !ids.has(t.id)), s.bag.slice(0, play.length)), bag: s.bag.slice(play.length),
        scores: s.scores.map((n, i) => (i === a.seat ? n + score : n)),
      }, { seat: a.seat, kind: 'place', words: words.map(w => ({ word: w.word, score: w.score })), score, cells: play.map(t => t.at), all: play.length === RACK }, true);
    }
    case 'swap': {
      const ids = new Set(Array.isArray(a.ids) ? a.ids : []);
      const back = rack.filter(t => ids.has(t.id));
      if (!back.length || back.length !== ids.size) throw new Error('Choose the tiles you want to swap.');
      if (back.length > s.bag.length) throw new Error(s.bag.length ? `There are only ${s.bag.length} tiles left in the bag.` : 'The bag is empty, so you can\'t swap.');
      return moveOn({
        ...s, racks: newRack(rack.filter(t => !ids.has(t.id)), s.bag.slice(0, back.length)), bag: shuffle([...s.bag.slice(back.length), ...back]),
      }, { seat: a.seat, kind: 'swap', n: back.length, score: 0 }, false);
    }
    case 'pass':
      return moveOn(s, { seat: a.seat, kind: 'pass', score: 0 }, false);
    case 'newGame':
      if (s.phase !== 'gameOver') return s;
      return newGame({ players: s.players, game: s.game + 1, first: (s.first + 1) % s.players, wins: s.wins });
    default:
      throw new Error(`Unknown action ${a.type}`);
  }
}

// ── Computer players ─────────────────────────────────────────────────────────
/** How good the tiles kept are for next time: a balance of vowels, blanks and an S, and no doubles or a lonely Q. */
function keepWorth(rack, play) {
  const used = new Set(withTiles(rack, play).map(t => t.id));
  const kept = rack.filter(t => !used.has(t.id));
  const vowels = kept.filter(t => t.letter && 'aeiou'.includes(t.letter)).length;
  const doubles = kept.length - new Set(kept.map(t => t.letter)).size;
  return kept.reduce((n, t) => n + (!t.letter ? 22 : t.letter === 's' ? 7 : t.letter === 'q' ? -8 : 'vwuj'.includes(t.letter) ? -2 : 0), 0)
    - Math.abs(vowels - (kept.length - vowels)) * 1.2 - doubles * 2.5;
}

/** Good plays using only everyday words, best first: for Suggest, and the easier robots. */
export function commonPlays(board, rack, d) {
  return findPlays(board, rack, d).filter(p => d.isCommon(p.word)).sort((a, b) => b.score - a.score);
}

export function robotAction(s, seat, level = 'medium') {
  const d = dict(), rack = s.racks[seat];
  let pick;
  if (level === 'hard') {
    const plays = findPlays(s.board, rack, d).sort((a, b) => b.score - a.score).slice(0, 150);
    const late = s.bag.length < RACK;                        // near the end only points matter
    pick = plays.map(p => ({ p, worth: p.score + (late ? 0 : keepWorth(rack, p.play)) })).sort((a, b) => b.worth - a.worth)[0]?.p;
  } else {
    const plays = commonPlays(s.board, rack, d);
    // Medium: one of its better words. Easy: a short word, seldom a big score
    const from = level === 'medium' ? plays.slice(0, 6) : plays.filter(p => p.word.length <= 5 && p.score <= 20).slice(0, 40);
    pick = from[Math.floor(Math.random() * from.length)] ?? plays.at(-1);
  }
  if (pick) return { type: 'place', seat, tiles: withTiles(rack, pick.play).map(({ id, at, letter }) => ({ id, at, letter })) };
  if (s.bag.length >= RACK) return { type: 'swap', seat, ids: rack.map(t => t.id) };
  return { type: 'pass', seat };
}

// ── What each player may see ─────────────────────────────────────────────────
const hide = tiles => tiles.map(() => null);

/** Your own rack (everyone's, once the game is over); the bag only as how many are in it. */
export const viewFor = (s, seat) => ({
  ...s, racks: s.phase === 'playing' ? s.racks.map((r, i) => (i === seat ? r : hide(r))) : s.racks, bag: hide(s.bag),
});

export function rotate(s, seat) {
  if (!seat) return s;
  const n = s.players;
  const r = x => (x == null ? x : (x - seat + n) % n);
  const bySeat = a => a && a.map((_, i) => a[(i + seat) % n]);
  return {
    ...s, racks: bySeat(s.racks), scores: bySeat(s.scores), wins: bySeat(s.wins), leftover: bySeat(s.leftover), turn: r(s.turn), first: r(s.first),
    winners: s.winners && s.winners.map(r), last: s.last && { ...s.last, seat: r(s.last.seat) }, log: s.log.map(e => ({ ...e, seat: r(e.seat) })),
  };
}
