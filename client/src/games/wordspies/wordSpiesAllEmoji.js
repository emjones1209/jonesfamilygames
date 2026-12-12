// Every emoji, with the words you can search for it by (the same Unicode CLDR keywords
// phone keyboards use). Loaded only when someone opens the emoji picker — see
// loadAllEmoji in EmojiPicker.jsx — so it doesn't slow down the rest of the games.
import data from 'emojibase-data/en/data.json';

// Emoji newer than this show as empty boxes on iPads that haven't been updated for a while
// (Emoji 15.0 came with iPadOS 16.4, in 2023)
export const NEWEST_VERSION = 15;

// The Unicode groups, in keyboard order (group 2, skin-tone pieces, is left out:
// skin tones are on the keyboard)
export const GROUPS = [
  { id: 0, name: 'Smileys', icon: '😀' },
  { id: 1, name: 'People', icon: '🧑' },
  { id: 3, name: 'Animals & nature', icon: '🐶' },
  { id: 4, name: 'Food & drink', icon: '🍎' },
  { id: 5, name: 'Travel & places', icon: '🚗' },
  { id: 6, name: 'Activities', icon: '⚽' },
  { id: 7, name: 'Objects', icon: '💡' },
  { id: 8, name: 'Symbols', icon: '❓' },
  { id: 9, name: 'Flags', icon: '🏁' },
];
const shown = new Set(GROUPS.map(g => g.id));

const wordsOf = text => text.toLowerCase().split(/[\s:,.'’“”()-]+/u).filter(Boolean);

/**
 * [{ emoji, group, name, words }] in keyboard order: `name` is the words of its name
 * ("dog face"), `words` those and its keywords too, all lower case.
 */
export const ALL_EMOJI = data
  .filter(e => shown.has(e.group) && e.version <= NEWEST_VERSION)
  .sort((a, b) => a.order - b.order)
  .map(e => {
    const name = wordsOf(e.label);
    return { emoji: e.emoji, group: e.group, name, words: [...new Set([...name, ...(e.tags ?? []).flatMap(wordsOf)])] };
  });

/**
 * The emoji matching a search, best first: every word typed must start one of an emoji's
 * words ("hap" finds 😀 happy, "red heart" finds ❤️). A word in its name counts most
 * (so "dog" puts 🐶 dog face before 🦴, which only has dog as a keyword), then a whole keyword.
 */
export function searchEmoji(query, list = ALL_EMOJI, limit = 160) {
  const terms = String(query ?? '').toLowerCase().split(/\s+/u).filter(Boolean);
  if (!terms.length) return [];
  const scored = [];
  for (const e of list) {
    let score = 0;
    const ok = terms.every(t => {
      if (e.name.includes(t)) { score += 3; return true; }
      if (e.words.includes(t)) { score += 2; return true; }
      if (e.words.some(w => w.startsWith(t))) { score += 1; return true; }
      return false;
    });
    if (ok) scored.push({ e, score });
  }
  // (A stable sort: equal scores stay in keyboard order)
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map(x => x.e.emoji);
}
