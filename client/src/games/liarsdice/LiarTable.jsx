/**
 * LiarTable — the Liar's Dice screen, drawn from a game view (see
 * liarEngine.js) in which the player looking at it is seat 0. Used by the
 * single-player game and by play-together tables.
 */
import { useState } from 'react';
import { ArrowLeft, Minus, Plus } from 'lucide-react';
import { motion } from 'framer-motion';
import { Button } from '../../components/Button';
import { RulesButton } from '../../components/RulesButton';
import { ResultPanel } from '../cards/GameSetup';
import { Pips } from '../dice/Pips';
import { store } from '../../utils/store';
import { waitingFor, totalDice, matching, lowestBids, beats, chanceOf, FACES } from './liarEngine';

const SIZE = {
  sm: { box: 'w-6 h-6 md:w-9 md:h-9 rounded-md md:rounded-lg p-0.5 md:p-1', pip: 'w-1 h-1 md:w-[7px] md:h-[7px]' },
  md: { box: 'w-12 h-12 rounded-xl p-1.5', pip: 'w-2 h-2' },
  lg: { box: 'w-14 h-14 md:w-[72px] md:h-[72px] rounded-2xl p-2', pip: 'w-2.5 h-2.5 md:w-3 md:h-3' },
};

/** A die: its face, or a ? while it's hidden. lit: it counts towards the bid (dim: it doesn't). */
function Die({ value, size = 'sm', lit, dim }) {
  const { box, pip } = SIZE[size];
  if (!value) return <span className={`${box} bg-emerald-800 border border-emerald-600 flex items-center justify-center text-emerald-300/70 font-bold`} aria-label="A hidden die">?</span>;
  return (
    <motion.span initial={{ rotate: -90, scale: 0.6 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}
      className={`${box} grid grid-cols-3 grid-rows-3 shadow ${lit ? 'bg-game-gold ring-2 ring-white' : 'bg-white'} ${dim ? 'opacity-35' : ''}`} aria-label={`A ${value}`}>
      <Pips value={value} className={pip} />
    </motion.span>
  );
}
const Bid = ({ bid }) => (
  <span className="inline-flex items-center gap-2 font-black"><span className="text-4xl">{bid.n} ×</span><Die value={bid.face} size="md" /></span>
);

const percent = x => (x >= 0.995 ? 'certain' : x < 0.005 ? 'almost no chance' : `about ${Math.round(x * 100)}%`);

/** @param onSkip  single-player only: once you're out, play the rest straight through */
export function LiarTable({ view, names, onAction, onExit, error, subtitle, reactions = {}, overlay, gameOverActions, onSkip }) {
  const v = view;
  const [choice, setChoice] = useState(null);          // the bid you're making: { key, n, face }
  const [odds, setOdds] = useState(() => store.get('liarsdice:odds', false));
  const myTurn = waitingFor(v) === 0;
  const total = totalDice(v);
  const showing = v.phase !== 'playing';
  const { result } = v;
  const mine = v.dice[0], out = !v.counts[0];
  const seats = Array.from({ length: v.players }, (_, i) => i);
  const lastBid = seat => v.bids.findLast(b => b.seat === seat);

  // Start from the lowest bid you can make on the number you've most of
  const lowest = lowestBids(v), key = `${v.roundNo}:${v.bids.length}`;
  const start = [...lowest].sort((a, b) => (matching(mine, b.face) - b.n) - (matching(mine, a.face) - a.n))[0];
  const bid = choice?.key === key ? choice : start && { key, ...start };
  const pickFace = face => {
    const least = lowest.find(b => b.face === face);
    if (least) setChoice({ key, face, n: Math.max(least.n, bid.n) });
  };
  const step = by => setChoice({ ...bid, key, n: bid.n + by });
  const canStep = by => bid && bid.n + by >= 1 && bid.n + by <= total && beats({ ...bid, n: bid.n + by }, v.bid);
  const send = action => onAction({ ...action, seat: 0 });
  const s = seat => (seat === 0 ? '' : 's');

  const status = showing ? '' : out ? 'You\'re out of dice. Watch the others!'
    : myTurn ? (!v.bid ? 'You start: make a bid.' : 'Your turn: bid higher, or call them a liar.') : `${names[v.turn]} is thinking…`;

  return (
    <div className="min-h-screen bg-gradient-to-br from-game-bg to-emerald-950 p-3 flex flex-col items-center gap-3 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games"><ArrowLeft size={20} /></button>
          <RulesButton game="liarsdice" title="Liar's Dice" />
        </div>
        <div className="text-white/80 text-sm font-semibold">Liar&apos;s Dice{subtitle ? ` · ${subtitle}` : ''}</div>
        <div className="text-white/60 text-xs text-right">Round {v.roundNo}<br />{showing ? v.dice.flat().length : total} dice in play</div>
      </header>

      {/* The others: their dice stay hidden until someone calls */}
      <div className="flex flex-wrap justify-center gap-2 w-full max-w-6xl">
        {seats.slice(1).map(seat => {
          const said = lastBid(seat);
          return (
            <div key={seat} className={`rounded-2xl px-2 md:px-3 py-1.5 md:py-2 flex flex-col items-center gap-1 border-2 min-w-[110px] ${waitingFor(v) === seat ? 'border-game-gold bg-white/10' : 'border-transparent bg-white/5'} ${v.dice[seat].length ? '' : 'opacity-40'}`}>
              <span className="text-white text-sm font-semibold">{names[seat]}{reactions[seat] ? ` ${reactions[seat]}` : ''}{v.wins[seat] ? <span className="text-game-gold"> 🏆{v.wins[seat]}</span> : ''}</span>
              <span className="flex gap-1 min-h-[1.5rem] md:min-h-[2.25rem] items-center">
                {v.dice[seat].length ? v.dice[seat].map((d, i) => <Die key={`${v.roundNo}-${i}-${d}`} value={d} lit={showing && matching([d], v.bid.face) > 0} dim={showing && !matching([d], v.bid.face)} />)
                  : <span className="text-white/60 text-sm">Out</span>}
              </span>
              <span className="text-xs text-white/60 h-4">{result?.caller === seat ? '“Liar!”' : said ? `bid ${said.n} × ${said.face}` : ''}</span>
            </div>
          );
        })}
      </div>

      {/* The bid to beat, or how it turned out */}
      <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center text-white">
        {showing && result ? (
          <>
            <p className="text-lg">{names[result.caller]} called {result.bid.seat === 0 ? 'you' : names[result.bid.seat]} a liar!</p>
            <p className="flex items-center gap-3 flex-wrap justify-center">
              <span className="text-white/70">The bid was</span><Bid bid={result.bid} />
              <span className="text-white/70">and there {result.actual === 1 ? 'was' : 'were'}</span><b className="text-3xl text-game-gold">{result.actual}</b>
            </p>
            <p className="font-semibold">
              {result.honest ? 'It was true! ' : 'It was a lie! '}
              {names[result.loser]} lose{s(result.loser)} a die{v.counts[result.loser] ? '.' : `, and ${result.loser === 0 ? 'are' : 'is'} out!`}
            </p>
            <p className="text-white/50 text-xs">Gold dice counted. 1s are wild.</p>
            {v.phase === 'handOver' && (
              <div className="flex gap-2 mt-1">
                {out && onSkip && <Button variant="ghost" onClick={onSkip}>Skip to the end</Button>}
                <Button variant="gold" onClick={() => onAction({ type: 'nextRound' })}>Next round</Button>
              </div>
            )}
          </>
        ) : v.bid ? (
          <>
            <p className="text-white/70 text-sm">{names[v.bid.seat]} {v.bid.seat === 0 ? 'say' : 'says'} there are at least</p>
            <motion.div key={v.bids.length} initial={{ scale: 1.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}><Bid bid={v.bid} /></motion.div>
            {odds && !out && v.bid.seat !== 0 && <p className="text-emerald-300 text-sm">Going by your dice: {percent(chanceOf(v, 0, v.bid))}</p>}
          </>
        ) : <p className="text-white/60">No bids yet. How many of a number are there, among all {total} dice?</p>}
        <p className={`font-semibold min-h-[1.5rem] ${error ? 'text-red-300' : myTurn ? 'text-game-gold' : 'text-white/80'}`}>{error || status}</p>
      </div>

      {/* Your bid */}
      {myTurn && (
        <div className="flex flex-col items-center gap-3 card-panel !p-4">
          {bid && (
            <div className="flex flex-wrap items-center justify-center gap-4">
              <div className="flex items-center gap-2">
                <button type="button" aria-label="One fewer" disabled={!canStep(-1)} onClick={() => step(-1)} className="w-12 h-12 rounded-xl bg-white/10 text-white flex items-center justify-center disabled:opacity-25 active:scale-95"><Minus size={20} /></button>
                <span className="text-4xl font-black text-white w-14 text-center">{bid.n}</span>
                <button type="button" aria-label="One more" disabled={!canStep(1)} onClick={() => step(1)} className="w-12 h-12 rounded-xl bg-white/10 text-white flex items-center justify-center disabled:opacity-25 active:scale-95"><Plus size={20} /></button>
              </div>
              <div className="flex gap-1.5">
                {FACES.map(face => {
                  const ok = lowest.some(b => b.face === face);
                  return (
                    <button key={face} type="button" disabled={!ok} onClick={() => pickFace(face)} aria-label={`Bid on ${face}s`}
                      className={`rounded-2xl p-1 border-4 active:scale-95 disabled:opacity-25 ${bid.face === face ? 'border-game-gold' : 'border-transparent'}`}><Die value={face} size="md" /></button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="flex gap-3 w-full">
            {v.bid && <Button variant="danger" className="flex-1 text-lg" onClick={() => send({ type: 'call' })}>Liar!</Button>}
            {bid && <Button variant="gold" className="flex-1 text-lg whitespace-nowrap" onClick={() => send({ type: 'bid', n: bid.n, face: bid.face })}>Bid {bid.n} × {bid.face}</Button>}
          </div>
          {odds && bid && <p className="text-emerald-300 text-sm">Your bid is true: {percent(chanceOf(v, 0, bid))}</p>}
        </div>
      )}

      <div className={`rounded-2xl px-4 py-3 flex flex-col items-center gap-2 ${myTurn ? 'bg-white/10' : 'bg-white/5'}`}>
        <span className="flex gap-2 min-h-[56px] items-center">
          {mine.length ? mine.map((d, i) => <Die key={`${v.roundNo}-${i}`} value={d} size="lg" lit={showing && !!matching([d], v.bid.face)} dim={showing && !matching([d], v.bid.face)} />)
            : <span className="text-white/60">You&apos;re out</span>}
        </span>
        <span className="text-white/70 text-sm">Your dice{reactions[0] ? ` ${reactions[0]}` : ''}{v.wins[0] ? <span className="text-game-gold"> · 🏆{v.wins[0]}</span> : ''}{lastBid(0) && !showing ? ` · you bid ${lastBid(0).n} × ${lastBid(0).face}` : ''}</span>
      </div>
      <label className="flex items-center gap-2 text-white/60 text-sm min-h-[44px]">
        <input type="checkbox" checked={odds} className="w-5 h-5" onChange={e => { setOdds(e.target.checked); store.set('liarsdice:odds', e.target.checked); }} />
        Show me the odds
      </label>
      {overlay}

      {v.phase === 'gameOver' && (
        <ResultPanel>
          <div className="text-5xl mb-2">{v.winner === 0 ? '🏆' : '🎲'}</div>
          <h2 className="text-2xl font-bold text-game-gold mb-1">{v.winner === 0 ? 'You win!' : `${names[v.winner]} wins!`}</h2>
          <p className="text-white/70 text-sm mb-4">
            {names[result.loser]} lost the last die: the bid was {result.bid.n} × {result.bid.face}, and there {result.actual === 1 ? 'was' : 'were'} {result.actual}.
          </p>
          {gameOverActions}
        </ResultPanel>
      )}
    </div>
  );
}
