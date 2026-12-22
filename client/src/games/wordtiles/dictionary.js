/**
 * The word list for Word Tiles. It's big (wordListData.js, made by
 * scripts/buildWordLists.mjs), so the browser only fetches it when the game is
 * played; the server loads it the first time a table needs it.
 *
 * Words are kept in one sorted list. All the words starting with, say, "ca"
 * are then next to each other, so a robot can build words letter by letter by
 * narrowing down a range of the list (`narrow`), with no other index needed.
 */

/** Unpacks "0a1a2h…": how many letters to keep from the word before, then the rest. */
export function unpack(text) {
  const words = [];
  let prev = '';
  for (const [, keep, rest] of text.matchAll(/([0-9A-F])([a-z]+)/g)) {
    prev = prev.slice(0, parseInt(keep, 16)) + rest;
    words.push(prev);
  }
  return words;
}

export function makeDictionary(words, common = words) {
  const everyday = new Set(common);
  return {
    words,
    has(word) {
      let lo = 0, hi = words.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (words[mid] < word) lo = mid + 1; else hi = mid;
      }
      return words[lo] === word;
    },
    isCommon: word => everyday.has(word),
    /** Of words[lo…hi), which all start the same for `depth` letters: those with letter `code` next, or null. */
    narrow(lo, hi, depth, code) {
      if (lo < hi && words[lo].length === depth) lo++;
      let a = lo, b = hi;
      while (a < b) { const mid = (a + b) >> 1; if (words[mid].charCodeAt(depth) < code) a = mid + 1; else b = mid; }
      const from = a;
      b = hi;
      while (a < b) { const mid = (a + b) >> 1; if (words[mid].charCodeAt(depth) <= code) a = mid + 1; else b = mid; }
      return from < a ? [from, a] : null;
    },
  };
}

export const fromData = ({ WORDS, COMMON }) => makeDictionary(unpack(WORDS), unpack(COMMON));

let loading = null;
/** The dictionary, in the browser: fetched once, then kept. */
export function loadDictionary() {
  loading ??= import('./wordListData.js').then(fromData).catch(e => { loading = null; throw e; });
  return loading;
}
