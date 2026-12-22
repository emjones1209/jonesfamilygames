/**
 * FourRowTable — the Four in a Row screen, drawn from a game view (see
 * fourRowEngine.js) in which the player looking at it is seat 0. Used by the
 * single-player game and by play-together tables. Tap anywhere in a column to
 * drop a disc into it.
 */
import { useEffect, useState } from 'react';
import { ArrowLeft, Lightbulb, Undo2 } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button } from '../../components/Button';
import { RulesButton } from '../../components/RulesButton';
import { ResultPanel } from '../cards/GameSetup';
import { waitingFor, landing, suggest, colourOf, ROWS, COLS } from './fourRowEngine';

const DISCS = {
  red: { fill: 'radial-gradient(circle at 35% 30%, #fca5a5, #dc2626 55%, #991b1b)', name: 'Red' },
  yellow: { fill: 'radial-gradient(circle at 35% 30%, #fef9c3, #facc15 55%, #a16207)', name: 'Yellow' },
};
const SHOW_WIN_MS = 1600;          // time to see the four before the result covers them
const COLUMNS = Array.from({ length: COLS }, (_, c) => c);
const w = 100 / COLS, h = 100 / ROWS;

export function FourRowTable({ view, names, onAction, onExit, error, subtitle, reactions = {}, overlay, gameOverActions, onUndo }) {
  const [hint, setHint] = useState(null);          // { col, reason, moveNo } from Suggest
  const [shown, setShown] = useState(false);       // the result, a moment after the last disc lands
  const myTurn = waitingFor(view) === 0;
  const over = view.phase === 'gameOver';
  useEffect(() => {
    if (!over) return undefined;
    const timer = setTimeout(() => setShown(true), SHOW_WIN_MS);
    return () => { clearTimeout(timer); setShown(false); };
  }, [over]);

  const tip = hint && myTurn && hint.moveNo === view.moveNo ? hint : null;
  const drop = col => { if (myTurn && landing(view.board, col) >= 0) onAction({ type: 'drop', seat: 0, col }); };
  const mine = DISCS[colourOf(view, 0)];
  const status = over ? (view.winner == null ? 'The board is full.' : `${names[view.winner]} made four in a row!`)
    : myTurn ? 'Your turn: tap a column.' : `${names[1]} is thinking…`;

  return (
    <div className="min-h-screen bg-gradient-to-br from-game-bg to-blue-950 p-3 flex flex-col items-center gap-2 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games"><ArrowLeft size={20} /></button>
          <RulesButton game="fourrow" title="Four in a Row" />
        </div>
        <div className="text-white/80 text-sm font-semibold">Four in a Row{subtitle ? ` · ${subtitle}` : ''}</div>
        <div className="text-white/70 text-xs text-right">
          <div className="font-semibold text-white/90">{names[0]} {view.wins[0]} · {names[1]} {view.wins[1]}</div>
          {view.draws > 0 && <div>{view.draws} drawn</div>}
        </div>
      </header>

      <div className="flex gap-2">
        {[0, 1].map(seat => (
          <div key={seat} className={`flex items-center gap-2 text-sm px-3 py-1.5 rounded-full ${waitingFor(view) === seat ? 'bg-game-gold text-game-bg font-bold' : 'bg-white/5 text-white/70'}`}>
            <span className="w-4 h-4 rounded-full" style={{ background: DISCS[colourOf(view, seat)].fill }} />
            {names[seat]} · {DISCS[colourOf(view, seat)].name}
            {reactions[seat] && <span>{reactions[seat]}</span>}
          </div>
        ))}
      </div>

      <div className="flex-1 flex flex-col items-center justify-center gap-3">
        <div className="relative rounded-2xl overflow-hidden shadow-2xl border-4 border-blue-800 bg-slate-900"
          style={{ width: 'min(calc(100vw - 24px), calc((100dvh - 260px) * 7 / 6), 700px)', aspectRatio: `${COLS} / ${ROWS}`, touchAction: 'manipulation' }}>
          {/* The discs, behind the board so they're seen falling through its holes */}
          <AnimatePresence initial={false}>
            {view.board.map((seat, i) => {
              if (seat === null) return null;
              const r = Math.floor(i / COLS), c = i % COLS, won = view.line?.includes(i);
              return (
                <motion.div key={i} className="absolute flex items-center justify-center" style={{ width: `${w}%`, height: `${h}%`, left: `${c * w}%` }}
                  initial={{ top: `${-h}%` }} animate={{ top: `${r * h}%` }} exit={{ top: '110%', transition: { duration: 0.35 } }}
                  transition={{ type: 'spring', stiffness: 160, damping: 17, mass: 0.7 }}>
                  <div className={`rounded-full flex items-center justify-center ${won ? 'animate-pulse' : ''}`}
                    style={{ width: '92%', height: '92%', background: DISCS[colourOf(view, seat)].fill, opacity: view.line && !won ? 0.45 : 1 }}>
                    {won && <span className="text-3xl md:text-4xl">⭐</span>}
                    {!won && !over && view.lastMove?.cell === i && <span className="w-1/4 h-1/4 rounded-full bg-black/40" />}
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
          {/* The board, with a hole for each space */}
          <div className="absolute inset-0 pointer-events-none"
            style={{ backgroundImage: 'radial-gradient(circle closest-side, transparent 82%, #1e3a8a 84%, #2563eb 90%)', backgroundSize: `calc(100% / ${COLS}) calc(100% / ${ROWS})` }} />
          <div className="absolute inset-0 flex">
            {COLUMNS.map(c => {
              const cell = landing(view.board, c);
              return (
                <button key={c} type="button" onClick={() => drop(c)} disabled={!myTurn || cell < 0} aria-label={`Drop in column ${c + 1}`}
                  className={`relative flex-1 h-full ${tip?.col === c ? 'bg-green-400/30' : myTurn ? 'hover:bg-white/10' : ''}`}>
                  {tip?.col === c && cell >= 0 && (
                    <span className="absolute left-0 right-0 flex items-center justify-center" style={{ top: `${Math.floor(cell / COLS) * h}%`, height: `${h}%` }}>
                      <span className="rounded-full border-4 border-dashed border-green-300 opacity-90" style={{ width: '80%', height: '80%', background: mine.fill }} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="text-center min-h-[2.75rem] max-w-md">
          <p className={`font-semibold ${error ? 'text-red-300' : myTurn ? 'text-game-gold' : 'text-white/85'}`}>{error || status}</p>
          {tip && <p className="text-green-300 text-sm">💡 {tip.reason}</p>}
        </div>
        <div className="flex gap-2 justify-center">
          <Button variant="ghost" disabled={!myTurn} onClick={() => setHint({ ...suggest(view, 0), moveNo: view.moveNo })}><Lightbulb size={16} /> Suggest</Button>
          {onUndo && <Button variant="ghost" disabled={!onUndo.enabled} onClick={onUndo.run}><Undo2 size={16} /> Undo</Button>}
        </div>
      </div>
      {overlay}

      {over && shown && (
        <ResultPanel>
          <div className="text-5xl mb-2">{view.winner === 0 ? '🏆' : view.winner == null ? '🤝' : '😢'}</div>
          <h2 className="text-2xl font-bold text-game-gold mb-1">{view.winner == null ? 'It\'s a draw' : view.winner === 0 ? 'You win!' : `${names[1]} wins!`}</h2>
          <p className="text-white/80 text-sm mb-4">{names[0]} {view.wins[0]} · {names[1]} {view.wins[1]}{view.draws ? ` · ${view.draws} drawn` : ''}</p>
          {gameOverActions}
        </ResultPanel>
      )}
    </div>
  );
}
