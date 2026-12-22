/**
 * CrazyTable — the Crazy Eights screen, drawn from a game view (see
 * crazyEngine.js) in which the player looking at it is seat 0. Used by the
 * single-player game and by play-together tables.
 */
import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '../../components/Button';
import { PlayingCard } from '../../components/PlayingCard';
import { RulesButton } from '../../components/RulesButton';
import { ResultPanel } from '../cards/GameSetup';
import { SUITS, SUIT_SYMBOLS, RANK_VALUES } from '../../utils/cardEngine';
import { waitingFor, playable, topCard, powerOf, handPoints } from './crazyEngine';

const RED = new Set(['hearts', 'diamonds']);
const SUIT_ORDER = ['spades', 'hearts', 'clubs', 'diamonds'];
const POWER_LABEL = { wild: 'WILD', two: '+2', skip: 'SKIP', reverse: 'TURN' };
const name = card => `${card.rank}${SUIT_SYMBOLS[card.suit]}`;
const byHand = (a, b) => SUIT_ORDER.indexOf(a.suit) - SUIT_ORDER.indexOf(b.suit) || RANK_VALUES[a.rank] - RANK_VALUES[b.rank];

function describe(m, names, players) {
  if (!m) return '';
  const you = m.seat === 0, who = names[m.seat], s = you ? '' : 's';
  if (m.kind === 'keep') return `${who} keep${s} the card and pass${you ? '' : 'es'}.`;
  if (m.kind === 'draw') return m.n ? `${who} draw${s} ${m.n === 1 ? 'a card' : `${m.n} cards`}${m.forced ? ' 😬' : ''}.` : `${who} can't go, and there are no cards to draw.`;
  const what = { wild: ` and call${s} ${SUIT_SYMBOLS[m.suit]}`, two: ': +2!', skip: ': skip!', reverse: players === 2 ? ': skip!' : ': turn around!' }[m.power] ?? '';
  return `${who} play${s} ${name(m.card)}${what}${what ? '' : '.'}`;
}

/** @param names [you, then the others in turn order] */
export function CrazyTable({ view, names, onAction, onExit, error, subtitle, reactions = {}, overlay, gameOverActions }) {
  const [eight, setEight] = useState(null);              // the 8 you're about to play, while you choose a suit
  const v = view;
  const myTurn = waitingFor(v) === 0;
  const can = new Set(playable(v, 0).map(c => c.id));
  const hand = [...v.hands[0]].sort(byHand);
  const over = v.phase !== 'playing';
  const others = Array.from({ length: v.players - 1 }, (_, i) => i + 1);
  const small = hand.length > 12;
  const send = action => { setEight(null); onAction({ ...action, seat: 0 }); };
  const tap = card => {
    if (!myTurn || !can.has(card.id)) return;
    if (card.rank === '8') setEight(e => (e === card.id ? null : card.id));
    else send({ type: 'play', cardId: card.id });
  };
  const choosing = myTurn && eight && can.has(eight);

  const status = over ? '' : !myTurn ? `${names[waitingFor(v)]} is thinking…`
    : choosing ? 'Which suit?'
      : v.drawn ? 'It fits! Play the card you drew, or keep it.'
        : v.owed ? (can.size ? `Put a 2 on it, or draw ${v.owed}.` : `No 2 to answer with: draw ${v.owed}.`)
          : can.size ? 'Your turn: play a card that\'s lit up.' : 'Nothing fits: draw a card.';

  return (
    <div className="min-h-screen bg-gradient-to-br from-game-bg to-violet-950 p-2 flex flex-col items-center gap-2 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games"><ArrowLeft size={20} /></button>
          <RulesButton game="crazy8" title="Crazy Eights" />
        </div>
        <div className="text-white/80 text-sm font-semibold">Crazy Eights{subtitle ? ` · ${subtitle}` : ''}</div>
        <div className="text-white/60 text-xs text-right">{v.target ? <>Hand {v.handNo}<br />First to {v.target}</> : 'One hand'}</div>
      </header>

      <div className="flex flex-wrap justify-center gap-2">
        {others.map(seat => (
          <Player key={seat} name={names[seat]} cards={v.hands[seat].length} score={v.target ? v.scores[seat] : null}
            active={waitingFor(v) === seat} reaction={reactions[seat]} />
        ))}
      </div>

      {/* The stock and the pile */}
      <div className="flex-1 flex items-center justify-center gap-5 py-2">
        <div className="flex flex-col items-center gap-1">
          <button type="button" disabled={!myTurn || !!v.drawn} onClick={() => send({ type: 'draw' })} aria-label="Draw from the stock"
            className={`rounded-2xl ${myTurn && !v.drawn && !can.size ? 'ring-4 ring-game-gold animate-pulse' : ''}`}>
            <PlayingCard card={{ faceUp: false }} faceDown size="lg" lift={false} />
          </button>
          <span className="text-white/50 text-xs">{v.stock.length} left</span>
        </div>
        <div className="flex flex-col items-center gap-1">
          <PlayingCard key={topCard(v).id} card={{ ...topCard(v), faceUp: true }} size="lg" lift={false} />
          <span className="text-white/50 text-xs">{v.pile.length} played</span>
        </div>
        <div className="flex flex-col items-center gap-1 w-20">
          <span className={`w-14 h-14 rounded-full bg-white flex items-center justify-center text-4xl leading-none ${RED.has(v.suit) ? 'text-red-600' : 'text-gray-900'}`}
            aria-label={`The suit is ${v.suit}`}>{SUIT_SYMBOLS[v.suit]}</span>
          <span className="text-white/70 text-xs font-semibold">to match</span>
          {v.players > 2 && <span className="text-white/60 text-xs whitespace-nowrap">Play goes {v.dir === 1 ? '↻' : '↺'}</span>}
        </div>
      </div>

      <div className="text-center min-h-[2.75rem]">
        <p className={`font-semibold ${error ? 'text-red-300' : myTurn ? 'text-game-gold' : 'text-white/85'}`}>{error || status}</p>
        <p className="text-white/50 text-sm">{describe(v.lastMove, names, v.players)}</p>
      </div>

      <div className="flex gap-2 flex-wrap justify-center min-h-[56px]">
        {choosing ? SUITS.map(suit => (
          <button key={suit} type="button" onClick={() => send({ type: 'play', cardId: eight, suit })} aria-label={`Call ${suit}`}
            className={`w-16 h-14 rounded-2xl bg-white text-3xl leading-none active:scale-95 ${RED.has(suit) ? 'text-red-600' : 'text-gray-900'}`}>{SUIT_SYMBOLS[suit]}</button>
        )) : myTurn && (v.drawn
          ? <Button variant="ghost" onClick={() => send({ type: 'pass' })}>Keep it</Button>
          : <Button variant={can.size ? 'ghost' : 'primary'} onClick={() => send({ type: 'draw' })}>Draw {v.owed || 'a card'}</Button>)}
      </div>

      <div className="flex flex-wrap justify-center gap-1.5 max-w-5xl pb-1">
        {hand.map(card => {
          const power = powerOf(card, v.special);
          return (
            <div key={card.id} className="relative">
              <PlayingCard card={{ ...card, faceUp: true }} size={small ? 'xs' : 'hand'} lift={false} selected={eight === card.id && !!choosing}
                disabled={myTurn && !can.has(card.id)} onClick={myTurn ? () => tap(card) : undefined}
                className={myTurn && can.has(card.id) ? '!border-green-400 ring-2 ring-green-400' : ''} />
              {power && (
                <span className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 text-[10px] font-bold px-1.5 rounded-full whitespace-nowrap pointer-events-none ${power === 'wild' ? 'bg-game-gold text-game-bg' : 'bg-violet-700 text-white'}`}>
                  {power === 'reverse' && v.players === 2 ? 'SKIP' : POWER_LABEL[power]}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <Player name={names[0]} cards={hand.length} score={v.target ? v.scores[0] : null} active={myTurn} reaction={reactions[0]} />
      {overlay}

      {over && (
        <ResultPanel>
          <div className="text-5xl mb-2">{v.handWinner === 0 ? '🎉' : '🃏'}</div>
          <h2 className="text-2xl font-bold text-game-gold mb-1">
            {names[v.handWinner]} {v.handWinner === 0 ? 'win' : 'wins'}{v.phase === 'gameOver' ? (v.target ? ' the game!' : '!') : ' the hand!'}
          </h2>
          <p className="text-white/60 text-sm mb-3">
            {v.blocked ? 'Nobody could go, so the lowest hand wins: ' : 'Out of cards: '}{v.handScore} points.
          </p>
          <div className="flex flex-col gap-1 mb-4 text-sm">
            {names.slice(0, v.players).map((n, seat) => (
              <div key={seat} className={`flex justify-between rounded-lg px-3 py-1.5 ${seat === v.handWinner ? 'bg-game-gold/20 text-white' : 'bg-white/5 text-white/80'}`}>
                <span>{n}{v.hands[seat].length ? <span className="text-white/40"> · held {handPoints(v.hands[seat])}</span> : ''}</span>
                {v.target > 0 && <b>{v.scores[seat]}</b>}
              </div>
            ))}
          </div>
          {v.phase === 'gameOver' ? gameOverActions : <Button variant="gold" className="w-full" onClick={() => onAction({ type: 'nextHand' })}>Next hand</Button>}
        </ResultPanel>
      )}
    </div>
  );
}

function Player({ name: who, cards, score, active, reaction }) {
  return (
    <div className={`flex items-center gap-2 text-sm px-3 py-1.5 rounded-full ${active ? 'bg-game-gold text-game-bg font-bold' : 'bg-white/5 text-white/75'}`}>
      <span>{who}</span>
      <span className={cards === 1 ? 'font-black text-red-500 bg-white rounded-full px-2' : ''}>{cards === 1 ? 'LAST CARD!' : `🂠 ${cards}`}</span>
      {score != null && <span className="opacity-80">· {score} pts</span>}
      {reaction && <span>{reaction}</span>}
    </div>
  );
}
