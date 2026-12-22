/**
 * Memory Match as pure functions: deal pairs of pictures face down, turn over
 * two at a time, and keep the ones that match. Play alone (in as few turns as
 * you can) or take turns on one iPad, 2 to 4 of you: a match earns another go.
 *
 * A picture is { id, emoji } or { id, photo } (a data URL); a card is
 * { key, pic: its picture's id, owner: the player who found it, or null }.
 */
export const SIZES = {
  easy: { label: 'Small', pairs: 6, cols: 3, wide: 4 },
  medium: { label: 'Medium', pairs: 10, cols: 4, wide: 5 },
  hard: { label: 'Large', pairs: 15, cols: 5, wide: 6 },
};
export const THEMES = {
  animals: { label: '🐶 Animals', set: ['🐶', '🐱', '🐰', '🦁', '🐸', '🐵', '🐷', '🐮', '🐔', '🐧', '🦉', '🐢', '🐙', '🦋', '🐝', '🐘', '🦒', '🐬'] },
  food: { label: '🍓 Food', set: ['🍎', '🍌', '🍓', '🍉', '🍇', '🍍', '🥕', '🌽', '🍕', '🍔', '🧁', '🍩', '🍦', '🍪', '🥨', '🧀', '🥚', '🍋'] },
  go: { label: '🚒 Things that go', set: ['🚗', '🚌', '🚒', '🚜', '🚲', '🛴', '🚂', '✈️', '🚁', '🚀', '⛵', '🚤', '🎈', '🛸', '🚑', '🛹', '🚓', '🛷'] },
  outside: { label: '🌻 Outside', set: ['🌻', '🌵', '🌲', '🍄', '🌈', '⭐', '🌙', '☀️', '⛄', '🔥', '🌊', '⛺', '🍁', '🐚', '⚡', '🌷', '🪺', '🏔️'] },
};

const shuffled = (list, rng) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** The pictures for a game: photos first (up to one a pair), then the theme's to make up the number. */
export function choosePictures({ size, theme, photos = [] }, rng = Math.random) {
  const { pairs } = SIZES[size];
  const mine = shuffled(photos, rng).slice(0, pairs).map(p => ({ id: `photo${p.id}`, photo: p.dataUrl }));
  const rest = shuffled(THEMES[theme].set, rng).slice(0, pairs - mine.length).map(emoji => ({ id: emoji, emoji }));
  return [...mine, ...rest];
}

export function newGame({ pictures, players = 1, first = 0 }, rng = Math.random) {
  return {
    cards: shuffled(pictures.flatMap(p => [0, 1].map(n => ({ key: `${p.id}-${n}`, pic: p.id, owner: null }))), rng),
    pictures: Object.fromEntries(pictures.map(p => [p.id, p])),
    up: [],                       // the cards turned over just now (none, one or two)
    turn: first, players, scores: Array(players).fill(0),
    turns: 0,                     // pairs of cards turned over
    done: false,
  };
}

/** Two cards are up and don't match: they need turning back (see `hide`). */
export const missed = g => g.up.length === 2;

/** Turn a card over. (While two that don't match are showing, tapping another card turns those back first.) */
export function flip(g, i) {
  const card = g.cards[i];
  if (g.done || !card || card.owner !== null) return g;
  if (missed(g)) return flip(hide(g), i);
  if (g.up.includes(i)) return g;
  if (!g.up.length) return { ...g, up: [i] };
  const [j] = g.up;
  if (g.cards[j].pic !== card.pic) return { ...g, up: [j, i], turns: g.turns + 1 };
  // A match: keep it, and go again
  const cards = g.cards.map((c, k) => (k === i || k === j ? { ...c, owner: g.turn } : c));
  return {
    ...g, cards, up: [], turns: g.turns + 1, done: cards.every(c => c.owner !== null),
    scores: g.scores.map((n, p) => (p === g.turn ? n + 1 : n)),
  };
}

/** Turn back two that didn't match: the next player's go. */
export const hide = g => (missed(g) ? { ...g, up: [], turn: (g.turn + 1) % g.players } : g);

/** Playing alone: 3 stars for a sharp memory, but always at least 1. */
export function stars(g) {
  const pairs = g.cards.length / 2;
  return g.turns <= pairs * 1.6 ? 3 : g.turns <= pairs * 2.3 ? 2 : 1;
}
export const scoreFor = g => Math.max(10, Math.round((g.cards.length / 2) * 200 * ((g.cards.length / 2) / g.turns)));
/** Whoever has the most pairs (several, if it's a tie). */
export const winners = g => g.scores.map((_, p) => p).filter(p => g.scores[p] === Math.max(...g.scores));
