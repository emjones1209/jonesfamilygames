/**
 * The coach: after each round, what you could have done better — read from the move log
 * (see handFootEngine.js), with the viewer as seat 0. Some notes were made at the moment
 * you chose (a pile you could have taken, a card you threw away that could have been
 * melded), so they only use what you could see then; the rest look at how the round went
 * (a discard that handed the other side the pile, how soon you reached your foot, what you
 * were caught holding).
 */
import { cardValue, isRedThree, RED_THREE } from './handFootRules.js';
import { cardName } from './handFootLog.js';

const card = id => {
  const [rank, suit] = id.split('-');
  return rank === 'JK' ? { id, rank, suit: 'joker' } : { id, rank, suit };
};
const cards = ids => ids.map(cardName).join(' ');
const sideOf = (seat, players) => (players === 4 ? seat % 2 : seat);

/**
 * @param log      the whole log (as the viewer sees it, so the round must be over)
 * @param round    which round
 * @param names    display names by seat (seat 0 = "You")
 * @param players  3 or 4
 * @returns [{ kind: 'good' | 'tip' | 'fact', text }] — empty if the round isn't over yet
 */
export function coachRound(log = [], round, names, players = 4) {
  const entries = log.filter(e => e.round === round);
  const end = entries.find(e => e.kind === 'end');
  if (!end) return [];
  const notes = [];
  const tip = text => notes.push({ kind: 'tip', text });
  const fact = text => notes.push({ kind: 'fact', text });
  const good = text => notes.push({ kind: 'good', text });
  const opponent = seat => sideOf(seat, players) !== 0;

  // Turns, counted per player (a turn starts with a draw or taking the pile)
  const turns = {};
  const footAt = {};
  for (const e of entries) {
    if (e.kind === 'draw' || e.kind === 'takePile') turns[e.seat] = (turns[e.seat] ?? 0) + 1;
    if (e.kind === 'foot' && footAt[e.seat] == null) footAt[e.seat] = turns[e.seat] ?? 1;
  }

  // 1. Piles you could have taken
  const missed = entries.filter(e => e.seat === 0 && e.kind === 'draw' && e.coach?.pile);
  if (missed.length) {
    tip(`${missed.length === 1 ? 'Once you' : `${missed.length} times you`} drew from the stock when you could have taken the pile — with your ${missed.map(e => cards(e.coach.pile)).join(', then ')}. Taking the pile (its top ${missed[0].coach.size} cards) is the fastest way to build books.`);
  }

  // 2. Discards that handed the other side the pile
  const fed = [];
  entries.forEach((e, i) => {
    if (e.seat !== 0 || e.kind !== 'discard') return;
    const next = entries.slice(i + 1).find(x => x.kind === 'draw' || x.kind === 'takePile' || x.kind === 'stockOut');
    if (next?.kind === 'takePile' && opponent(next.seat) && next.cards.at(-1) === e.cards[0]) fed.push({ card: e.cards[0], who: names[next.seat] });
  });
  if (fed.length) {
    tip(`${fed.length === 1 ? 'Your discard' : `${fed.length} of your discards`} handed the other side the pile: ${fed.map(f => `${cardName(f.card)} (${f.who} took it)`).join(', ')}. Before you discard, think about what the next player is collecting (look at their melds and what they've picked up) — and when the pile is worth having, a black 3 blocks it.`);
  }

  // 3. Cards thrown away that were worth keeping
  for (const e of entries.filter(x => x.seat === 0 && x.kind === 'discard' && x.coach)) {
    if (e.coach.wild) tip(`You threw away a wild card (${cardName(e.cards[0])}). Wild cards finish books and pick up the pile, so they're nearly always worth keeping.`);
    if (e.coach.meldable) tip(`Your ${cardName(e.cards[0])} could have gone on your ${e.cards[0].split('-')[0]}s instead of the pile: that's points for you and nothing for the next player.`);
  }

  // 4. Getting to your foot
  if (footAt[0] == null) {
    fact(`You didn't reach your foot this round, so all of its cards counted against you. Meld more each turn (pairs with a wild card count) to get there sooner.`);
  } else {
    const theirs = Object.entries(footAt).filter(([seat]) => opponent(Number(seat))).map(([seat, t]) => ({ seat: Number(seat), t }))
      .sort((a, b) => a.t - b.t)[0];
    if (theirs && theirs.t < footAt[0] - 1) {
      fact(`You reached your foot on your turn ${footAt[0]}; ${names[theirs.seat]} got there on turn ${theirs.t}. Laying down more cards each turn gets you there sooner.`);
    } else {
      good(`You reached your foot on your turn ${footAt[0]}${theirs ? ` (${names[theirs.seat]}: turn ${theirs.t})` : ''}.`);
    }
  }

  // 5. What you were caught holding
  const held = (end.left[0] ?? []).map(card);
  const reds = held.filter(isRedThree).length;
  const points = held.filter(c => !isRedThree(c)).reduce((t, c) => t + cardValue(c), 0);
  if (reds) tip(`You were caught with ${reds === 1 ? 'a red 3' : `${reds} red 3s`}: −${reds * RED_THREE}. Discard red 3s as soon as you can.`);
  if (held.length && end.outBy != null && end.outBy !== 0) {
    fact(`When ${names[end.outBy]} went out you were left with ${held.length} card${held.length === 1 ? '' : 's'}${footAt[0] == null ? ' (hand and foot)' : ''}, ${points} points against you.`);
  }

  // 6. Books
  if (end.books) {
    const ours = end.books[0];
    const best = end.books.map((b, side) => ({ ...b, side })).filter(b => b.side !== 0).sort((a, b) => (b.clean * 2 + b.dirty) - (a.clean * 2 + a.dirty))[0];
    if (best) {
      const text = b => `${b.clean} pure + ${b.dirty} impure`;
      const ahead = ours.clean * 2 + ours.dirty >= best.clean * 2 + best.dirty;
      (ahead ? good : fact)(`Books: ${players === 4 ? 'your side' : 'you'} ${text(ours)}; ${players === 4 ? 'theirs' : names[best.side]} ${text(best)}.`);
    }
  }
  if (end.outBy === 0) good('You went out: +100.');
  if (!notes.some(n => n.kind === 'tip')) good('Nothing to fix in your own play this round. Nicely done!');
  return notes;
}
