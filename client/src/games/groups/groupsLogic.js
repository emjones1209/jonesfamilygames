/**
 * Word Groups as pure functions: sort sixteen words into four groups of four.
 * A puzzle is [{ name, words }] × 4, easiest first. A game is
 * { puzzle, order (the words left, as laid out), found, guesses }.
 */
import { hashSeed, seededRandom, dayNumber } from '../wordsearch/wordSearchLogic.js';
import { PUZZLES } from './puzzles.js';

export const MAX_MISTAKES = 4;
export const COLORS = ['#facc15', '#4ade80', '#60a5fa', '#c084fc'];
export const SQUARES = ['🟨', '🟩', '🟦', '🟪'];

export function shuffle(list, rng = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
export const dailyIndex = day => dayNumber(day) % PUZZLES.length;
/** `seed` lays the words out the same for everyone (for the day's puzzle). */
export function newGame(puzzle, seed) {
  const rng = seed ? seededRandom(hashSeed(`groups:${seed}`)) : Math.random;
  return { puzzle, order: shuffle(puzzle.flatMap(g => g.words), rng), found: [], guesses: [] };
}

export const groupOf = (puzzle, word) => puzzle.findIndex(g => g.words.includes(word));
/** Each guess is its four words; a mistake is one whose words aren't all from one group. */
const isRight = (puzzle, words) => words.every(w => groupOf(puzzle, w) === groupOf(puzzle, words[0]));
export const mistakesIn = g => g.guesses.filter(words => !isRight(g.puzzle, words)).length;
export const outcome = g => (g.found.length === 4 ? 'won' : mistakesIn(g) >= MAX_MISTAKES ? 'lost' : null);

const same = (a, b) => a.length === b.length && a.every(w => b.includes(w));
/** Guess four words: { game, result: 'right' | 'close' (three of them match) | 'wrong' | 'again' (already tried) }. */
export function guess(g, words) {
  if (outcome(g) || words.length !== 4 || !words.every(w => g.order.includes(w))) return { game: g, result: null };
  if (g.guesses.some(old => same(old, words))) return { game: g, result: 'again' };
  const next = { ...g, guesses: [...g.guesses, words] };
  if (isRight(g.puzzle, words)) {
    next.found = [...g.found, groupOf(g.puzzle, words[0])];
    next.order = g.order.filter(w => !words.includes(w));
    return { game: next, result: 'right' };
  }
  const most = Math.max(...[0, 1, 2, 3].map(n => words.filter(w => groupOf(g.puzzle, w) === n).length));
  return { game: next, result: most === 3 ? 'close' : 'wrong' };
}

/** 1000 for a perfect sort, 200 less for each mistake; 50 for each group found if you run out. */
export const scoreFor = g => (outcome(g) === 'won' ? 1000 - 200 * mistakesIn(g) : 50 * g.found.length);
/** …and back again, for the family's results. */
export const describeScore = score => {
  if (score < 400) return `${Math.round(score / 50)} of 4`;
  const n = Math.round((1000 - score) / 200);
  return n ? `${n} mistake${n > 1 ? 's' : ''}` : 'Perfect!';
};
/** Your guesses as rows of coloured squares, which give nothing away. */
export const squaresFor = g => g.guesses.map(words => words.map(w => SQUARES[groupOf(g.puzzle, w)]).join('')).join('\n');

// ── Making your own ──────────────────────────────────────────────────────────
export const MAX_WORD = 16, MAX_NAME = 40;
const clean = (text, max) => String(text ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
/** Tidied up: words in capitals, spaces trimmed. */
export const tidy = draft => draft.map(g => ({ name: clean(g.name, MAX_NAME), words: g.words.map(w => clean(w, MAX_WORD).toUpperCase()) }));
/** What still needs doing before this puzzle can be played, or null. */
export function draftProblem(draft) {
  const puzzle = tidy(draft), words = puzzle.flatMap(g => g.words);
  if (words.some(w => !w)) return 'Fill in all sixteen words.';
  if (puzzle.some(g => !g.name)) return 'Say what each group has in common.';
  const twice = words.find((w, i) => words.indexOf(w) !== i);
  return twice ? `"${twice}" is in there twice.` : null;
}

/** A puzzle as text that can go in a link, and back (null if it isn't a whole puzzle). */
export function encodePuzzle(puzzle) {
  const bytes = new TextEncoder().encode(JSON.stringify(puzzle.map(g => [g.name, ...g.words])));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodePuzzle(text) {
  try {
    const bytes = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (data.length !== 4 || data.some(g => g.length !== 5)) return null;
    const puzzle = tidy(data.map(([name, ...words]) => ({ name, words })));
    return draftProblem(puzzle) ? null : puzzle;
  } catch { return null; }
}
