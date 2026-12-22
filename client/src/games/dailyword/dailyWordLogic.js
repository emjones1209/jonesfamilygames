/**
 * Daily Word as pure functions: find a five-letter word in six guesses. Each
 * guess is marked letter by letter: 'hit' (right letter, right place), 'near'
 * (in the word, somewhere else) or 'miss'.
 */
import { hashSeed, seededRandom } from '../wordsearch/wordSearchLogic.js';
import { ANSWERS, GUESSES } from './dailyWords.js';

export const LENGTH = 5;
export const MAX_GUESSES = 6;

const allowed = new Set(GUESSES.match(/.{5}/g));
export const isWord = w => allowed.has(w);

/** Marks a guess. A letter guessed twice is only marked twice if it's in the word twice. */
export function mark(guess, answer) {
  const marks = Array(LENGTH).fill('miss');
  const spare = {};
  for (let i = 0; i < LENGTH; i++) {
    if (guess[i] === answer[i]) marks[i] = 'hit';
    else spare[answer[i]] = (spare[answer[i]] ?? 0) + 1;
  }
  for (let i = 0; i < LENGTH; i++) {
    if (marks[i] === 'miss' && spare[guess[i]]) { marks[i] = 'near'; spare[guess[i]]--; }
  }
  return marks;
}

/** What's known about each letter so far, for the keyboard: its best mark. */
export function keyMarks(guesses, answer) {
  const rank = { miss: 0, near: 1, hit: 2 }, keys = {};
  for (const g of guesses) mark(g, answer).forEach((m, i) => { if (!(rank[keys[g[i]]] >= rank[m])) keys[g[i]] = m; });
  return keys;
}

/** Why this can't be guessed, or null. */
export function guessProblem(guess, guesses) {
  if (guess.length < LENGTH) return 'Not enough letters.';
  if (guesses.includes(guess)) return 'You\'ve tried that one.';
  return isWord(guess) ? null : `${guess.toUpperCase()} isn't in the word list.`;
}

export const outcome = (guesses, answer) => (guesses.at(-1) === answer ? 'won' : guesses.length >= MAX_GUESSES ? 'lost' : null);

const dayNumber = key => Math.floor(Date.UTC(...key.split('-').map((n, i) => (i === 1 ? n - 1 : Number(n)))) / 86400000);

// The answers in a fixed, shuffled order: one a day, with no repeats until they've all been used
const order = (() => {
  const rng = seededRandom(hashSeed('daily-word')), a = [...ANSWERS];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
})();
export const wordForDay = key => order[dayNumber(key) % order.length];

/** A word for an extra game: any but today's, so it can't give that away. */
export function extraWord(today, rng = Math.random) {
  const others = ANSWERS.filter(w => w !== wordForDay(today));
  return others[Math.floor(rng() * others.length)];
}

/** 600 in one guess, down to 100 in six; 0 if it got away. */
export const scoreFor = (guesses, answer) => (outcome(guesses, answer) === 'won' ? (MAX_GUESSES + 1 - guesses.length) * 100 : 0);
/** …and back again: how many guesses a score was, or null if it got away. */
export const guessesFrom = score => (score > 0 ? MAX_GUESSES + 1 - score / 100 : null);
