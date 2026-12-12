/**
 * The emoji clue box for Word Spies: what you've picked so far (you can type emoji
 * from your own keyboard in it too), a search, and every emoji in groups — starting
 * with ⭐ Common, a short hand-picked list. The full list loads the first time a
 * picker opens.
 */
import { useEffect, useMemo, useState } from 'react';
import { emojiIn, MAX_EMOJI } from './wordSpiesEngine';
import { EMOJI_GROUPS } from './wordSpiesEmoji';

const COMMON = [...new Set(EMOJI_GROUPS.flatMap(g => g.emoji))];

// The full list: loaded once, then kept
let loading = null;
const loadAllEmoji = () => (loading ??= import('./wordSpiesAllEmoji').catch(err => { loading = null; throw err; }));

/**
 * @param value     the emoji picked so far, one per item
 * @param onChange  given the new list (already cut down to MAX_EMOJI)
 */
export function EmojiPicker({ value, onChange }) {
  const [all, setAll] = useState(null);          // the loaded module, once it's here
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState('common');      // 'common', or a Unicode group id
  const [query, setQuery] = useState('');
  const full = value.length >= MAX_EMOJI;
  const set = list => onChange(list.slice(0, MAX_EMOJI));

  useEffect(() => {
    let live = true;
    loadAllEmoji().then(m => live && setAll(m), () => live && setFailed(true));
    return () => { live = false; };
  }, []);

  const searching = query.trim() !== '';
  const showing = useMemo(() => {
    if (searching) return all ? all.searchEmoji(query) : [];
    if (tab === 'common') return COMMON;
    if (!all) return [];
    return all.ALL_EMOJI.filter(e => e.group === tab).map(e => e.emoji);
  }, [all, tab, query, searching]);

  const tabs = [{ id: 'common', name: 'Common', icon: '⭐' }, ...(all?.GROUPS ?? [])];
  const note = failed ? 'Couldn\'t load all the emoji — try the ones here, or your keyboard\'s.'
    : !all && (searching || tab !== 'common') ? 'Loading the emoji…'
      : searching && !showing.length ? 'No emoji found — try another word.' : null;

  return (
    <>
      <div className="flex gap-2 items-center">
        <input value={value.join('')} onChange={e => set(emojiIn(e.target.value))} placeholder={`Emoji only — up to ${MAX_EMOJI}`}
          aria-label="Emoji clue" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          className="flex-1 min-w-0 text-center text-3xl rounded-xl bg-white/10 text-white py-2 placeholder:text-white/25 placeholder:text-base" />
        <button type="button" onClick={() => set(value.slice(0, -1))} disabled={!value.length}
          aria-label="Take off the last emoji" className="rounded-xl bg-white/10 text-white text-xl min-w-[48px] min-h-[48px] disabled:opacity-30">⌫</button>
      </div>
      <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="🔍 Search emoji (dog, happy, sea…)"
        aria-label="Search emoji" enterKeyHint="search" autoCapitalize="none" autoCorrect="off" spellCheck={false}
        // (Enter here mustn't send the clue)
        onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}
        className="rounded-xl bg-white/10 text-white px-3 py-2 text-sm placeholder:text-white/35" />
      {!searching && (
        <div className="flex gap-1 justify-center flex-wrap">
          {tabs.map(g => (
            <button key={g.id} type="button" onClick={() => setTab(g.id)} aria-label={g.name} title={g.name}
              className={`rounded-lg min-w-[38px] min-h-[38px] text-xl ${tab === g.id ? 'bg-game-gold/80' : 'bg-white/10'}`}>{g.icon}</button>
          ))}
        </div>
      )}
      {note && <p className="text-white/50 text-xs text-center">{note}</p>}
      <div className="grid grid-cols-8 gap-1 max-h-56 overflow-y-auto rounded-xl bg-black/20 p-1">
        {showing.map(e => (
          <button key={e} type="button" disabled={full} onClick={() => set([...value, e])}
            className="text-2xl min-h-[40px] rounded-lg hover:bg-white/10 active:scale-90 disabled:opacity-40">{e}</button>
        ))}
      </div>
      {full && <p className="text-white/50 text-xs text-center">That&apos;s {MAX_EMOJI} — the most a clue can have.</p>}
    </>
  );
}
