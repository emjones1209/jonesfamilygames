/**
 * Draw and Guess: one player draws a secret word and the others type what they
 * think it is. For people only, at play-together tables (so this runs on the
 * server, which keeps the word secret). The drawing itself isn't kept here: it
 * goes round the table on its own (see `ink` in server/multiplayer/tables.js),
 * and `inkFor` says who may draw.
 *
 * Everyone takes turns to draw. The artist picks one of three words, then has
 * a time limit. Halfway through, and again at three quarters, a letter is
 * given away. Guessers score 100, 75 or 50 by how many letters had been given
 * away, and the first gets 25 more. The artist scores 50 for the first person
 * to get it and 25 for each one after, so it pays to draw clearly.
 *
 * With just two there's nobody to race, so they're a team (`race`): one clock
 * for the whole game, swapping the pen after each picture, to see how many they
 * can get. A letter is given away after every few wrong guesses, and either of
 * them may pass. The clock waits for them to be ready. Their count goes on the
 * family's leaderboard (see `teamResult`).
 *
 * `history` has every finished drawing, for the pictures shown at the end.
 *
 * `act(state, action)`:
 *   { type: 'choose', seat, choice }   the artist picks a word (0–2)
 *   { type: 'guess', seat, text }
 *   { type: 'go' }                     start the clock (two players)
 *   { type: 'skip', seat, n }          give this one up (the artist; or anyone, if the artist has gone or it's
 *                                      a race). n: the drawing meant, so a second tap can't skip the next one
 *   { type: 'tick' }                   the table's clock ran out (see clockOf)
 *   { type: 'next' }                   on to the next drawing, once the word's been shown
 *   { type: 'newGame' }
 */
import { DRAW_WORDS } from './drawWords.js';

export const LEVELS = ['easy', 'medium', 'hard'];
export const ROUND_CHOICES = [1, 2, 3];
export const SECONDS_CHOICES = [60, 90, 120];
export const GUESS_POINTS = [100, 75, 50];             // by letters given away
export const FIRST_BONUS = 25, ARTIST_FIRST = 50, ARTIST_MORE = 25;
export const MAX_GUESS = 40;
export const MINUTES_CHOICES = [2, 3, 5];              // two players: the whole game
export const MISSES_PER_LETTER = 3, MAX_LETTERS = 2;   // two players: letters for wrong guesses
const CHOOSE_MS = 20000, REVEAL_MS = 10000, MAX_CHAT = 80;
const STAGES = [0.5, 0.25, 0.25];                      // how the time is split between letters

function pickWords(level, used, rng) {
  const fresh = DRAW_WORDS[level].filter(w => !used.includes(w));
  const from = fresh.length >= 3 ? fresh : [...DRAW_WORDS[level]];
  return Array.from({ length: 3 }, () => from.splice(Math.floor(rng() * from.length), 1)[0]);
}

/** The next drawing: number n of the game (players take turns). */
function turnTo(s, n, rng = Math.random) {
  const options = pickWords(s.level, s.used, rng);
  // (Older words are forgotten in time, so there are always some to pick from that haven't been seen lately)
  const remember = DRAW_WORDS[s.level].length - 20;
  return {
    ...s, n, drawer: (n + s.first) % s.players, phase: 'choose', options, used: [...s.used, ...options].slice(-remember),
    misses: 0, word: null, stage: 0, letters: [], guessed: Array(s.players).fill(null), gains: Array(s.players).fill(0), chat: [], reason: null,
  };
}

export function newGame({
  players = 2, rounds = 2, seconds = 90, minutes = 3, words = 'easy', game = 0, used = [], wins, first = 0, rng = Math.random,
} = {}) {
  const race = players === 2;
  const s = turnTo({
    players, rounds, seconds, minutes, race, level: words, game, used, first, total: race ? null : players * rounds, history: [],
    scores: Array(players).fill(0), wins: wins ?? Array(players).fill(0), winners: null,
  }, 0, rng);
  return race ? { ...s, phase: 'ready' } : s;
}

/** How many pictures a team of two has got so far. */
export const gotCount = s => s.history.filter(h => h.by.length).length;

/** Two players' finished game, for the leaderboard (null: nothing to save). */
export const teamResult = s => (s.race && s.phase === 'gameOver' && gotCount(s) > 0
  ? { score: gotCount(s), durationS: s.minutes * 60, difficulty: raceKind(s.level, s.minutes) } : null);
/** Races are only compared with others of the same length and kind of words. */
export const raceKind = (words, minutes) => `${words}-${minutes}`;

export const waitingOn = s => (s.phase === 'choose' ? [s.drawer] : []);
export const waitingFor = s => waitingOn(s)[0] ?? null;

const inkKey = s => `${s.game}.${s.n}`;
/** Which drawing the ink belongs to, and who may add to it now (null: nobody). */
export const inkFor = s => ({ key: inkKey(s), seat: s.phase === 'draw' ? s.drawer : null });

export function clockOf(s) {
  const at = inkKey(s);
  if (s.race) {
    return s.phase === 'choose' || s.phase === 'draw' ? { key: `race${s.game}`, ms: s.minutes * 60000, action: { type: 'tick' } } : null;
  }
  if (s.phase === 'choose') return { key: `choose${at}`, ms: CHOOSE_MS, action: { type: 'tick' } };
  if (s.phase === 'reveal') return { key: `reveal${at}`, ms: REVEAL_MS, action: { type: 'next' } };
  if (s.phase !== 'draw') return null;
  const total = s.seconds * 1000;
  const after = STAGES.slice(s.stage + 1).reduce((a, b) => a + b, 0) * total;
  return { key: `draw${at}.${s.stage}`, ms: STAGES[s.stage] * total, after, total, action: { type: 'tick' } };
}

// ── Guessing ─────────────────────────────────────────────────────────────────
const tidy = text => String(text ?? '').normalize('NFKD').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
const plain = text => tidy(text).replace(/^(a|an|the) /, '').replace(/ /g, '');
/** Right, give or take capitals, spaces, "a" or "the", and an s on the end. */
export function isRight(guess, word) {
  const a = plain(guess), b = plain(word);
  return a === b || a === `${b}s` || `${a}s` === b || a === `${b}es`;
}
/** One letter out (wrong, missing, extra or two swapped)? */
export function isClose(guess, word) {
  const a = plain(guess), b = plain(word);
  if (b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x, n) => x.slice(i + n);
  return rest(a, 1) === rest(b, 1) || rest(a, 0) === rest(b, 1) || rest(a, 1) === rest(b, 0)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, 2) === rest(b, 2));
}

/** The word as guessers see it: letters as '_', but for any given away. */
export const patternOf = (word, letters) => [...word].map((ch, i) => (/[a-z]/i.test(ch) && !letters.includes(i) ? '_' : ch));

/** Gives a letter away (never leaving fewer than two to find). */
function giveLetter(s, rng) {
  const hidden = [...s.word].map((ch, i) => (/[a-z]/i.test(ch) && !s.letters.includes(i) ? i : -1)).filter(i => i >= 0);
  return hidden.length <= 2 ? s.letters : [...s.letters, hidden[Math.floor(rng() * hidden.length)]];
}

/** Adds this drawing to the history: its word, and who guessed it (first to last). */
const record = s => [...s.history, {
  key: inkKey(s), word: s.word, drawer: s.drawer,
  by: s.guessed.map((place, seat) => ({ place, seat })).filter(x => x.place != null).sort((a, b) => a.place - b.place).map(x => x.seat),
}];

const reveal = (s, reason) => ({
  ...s, phase: 'reveal', reason, scores: s.scores.map((n, i) => n + s.gains[i]), history: record(s),
});

export function act(s, a, rng = Math.random) {
  switch (a.type) {
    case 'go':
      return s.phase === 'ready' ? { ...s, phase: 'choose' } : s;

    case 'choose': {
      if (s.phase !== 'choose') return s;                      // (the clock chose first)
      if (a.seat !== s.drawer) throw new Error('It\'s not your turn to draw.');
      if (!s.options[a.choice]) throw new Error('Tap one of the words.');
      return { ...s, phase: 'draw', word: s.options[a.choice] };
    }

    case 'guess': {
      if (s.phase !== 'draw') return s;                        // (just too late)
      if (a.seat === s.drawer) throw new Error('You\'re drawing: no telling!');
      if (s.guessed[a.seat] != null) throw new Error('You\'ve got it already. Shh!');
      const text = String(a.text ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_GUESS);
      if (!text) throw new Error('Type a guess first.');
      const say = entry => [...s.chat, { seat: a.seat, ...entry }].slice(-MAX_CHAT);
      if (!isRight(text, s.word)) {
        const misses = s.misses + 1;
        const letter = s.race && misses % MISSES_PER_LETTER === 0 && s.letters.length < MAX_LETTERS;
        return { ...s, misses, letters: letter ? giveLetter(s, rng) : s.letters, chat: say({ text, close: isClose(text, s.word) }) };
      }
      if (s.race) {
        const done = { ...s, guessed: s.guessed.map((x, i) => (i === a.seat ? 0 : x)) };
        return turnTo({ ...done, history: record(done) }, s.n + 1, rng);
      }
      const before = s.guessed.filter(x => x != null).length;
      const points = GUESS_POINTS[s.stage] + (before ? 0 : FIRST_BONUS);
      const next = {
        ...s, chat: say({ got: true }), guessed: s.guessed.map((x, i) => (i === a.seat ? before : x)),
        gains: s.gains.map((n, i) => (i === a.seat ? points : i === s.drawer ? n + (before ? ARTIST_MORE : ARTIST_FIRST) : n)),
      };
      return before + 1 === s.players - 1 ? reveal(next, 'all') : next;
    }

    case 'skip':
      if (s.phase !== 'choose' && s.phase !== 'draw') return s;
      if (a.n != null && a.n !== s.n) return s;                // (that one's over already)
      // (Passed before a word was picked: nothing to remember)
      if (s.race) return turnTo({ ...s, history: s.word ? record(s) : s.history }, s.n + 1, rng);
      return reveal({ ...s, word: s.word ?? s.options[0] }, 'skipped');

    case 'tick':
      if (s.race) {
        if (s.phase !== 'choose' && s.phase !== 'draw') return s;
        return { ...s, phase: 'gameOver', reason: 'time', history: s.word ? record(s) : s.history };
      }
      if (s.phase === 'choose') return { ...s, phase: 'draw', word: s.options[0] };
      if (s.phase !== 'draw') return s;
      return s.stage + 1 < STAGES.length ? { ...s, stage: s.stage + 1, letters: giveLetter(s, rng) } : reveal(s, 'time');

    case 'next': {
      if (s.phase !== 'reveal') return s;                      // (someone else tapped it first)
      if (s.n + 1 < s.total) return turnTo(s, s.n + 1, rng);
      const top = Math.max(...s.scores);
      const winners = s.scores.map((n, i) => (n === top ? i : -1)).filter(i => i >= 0);
      return { ...s, phase: 'gameOver', winners, wins: s.wins.map((n, i) => n + (winners.includes(i) ? 1 : 0)) };
    }

    case 'newGame':
      if (s.phase !== 'gameOver') return s;
      return newGame({ players: s.players, rounds: s.rounds, seconds: s.seconds, minutes: s.minutes, words: s.level, game: s.game + 1, used: s.used, wins: s.wins, first: (s.first + 1) % s.players });

    default:
      throw new Error(`Unknown action ${a.type}`);
  }
}

// ── What each player may see ─────────────────────────────────────────────────
/** The artist, and anyone who's guessed it, sees the word; only you are told your guess was close. */
export function viewFor(s, seat) {
  const { used: _used, options, word, ...rest } = s;
  const knows = seat === s.drawer || s.guessed[seat] != null || s.phase === 'reveal' || s.phase === 'gameOver';
  return {
    ...rest,
    options: s.phase === 'choose' && seat === s.drawer ? options : null,
    word: knows ? word : null,
    pattern: word ? patternOf(word, s.letters) : null,
    chat: s.chat.map(c => (c.close && c.seat !== seat ? { ...c, close: false } : c)),
    ink: inkFor(s).key,
  };
}

export function rotate(v, seat) {
  if (!seat) return v;
  const n = v.players;
  const r = x => (x == null ? x : (x - seat + n) % n);
  const bySeat = a => a.map((_, i) => a[(i + seat) % n]);
  return {
    ...v, drawer: r(v.drawer), first: r(v.first), guessed: bySeat(v.guessed), gains: bySeat(v.gains), scores: bySeat(v.scores), wins: bySeat(v.wins),
    history: v.history.map(h => ({ ...h, drawer: r(h.drawer), by: h.by.map(r) })),
    winners: v.winners && v.winners.map(r), chat: v.chat.map(c => ({ ...c, seat: r(c.seat) })),
  };
}
