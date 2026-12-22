/**
 * Trivia Night: everyone gets the same question at once and answers on their
 * own device. Played at play-together tables, so this runs on the server,
 * which holds the questions (given to it with `setQuestions`) and the clock.
 *
 * A right answer scores by how hard the question was, half as much again from
 * the third right in a row, and the first to get it right earns a little more.
 * Nobody sees anybody's answer, or the right one, until everyone has answered
 * or time is up.
 *
 * `act(state, action)`:
 *   { type: 'answer', seat, choice }   choice: 0–3. Your first answer counts
 *   { type: 'next' }                   on to the next question, from the answer
 *   { type: 'timeUp' }                 the table's clock ran out (see clockOf)
 *   { type: 'newGame' }
 */
export const CATEGORIES = ['mixed', 'bible', 'history', 'geography'];
export const DIFFICULTIES = ['easy', 'medium', 'hard', 'mixed'];
export const COUNT_CHOICES = [10, 15, 20];
export const SECONDS_CHOICES = [20, 40, 0];             // 0: no limit
export const POINTS = { easy: 100, medium: 200, hard: 300 };
export const FIRST_BONUS = 50;
export const STREAK = 3;
const REVEAL_MS = 9000;

let bank = [];
export function setQuestions(list) { bank = list; }

function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Questions for a game, leaving out ones this table has had (until they run out), in turn from each category. */
function draw({ count, category, difficulty, seen }, rng) {
  const wanted = bank.filter(q => (category === 'mixed' || q.category === category) && (difficulty === 'mixed' || q.difficulty === difficulty));
  const fresh = wanted.filter(q => !seen.includes(q.question));
  const pool = [...shuffle(fresh, rng), ...shuffle(wanted.filter(q => seen.includes(q.question)), rng)];
  const groups = new Map();
  for (const q of pool) groups.set(q.category, [...(groups.get(q.category) ?? []), q]);
  const picked = [];
  for (let i = 0; picked.length < Math.min(count, pool.length); i++) {
    for (const group of groups.values()) if (group[i] && picked.length < count) picked.push(group[i]);
  }
  return picked.map(q => {
    const choices = shuffle([q.correct_answer, ...q.wrong_answers], rng);
    return { category: q.category, difficulty: q.difficulty, question: q.question, choices, right: choices.indexOf(q.correct_answer) };
  });
}

export function newGame({
  players = 2, count = 10, category = 'mixed', difficulty = 'easy', seconds = 40, seen = [], wins, rng = Math.random,
} = {}) {
  const zero = () => Array(players).fill(0);
  const questions = draw({ count, category, difficulty, seen }, rng);
  return {
    players, count, category, difficulty, seconds, seen: [...seen, ...questions.map(q => q.question)].slice(-600),
    questions, total: questions.length, n: 0, phase: 'question',          // question | reveal | gameOver
    answers: Array(players).fill(null), order: [],                        // each seat's choice; the seats in the order they answered
    scores: zero(), gains: zero(), streaks: zero(), right: zero(), first: null,
    winners: null, wins: wins ?? zero(),
  };
}

export const waitingOn = s => (s.phase === 'question' ? s.answers.map((x, seat) => (x == null ? seat : -1)).filter(seat => seat >= 0) : []);
export const waitingFor = s => waitingOn(s)[0] ?? null;

/** What the table's clock is counting down to now, or null: when it runs out, `action` happens. */
export function clockOf(s) {
  if (s.phase === 'question' && s.seconds) return { key: `q${s.n}`, ms: s.seconds * 1000, action: { type: 'timeUp' } };
  if (s.phase === 'reveal') return { key: `r${s.n}`, ms: REVEAL_MS, action: { type: 'next' } };
  return null;
}

function reveal(s) {
  const q = s.questions[s.n];
  const ok = s.answers.map(x => x === q.right);
  const first = s.order.find(seat => ok[seat]) ?? null;
  const streaks = s.streaks.map((n, seat) => (ok[seat] ? n + 1 : 0));
  const gains = ok.map((good, seat) => (good
    ? POINTS[q.difficulty] * (streaks[seat] >= STREAK ? 1.5 : 1) + (seat === first && s.players > 1 ? FIRST_BONUS : 0) : 0));
  return {
    ...s, phase: 'reveal', first, streaks, gains,
    scores: s.scores.map((n, i) => n + gains[i]), right: s.right.map((n, i) => n + (ok[i] ? 1 : 0)),
  };
}

export function act(s, a) {
  switch (a.type) {
    case 'answer': {
      // (A second tap, or one that arrives just as time runs out, is simply too late)
      if (s.phase !== 'question' || s.answers[a.seat] !== null) return s;
      if (!Number.isInteger(a.choice) || !s.questions[s.n].choices[a.choice]) throw new Error('Tap one of the answers.');
      const next = { ...s, answers: s.answers.map((x, i) => (i === a.seat ? a.choice : x)), order: [...s.order, a.seat] };
      return next.order.length === s.players ? reveal(next) : next;
    }
    case 'timeUp':
      return s.phase === 'question' ? reveal(s) : s;
    case 'next': {
      if (s.phase !== 'reveal') return s;                     // (someone else tapped it first)
      if (s.n + 1 < s.total) return { ...s, phase: 'question', n: s.n + 1, answers: Array(s.players).fill(null), order: [], first: null, gains: s.gains.map(() => 0) };
      const top = Math.max(...s.scores);
      const winners = s.scores.map((n, i) => (n === top ? i : -1)).filter(i => i >= 0);
      return { ...s, phase: 'gameOver', winners, wins: s.wins.map((n, i) => n + (winners.includes(i) ? 1 : 0)) };
    }
    case 'newGame':
      if (s.phase !== 'gameOver') return s;
      return newGame({ players: s.players, count: s.count, category: s.category, difficulty: s.difficulty, seconds: s.seconds, seen: s.seen, wins: s.wins });
    default:
      throw new Error(`Unknown action ${a.type}`);
  }
}

// ── Computer players ─────────────────────────────────────────────────────────
// How often each level of robot knows the answer, by how hard the question is
const KNOWS = {
  easy: { easy: 0.55, medium: 0.35, hard: 0.2 },
  medium: { easy: 0.75, medium: 0.55, hard: 0.4 },
  hard: { easy: 0.92, medium: 0.78, hard: 0.62 },
};
export function robotAction(s, seat, level = 'medium') {
  const q = s.phase === 'question' && (s.questions?.[s.n] ?? s.question);
  const knows = q.right != null && Math.random() < KNOWS[level][q.difficulty];
  return { type: 'answer', seat, choice: knows ? q.right : Math.floor(Math.random() * 4) };
}
/** Robots take a while to think, as people do (ms). */
export const robotDelay = s => 3000 + Math.random() * Math.min(6000, (s.seconds || 40) * 300);

// ── What each player may see ─────────────────────────────────────────────────
export function viewFor(s, seat) {
  const { questions, seen: _seen, ...rest } = s;
  const { right, ...asked } = questions[s.n] ?? {};
  const open = s.phase !== 'question';
  return {
    ...rest,
    question: open ? { ...asked, right } : asked,
    answered: s.answers.map(x => x != null),
    answers: open ? s.answers : s.answers.map((x, i) => (i === seat ? x : null)),
  };
}

export function rotate(v, seat) {
  if (!seat) return v;
  const n = v.players;
  const r = x => (x == null ? x : (x - seat + n) % n);
  const bySeat = a => a.map((_, i) => a[(i + seat) % n]);
  return {
    ...v, answers: bySeat(v.answers), answered: bySeat(v.answered), scores: bySeat(v.scores), gains: bySeat(v.gains), streaks: bySeat(v.streaks),
    right: bySeat(v.right), wins: bySeat(v.wins), order: v.order.map(r), first: r(v.first), winners: v.winners && v.winners.map(r),
  };
}
