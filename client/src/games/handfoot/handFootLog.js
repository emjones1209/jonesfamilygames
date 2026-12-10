/**
 * The move log (see logFor in handFootEngine.js) in words, a round at a time:
 * for the log panel, and for the text file players can save to look back over a game.
 * Cards are named from their ids ("9-clubs-3" → 9♣, "JK-2-1" → Joker); a card the
 * viewer may not see yet is null and shows as 🂠.
 */
import { coachRound } from './handFootCoach.js';

const SUIT = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' };

export function cardName(id) {
  if (id == null) return '🂠';
  const [rank, suit] = id.split('-');
  return rank === 'JK' ? 'Joker' : `${rank}${SUIT[suit] ?? ''}`;
}
const cardsText = ids => ids.map(cardName).join(' ');
const hidden = ids => ids.every(id => id == null);

/**
 * @param log    the log as the viewer may see it (with the viewer as seat 0)
 * @param names  display name for each seat (seat 0 is "You")
 * @returns [{ round, lines: [{ seat, text }] }]
 */
export function logRounds(log = [], names) {
  const rounds = [];
  const v = (seat, you, them) => `${names[seat]} ${seat === 0 ? you : them}`;
  for (const e of log) {
    let round = rounds.find(r => r.round === e.round);
    if (!round) rounds.push(round = { round: e.round, lines: [] });
    const say = (text, seat = e.seat) => round.lines.push({ seat, text });
    switch (e.kind) {
      case 'deal':
        say(`${names[e.dealer]} dealt. First card up: ${cardName(e.up)}.`, null);
        e.hands.forEach((h, seat) => {
          say(`${names[seat]} — hand: ${hidden(h) ? `${h.length} cards (hidden until the round ends)` : cardsText(h)}`, seat);
          if (!hidden(e.feet[seat])) say(`${names[seat]} — foot: ${cardsText(e.feet[seat])}`, seat);
        });
        break;
      case 'draw':
        say(`${v(e.seat, 'draw', 'draws')} ${hidden(e.cards) ? `${e.cards.length} from the stock` : cardsText(e.cards)}.`);
        break;
      case 'stockOut': say('The stock has run out.'); break;
      case 'takePile':
        say(`${v(e.seat, 'take', 'takes')} the pile (${cardsText(e.cards)}) with ${cardsText(e.with)}.`);
        break;
      case 'meld': say(`${v(e.seat, 'meld', 'melds')} ${cardsText(e.cards)}${e.rank ? ` on the ${e.rank === 'JK' ? 'Joker' : e.rank}s` : ''}.`); break;
      case 'discard': say(`${v(e.seat, 'discard', 'discards')} ${cardName(e.cards[0])}.`); break;
      case 'undo': say(`${v(e.seat, 'undo', 'undoes')} this turn's melds.`); break;
      case 'foot':
        say(`${v(e.seat, 'pick', 'picks')} up ${e.seat === 0 ? 'your' : 'their'} foot${hidden(e.cards) ? '' : `: ${cardsText(e.cards)}`}.`);
        break;
      case 'askOut': say(`${v(e.seat, 'ask', 'asks')} to go out.`); break;
      case 'answerOut': say(`${v(e.seat, 'say', 'says')} ${e.yes ? 'yes' : 'not yet'} to ${names[e.asker]}.`); break;
      case 'end':
        say(e.outBy == null ? 'Round over: the stock ran out.' : `Round over: ${v(e.outBy, 'go', 'goes')} out.`, null);
        e.left.forEach((ids, seat) => say(`${names[seat]} — left holding: ${ids.length ? cardsText(ids) : 'nothing'}`, seat));
        break;
      default: break;
    }
  }
  return rounds;
}

/**
 * The whole log as plain text: to save, and what's kept on the server for looking back
 * over a game (with Claude too). Each finished round ends with the score and the coach's notes.
 */
export function logText(log, names, { title = 'Hand and Foot', players = 4, about = [] } = {}) {
  const ends = new Map((log ?? []).filter(e => e.kind === 'end').map(e => [e.round, e]));
  const sideName = side => (players === 4 ? (side === 0 ? `${names[0]} & ${names[2]}` : `${names[1]} & ${names[3]}`) : names[side]);
  const lines = [title, ...about];
  for (const r of logRounds(log, names)) {
    lines.push('', `Round ${r.round + 1}`, ...r.lines.map(l => `  ${l.text}`));
    const end = ends.get(r.round);
    if (!end) continue;
    lines.push(`  Score this round: ${end.totals.map((t, side) => `${sideName(side)} ${t}`).join(', ')}`);
    // The whole stock as it was dealt (so the round can be replayed card for card, played differently)
    const deal = (log ?? []).find(e => e.kind === 'deal' && e.round === r.round);
    if (deal?.stock) lines.push(`  Stock as dealt, next card drawn first (${deal.stock.length} cards): ${deal.stock.map(cardName).join(' ')}`);
    const notes = coachRound(log, r.round, names, players);
    if (notes.length) lines.push(`  Coach (for ${names[0]}):`, ...notes.map(n => `    ${n.kind === 'tip' ? '•' : n.kind === 'good' ? '✓' : '–'} ${n.text}`));
  }
  return lines.join('\n') + '\n';
}
