import { describe, it, expect } from 'vitest';
import { ALL_EMOJI, GROUPS, NEWEST_VERSION, searchEmoji } from './wordSpiesAllEmoji.js';
import { EMOJI_GROUPS } from './wordSpiesEmoji.js';
import { clueProblem, emojiIn } from './wordSpiesEngine.js';

const emojiGame = { clues: 'emoji', words: [], shown: [] };

describe('every emoji', () => {
  it('has the whole Unicode set, in groups, without skin-tone pieces or the newest emoji', () => {
    expect(ALL_EMOJI.length).toBeGreaterThan(1700);
    for (const g of GROUPS) expect(ALL_EMOJI.some(e => e.group === g.id)).toBe(true);
    expect(ALL_EMOJI.every(e => GROUPS.some(g => g.id === e.group))).toBe(true);
    expect(new Set(ALL_EMOJI.map(e => e.emoji)).size).toBe(ALL_EMOJI.length);
    for (const e of ['😀', '🐶', '🍕', '🚀', '⚽', '💡', '❤️', '🇫🇷', '🧑‍🚀']) expect(ALL_EMOJI.some(x => x.emoji === e)).toBe(true);
    expect(ALL_EMOJI.some(e => e.emoji === '🏽')).toBe(false);          // a skin tone on its own
    expect(ALL_EMOJI.some(e => e.emoji === '🫎')).toBe(true);           // moose: Emoji 15.0 is fine...
    expect(ALL_EMOJI.some(e => e.emoji === '🍋‍🟩')).toBe(false);         // ...lime (15.1) and the tired face (16.0)
    expect(ALL_EMOJI.some(e => e.emoji === '🫩')).toBe(false);          //    are too new for older iPads
    expect(NEWEST_VERSION).toBe(15);
  });

  it('can all be given as a clue — one at a time, and five together', () => {
    const refused = [...ALL_EMOJI.map(e => e.emoji), ...EMOJI_GROUPS.flatMap(g => g.emoji)]
      .filter(e => clueProblem(emojiGame, e) !== null || emojiIn(e).length !== 1);
    expect(refused).toEqual([]);
    for (let i = 0; i + 5 <= ALL_EMOJI.length; i += 97) {
      expect(clueProblem(emojiGame, ALL_EMOJI.slice(i, i + 5).map(e => e.emoji).join(''))).toBeNull();
    }
  });
});

describe('searching', () => {
  it('finds emoji by their names and keywords, as a keyboard does', () => {
    expect(searchEmoji('dog')[0]).toBe('🐶');
    expect(searchEmoji('dog')).toContain('🦴');                        // a keyword match comes after
    expect(searchEmoji('happy')).toContain('😀');
    expect(searchEmoji('pizza')[0]).toBe('🍕');
    expect(searchEmoji('red heart')).toContain('❤️');
    expect(searchEmoji('ROCKET')).toContain('🚀');
  });
  it('matches the start of a word, as you type', () => {
    expect(searchEmoji('piz')).toContain('🍕');
    expect(searchEmoji('rock')).toContain('🚀');
  });
  it('finds nothing for nonsense, or for an empty search', () => {
    expect(searchEmoji('zzqqx')).toEqual([]);
    expect(searchEmoji('   ')).toEqual([]);
  });
});
