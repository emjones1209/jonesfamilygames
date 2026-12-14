/**
 * FiveRowTable — the Five in a Row screen, drawn from a game view (see
 * fiveRowEngine.js) in which the player looking at it is seat 0. Used by the
 * single-player game and by play-together tables.
 *
 * Tap a card in your hand and its squares light up; tap one to put your chip
 * there. (Or just tap a square that matches one of your cards.) Help: Suggest
 * shows a good play in green and why, and cards with no square left are marked
 * so you can swap them.
 */
import { useMemo, useState } from 'react';
import { ArrowLeft, Lightbulb, Repeat } from 'lucide-react';
import { Button } from '../../components/Button';
import { PlayingCard } from '../../components/PlayingCard';
import { RulesButton } from '../../components/RulesButton';
import { ResultPanel } from '../cards/GameSetup';
import { useMediaQuery } from '../../utils/useMediaQuery';
import { SUIT_SYMBOLS } from '../../utils/cardEngine';
import { BOARD, SIZE, spotsFor, isDead, jackKind, cardKey, cardName, judgeAll, explainPlay } from './fiveRowRules';
import { waitingFor, playable, swappable, canPass, linesOf, locked, chipCounts, sideOf, seatsOf } from './fiveRowEngine';

const BG = 'from-game-bg to-teal-950';
const CHIP = {
  blue: { fill: 'radial-gradient(circle at 35% 30%, #93c5fd, #2563eb 55%, #1e3a8a)', solid: '#2563eb', name: 'Blue' },
  green: { fill: 'radial-gradient(circle at 35% 30%, #86efac, #16a34a 55%, #14532d)', solid: '#16a34a', name: 'Green' },
  purple: { fill: 'radial-gradient(circle at 35% 30%, #d8b4fe, #9333ea 55%, #581c87)', solid: '#9333ea', name: 'Purple' },
};
const RED = new Set(['hearts', 'diamonds']);
const key = (r, c) => `${r},${c}`;

function describe(m, names) {
  if (!m) return '';
  const who = names[m.seat], you = m.seat === 0;
  switch (m.kind) {
    case 'place': {
      const how = jackKind(m.card) ? `a wild ${cardName(m.card)}` : `the ${cardName(m.card)}`;
      const line = m.made ? ` — ${m.made > 1 ? 'two lines' : 'a line'}! 🎉` : '.';
      return `${who} ${you ? 'play' : 'plays'} ${how}${line}`;
    }
    case 'remove': return `${who} ${you ? 'use' : 'uses'} the ${cardName(m.card)} to take a chip off.`;
    case 'swap': return `${who} ${you ? 'swap' : 'swaps'} a dead ${cardName(m.card)} for a new card.`;
    case 'pass': return `${who} ${you ? 'have' : 'has'} no card to play.`;
    default: return '';
  }
}

/**
 * @param view     game view with the viewer as seat 0
 * @param names    [you, then the others in turn order] (with four players, seat 2 is your partner)
 */
export function FiveRowTable({ view, names, onAction, onExit, error, subtitle, reactions = {}, overlay, gameOverActions }) {
  const [selectedId, setSelectedId] = useState(null);
  const [hint, setHint] = useState(null);           // { play, reasons } from Suggest
  const wide = useMediaQuery('(orientation: landscape) and (min-width: 700px)');
  const myTurn = waitingFor(view) === 0;
  const over = view.phase === 'gameOver';
  const hand = view.hands[0];
  const canPlay = useMemo(() => new Set(playable(view, 0).map(c => c.id)), [view]);
  const dead = useMemo(() => new Set(swappable(view, 0).map(c => c.id)), [view]);
  const deadAny = useMemo(() => new Set(hand.filter(c => c && isDead(view.chips, c)).map(c => c.id)), [view, hand]);
  const fixed = useMemo(() => locked(view), [view]);
  const selected = myTurn ? hand.find(c => c.id === selectedId) : null;
  const targets = useMemo(() => (selected ? spotsFor(view.chips, view.lines, selected, 0) : []), [view, selected]);
  const myColor = CHIP[view.colors[0]];
  const teams = view.sides < view.players;
  const others = Array.from({ length: view.players - 1 }, (_, i) => i + 1);
  const sides = Array.from({ length: view.sides }, (_, i) => i);
  /** "You & Phoebe", "Xavier & Ajax" — or just the player's name */
  const sideName = side => seatsOf(view, side).map(seat => names[seat]).join(' & ');
  const score = sides.map(side => `${sideName(side)} ${view.wins[side]}`).join(' · ');

  const send = action => { setSelectedId(null); setHint(null); onAction({ ...action, seat: 0 }); };

  const tapCard = card => {
    if (!myTurn) return;
    setHint(null);
    setSelectedId(id => (id === card.id ? null : card.id));
  };

  const tapSquare = (r, c) => {
    if (!myTurn) return;
    if (selected && targets.some(([a, b]) => a === r && b === c)) {
      return send({ type: 'play', cardId: selected.id, row: r, col: c });
    }
    // No card picked (or not one for here): use a card in your hand that matches this square
    const sq = BOARD[r][c];
    if (sq && view.chips[r][c] == null) {
      const match = hand.find(h => h && !jackKind(h) && cardKey(h) === sq.key);
      if (match) return send({ type: 'play', cardId: match.id, row: r, col: c });
    }
    if (hint && hint.play.row === r && hint.play.col === c) {
      return send({ type: 'play', cardId: hint.play.card.id, row: r, col: c });
    }
    setSelectedId(null);
  };

  const suggest = () => {
    if (!myTurn) return;
    const [best] = judgeAll(view.chips, view.lines, hand, 0, 'hard');
    if (!best) return;
    setHint({ play: best, reasons: explainPlay(best) });
    setSelectedId(best.card.id);
  };

  // What to show on each square
  const marks = {};
  const mark = (r, c, k) => { (marks[key(r, c)] ||= new Set()).add(k); };
  if (view.lastMove && view.lastMove.row != null) mark(view.lastMove.row, view.lastMove.col, 'last');
  // (A wild Jack can go on any empty square: lighting them all up would only dazzle)
  if (selected && jackKind(selected) !== 'wild') for (const [r, c] of targets) mark(r, c, jackKind(selected) === 'remove' ? 'takeOff' : 'target');
  if (hint && myTurn) mark(hint.play.row, hint.play.col, 'hint');

  const status = over ? '' : myTurn
    ? (selected
      ? (jackKind(selected) === 'wild' ? 'Wild Jack: tap any empty square.'
        : jackKind(selected) === 'remove' ? 'Tap one of the other chips to take it off.'
          : dead.has(selected.id) ? 'Both squares for that card are taken — swap it for a new one.'
            : 'Tap a lit-up square to put your chip there.')
      : canPass(view, 0) ? 'None of your cards can be played.' : 'Your turn — pick a card (or tap its square).')
    : `${names[waitingFor(view)] ?? names[1]} is thinking…`;

  const boardSize = wide ? 'min(calc(100dvh - 90px), calc(100vw - 380px), 720px)' : 'min(calc(100vw - 16px), calc(100dvh - 330px), 640px)';

  const board = (
    <div className="relative rounded-xl overflow-hidden shadow-2xl select-none bg-teal-900 p-[0.6%]"
      style={{ width: boardSize, aspectRatio: '1', containerType: 'inline-size', touchAction: 'manipulation' }}>
      <div className="grid w-full h-full gap-[0.4%]" style={{ gridTemplateColumns: `repeat(${SIZE}, 1fr)` }}>
        {BOARD.map((row, r) => row.map((sq, c) => {
          const m = marks[key(r, c)] ?? new Set();
          const chip = view.chips[r][c];
          const inLine = fixed.has(key(r, c));
          return (
            <button key={key(r, c)} type="button" onClick={() => tapSquare(r, c)}
              aria-label={sq ? `${sq.rank} of ${sq.suit}${chip != null ? (chip === 0 ? (teams ? ', your team\'s chip' : ', your chip') : ', their chip') : ''}` : 'free corner'}
              className="relative flex flex-col items-center justify-center rounded-[8%] overflow-hidden leading-none"
              style={{ background: sq ? '#fdfaf3' : 'linear-gradient(135deg, #fde68a, #f59e0b)', cursor: myTurn ? 'pointer' : 'default' }}>
              {sq ? (
                <>
                  <span className="font-bold" style={{ fontSize: '2.6cqw', color: RED.has(sq.suit) ? '#dc2626' : '#111827' }}>{sq.rank}</span>
                  <span style={{ fontSize: '3.2cqw', color: RED.has(sq.suit) ? '#dc2626' : '#111827' }}>{SUIT_SYMBOLS[sq.suit]}</span>
                </>
              ) : <span style={{ fontSize: '4.5cqw' }}>⭐</span>}
              {m.has('last') && <span className="absolute inset-0" style={{ background: 'rgba(250, 204, 21, 0.45)' }} />}
              {m.has('target') && <span className="absolute inset-0 animate-pulse" style={{ background: 'rgba(74, 222, 128, 0.55)', boxShadow: 'inset 0 0 0 3px #16a34a' }} />}
              {m.has('hint') && (
                <span className="absolute inset-0 flex items-start justify-end" style={{ boxShadow: 'inset 0 0 0 4px #facc15', background: 'rgba(74, 222, 128, 0.35)' }}>
                  <span style={{ fontSize: '2.4cqw' }}>💡</span>
                </span>
              )}
              {chip != null && (
                <span className="absolute rounded-full flex items-center justify-center"
                  style={{
                    inset: '9%', background: CHIP[view.colors[chip]].fill,
                    boxShadow: inLine ? '0 0 0 2px #fbbf24, 0 0 6px 2px #fbbf24' : '0 2px 4px rgba(0,0,0,.45)',
                  }}>
                  {inLine && <span style={{ fontSize: '3cqw' }}>★</span>}
                </span>
              )}
              {m.has('takeOff') && <span className="absolute rounded-full animate-pulse" style={{ inset: '4%', boxShadow: '0 0 0 3px #ef4444' }} />}
            </button>
          );
        }))}
      </div>
    </div>
  );

  const opponent = (
    <div className="flex flex-wrap justify-center gap-x-2">
      {others.map(seat => (
        <PlayerLine key={seat} name={teams && sideOf(view, seat) === 0 ? `${names[seat]} (partner)` : names[seat]}
          chip={CHIP[view.colors[sideOf(view, seat)]]} lines={linesOf(view, sideOf(view, seat))} toWin={view.toWin}
          active={waitingFor(view) === seat} reaction={reactions[seat]} cards={view.hands[seat].length} />
      ))}
    </div>
  );

  const side = (
    <div className={`flex flex-col items-center gap-2 ${wide ? 'w-[340px]' : 'w-full'}`}>
      {wide && opponent}
      {wide && <div className="h-4" />}
      <PlayerLine name={names[0]} chip={myColor} lines={linesOf(view, 0)} toWin={view.toWin} active={myTurn} reaction={reactions[0]} />
      <div className="text-center min-h-[2.5rem] max-w-md">
        <p className={`font-semibold ${error ? 'text-red-300' : 'text-white/85'}`}>{error || status}</p>
        <p className="text-white/50 text-sm">{describe(view.lastMove, names)}</p>
      </div>

      <div className="flex flex-wrap justify-center gap-1.5 max-w-full">
        {hand.map(card => {
          const isSel = selected?.id === card.id;
          const jk = jackKind(card);
          return (
            <div key={card.id} className="relative">
              <PlayingCard card={{ ...card, faceUp: true }} size="hand" lift={false} selected={isSel}
                disabled={myTurn && !canPlay.has(card.id) && !dead.has(card.id)}
                onClick={myTurn ? () => tapCard(card) : undefined} />
              {jk && (
                <span className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 text-[10px] font-bold px-1.5 rounded-full whitespace-nowrap ${jk === 'wild' ? 'bg-game-gold text-game-bg' : 'bg-red-600 text-white'}`}>
                  {jk === 'wild' ? 'WILD' : 'TAKE'}
                </span>
              )}
              {deadAny.has(card.id) && (
                <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 text-[10px] font-bold px-1.5 rounded-full bg-gray-700 text-white whitespace-nowrap">DEAD</span>
              )}
            </div>
          );
        })}
      </div>

      {hint && myTurn && (
        <div className="max-w-md bg-green-500/15 border border-green-400/40 rounded-2xl px-4 py-2 text-sm text-white/90">
          <div className="font-semibold text-green-300 mb-0.5">💡 Play the {cardName(hint.play.card)} on the 💡 square:</div>
          {hint.reasons.map(t => <div key={t}>• {t}</div>)}
        </div>
      )}

      {!over && (
        <div className="flex gap-2 flex-wrap justify-center">
          <Button variant="ghost" disabled={!myTurn || !canPlay.size} onClick={suggest}><Lightbulb size={16} className="inline -mt-0.5" /> Suggest</Button>
          {selected && dead.has(selected.id) && (
            <Button variant="primary" onClick={() => send({ type: 'swapDead', cardId: selected.id })}>
              <Repeat size={16} className="inline -mt-0.5" /> Swap the dead {cardName(selected)}
            </Button>
          )}
          {myTurn && canPass(view, 0) && <Button variant="primary" onClick={() => send({ type: 'pass' })}>Pass</Button>}
        </div>
      )}
    </div>
  );

  return (
    <div className={`min-h-screen bg-gradient-to-br ${BG} p-2 flex flex-col items-center gap-2 select-none`}>
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games">
            <ArrowLeft size={20} />
          </button>
          <RulesButton game="fiverow" title="Five in a Row" />
        </div>
        <div className="text-white/80 text-sm font-semibold">Five in a Row{subtitle ? ` · ${subtitle}` : ''}</div>
        <div className="text-white/70 text-xs text-right">
          <div className="font-semibold text-white/90">{score}</div>
          {view.draws > 0 && <div>{view.draws} drawn</div>}
        </div>
      </header>

      <div className={`flex ${wide ? 'flex-row items-start' : 'flex-col'} items-center gap-3`}>
        {!wide && opponent}
        {board}
        {side}
      </div>
      {overlay}

      {over && (
        <ResultPanel>
          <div className="text-5xl mb-2">{view.winner === 0 ? '🏆' : view.winner == null ? '🤝' : '😢'}</div>
          <h2 className="text-2xl font-bold text-game-gold mb-1">
            {view.winner == null ? 'It\'s a draw' : `${sideName(view.winner)} ${view.winner === 0 || teams ? 'win' : 'wins'}!`}
          </h2>
          <p className="text-white/60 text-sm mb-3">
            {view.reason === 'stuck'
              ? `Nobody could play a card, so the most chips on the board ${view.winner == null ? 'decides it — and that\'s a tie' : 'wins'}: ${chipCounts(view).map((n, i) => `${sideName(i)} ${n}`).join(' · ')}.`
              : view.toWin > 1 ? `${view.toWin} lines of five.` : 'A line of five.'}
          </p>
          <p className="text-white/80 text-sm mb-4">{score}{view.draws ? ` · ${view.draws} drawn` : ''}</p>
          {gameOverActions}
        </ResultPanel>
      )}
    </div>
  );
}

function PlayerLine({ name, chip, lines, toWin, active, reaction, cards }) {
  return (
    <div className={`flex items-center gap-2 text-sm px-3 py-1 rounded-full ${active ? 'bg-game-gold text-game-bg font-bold' : 'text-white/70'}`}>
      <span className="inline-block w-3.5 h-3.5 rounded-full" style={{ background: chip.fill }} />
      {name} · {chip.name} · {toWin > 1 ? `${lines} of ${toWin} lines` : lines ? 'a line!' : 'no line yet'}{cards != null ? ` · ${cards} cards` : ''}
      {reaction && <span>{reaction}</span>}
    </div>
  );
}
