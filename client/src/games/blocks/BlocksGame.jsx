/**
 * Block Puzzle: drag shapes into the grid (or tap a shape, then where it goes)
 * and fill rows and columns to clear them. No clock. A game in progress is
 * kept on this device.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Undo2 } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button } from '../../components/Button';
import { RulesButton } from '../../components/RulesButton';
import { ResultPanel } from '../cards/GameSetup';
import { useAuth } from '../../context/AuthContext';
import { store } from '../../utils/store';
import api from '../../utils/api';
import { SIZE, shapeOf, newGame, place, fitAt, placesFor, drop } from './blocksLogic';

const LIFT = 70;                 // a dragged shape floats this far above your finger, so you can see it
const block = color => ({ background: color, boxShadow: 'inset 0 2px 0 rgba(255,255,255,.45), inset 0 -3px 0 rgba(0,0,0,.22)' });

function Shape({ id, cell }) {
  const { rows, cols, cells, color } = shapeOf(id);
  return (
    <div className="relative" style={{ width: cols * cell, height: rows * cell }}>
      {cells.map(([r, c]) => <div key={`${r}${c}`} className="absolute rounded-[18%]" style={{ left: c * cell + 1, top: r * cell + 1, width: cell - 2, height: cell - 2, ...block(color) }} />)}
    </div>
  );
}

export default function BlocksGame() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const me = user?.id ?? 'guest', saveKey = `blocks:${me}:game`, bestKey = `blocks:${me}:best`;
  const [game, setGame] = useState(() => store.get(saveKey, null) ?? newGame());
  const [before, setBefore] = useState(null);             // the game before the last shape, for Undo
  const [best, setBest] = useState(() => store.get(bestKey, 0));
  const [bestAtStart, setBestAtStart] = useState(best);
  const [picked, setPicked] = useState(null);             // the tray's shape you've tapped
  const [drag, setDrag] = useState(null);                 // { n, x, y, cell, spot: [r, c] or null }
  const [moveNo, setMoveNo] = useState(0);
  const board = useRef(null), dragging = useRef(null);

  useEffect(() => { if (game.over) store.remove(saveKey); else store.set(saveKey, game); }, [game, saveKey]);

  const put = (n, r, c) => {
    const next = place(game, n, r, c);
    if (next === game) return;
    setBefore(game);
    setGame(next);
    setPicked(null);
    setMoveNo(m => m + 1);
    if (next.score > best) { setBest(next.score); store.set(bestKey, next.score); }
    if (next.over) api.post('/scores', { game: 'blocks', score: next.score, metadata: { lines: next.lines } }).catch(() => {});
  };
  const restart = () => { setGame(newGame()); setBefore(null); setPicked(null); setBestAtStart(best); };
  const undo = () => { setGame(before); setBefore(null); setPicked(null); };

  /** Where a shape held here would land: the nearest place it fits, within about a square. */
  const spotFor = (id, x, y, cell) => {
    const rect = board.current.getBoundingClientRect(), { rows, cols } = shapeOf(id);
    const c = (x - rect.left) / cell - cols / 2, r = (y - rect.top) / cell - rows / 2;
    let found = null, near = 1.1;
    for (let dr = 0; dr <= 1; dr++) {
      for (let dc = 0; dc <= 1; dc++) {
        const at = [Math.floor(r) + dr, Math.floor(c) + dc], away = Math.hypot(at[0] - r, at[1] - c);
        if (away < near && fitAt(game.board, id, ...at)) { near = away; found = at; }
      }
    }
    return found;
  };
  const down = (e, n) => {
    if (game.over || dragging.current || game.tray[n] === null) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not essential */ }
    dragging.current = { n, pointer: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, lift: e.pointerType === 'mouse' ? 0 : LIFT };
  };
  const move = e => {
    const d = dragging.current;
    if (d?.pointer !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 8) return;
    d.moved = true;
    const id = game.tray[d.n], cell = board.current.getBoundingClientRect().width / SIZE;
    const x = e.clientX, y = e.clientY - d.lift;
    d.spot = spotFor(id, x, y, cell);
    setPicked(null);
    setDrag({ n: d.n, x, y, cell, spot: d.spot });
  };
  const up = e => {
    const d = dragging.current;
    if (d?.pointer !== e.pointerId) return;
    dragging.current = null;
    setDrag(null);
    if (e.type === 'pointercancel') return;
    if (!d.moved) setPicked(p => (p === d.n ? null : d.n));
    else if (d.spot) put(d.n, ...d.spot);
  };
  /** Tapped a square with a shape picked: put it so that it covers that square, as near the middle as it can. */
  const tapSquare = i => {
    if (picked === null) return;
    const id = game.tray[picked], r = Math.floor(i / SIZE), c = i % SIZE, { cells, rows, cols } = shapeOf(id);
    const options = cells.map(([dr, dc]) => ({ at: [r - dr, c - dc], off: Math.hypot(dr - (rows - 1) / 2, dc - (cols - 1) / 2) }))
      .filter(o => fitAt(game.board, id, ...o.at)).sort((a, b) => a.off - b.off);
    if (options.length) put(picked, ...options[0].at);
  };

  const ghost = drag?.spot ? drop(game.board, game.tray[drag.n], ...drag.spot) : null;
  const shade = new Set(ghost?.cells), going = new Set(ghost?.cleared);
  const ghostColor = drag ? shapeOf(game.tray[drag.n]).color : null;
  const { last } = game;
  const record = game.over && game.score > bestAtStart;

  return (
    <div className="min-h-screen bg-gradient-to-b from-game-bg to-violet-950 flex flex-col items-center gap-3 p-3 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={() => navigate('/')} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back (your game is kept)"><ArrowLeft size={20} /></button>
          <RulesButton game="blocks" title="Block Puzzle" />
        </div>
        <div className="text-center"><div className="text-3xl font-black text-white leading-none">{game.score}</div><div className="text-white/50 text-xs">Best {best}</div></div>
        <Button variant="ghost" className="!px-4 !min-h-[44px]" onClick={undo} disabled={!before}><Undo2 size={16} /> Undo</Button>
      </header>

      <div className="flex-1 flex flex-col landscape:flex-row items-center justify-center gap-5 landscape:gap-10">
        <div ref={board} className="relative grid rounded-xl overflow-hidden bg-slate-900 border-2 border-white/20 shadow-2xl shrink-0 w-[min(calc(100vw_-_24px),calc(100dvh_-_320px),640px)] landscape:w-[min(calc(100dvh_-_100px),60vw,720px)]"
          style={{ gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${SIZE}, minmax(0, 1fr))`, aspectRatio: '1' }}>
          {game.board.map((id, i) => (
            <button key={i} type="button" tabIndex={picked === null ? -1 : 0} onClick={() => tapSquare(i)} aria-label={`Row ${Math.floor(i / SIZE) + 1}, column ${(i % SIZE) + 1}${id === null ? '' : ', filled'}`}
              className="min-w-0 min-h-0 p-px">
              <div className="w-full h-full rounded-[18%] transition-colors" style={id !== null ? { ...block(going.has(i) ? '#ffffff' : shapeOf(id).color) } : shade.has(i) ? { background: ghostColor, opacity: 0.55 } : { background: 'rgba(255,255,255,.06)' }} />
            </button>
          ))}
          {/* Lines that have just cleared flash as they go */}
          {last?.cleared.map(i => (
            <motion.div key={`${moveNo}-${i}`} className="absolute rounded-md bg-white pointer-events-none" initial={{ opacity: 0.95, scale: 1 }} animate={{ opacity: 0, scale: 0.3 }} transition={{ duration: 0.45 }}
              style={{ left: `${(i % SIZE) * 10}%`, top: `${Math.floor(i / SIZE) * 10}%`, width: '10%', height: '10%' }} />
          ))}
          <AnimatePresence>
            {last?.lines > 0 && (
              <motion.div key={moveNo} className="absolute inset-0 flex items-center justify-center pointer-events-none text-4xl font-black text-game-gold" style={{ textShadow: '0 2px 8px #000' }}
                initial={{ opacity: 1, y: 10, scale: 0.7 }} animate={{ opacity: 0, y: -50, scale: 1.1 }} transition={{ duration: 1.3 }}>
                {last.lines > 1 ? `${last.lines} lines! ` : ''}+{last.points}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="flex flex-col items-center gap-3">
          <div className="flex landscape:flex-col justify-center gap-3">
            {game.tray.map((id, n) => {
              const usable = id !== null && placesFor(game.board, id).length > 0;
              return (
                <button key={n} type="button" aria-label={id === null ? 'Used' : `Shape ${n + 1}: ${shapeOf(id).cells.length} squares${usable ? '' : ', won\'t fit'}`} disabled={id === null}
                  onPointerDown={e => down(e, n)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
                  className={`w-28 h-28 md:w-36 md:h-36 rounded-2xl flex items-center justify-center border-2 ${picked === n ? 'border-game-gold bg-white/20' : 'border-transparent bg-white/5'}`} style={{ touchAction: 'none' }}>
                  {id !== null && <div style={{ opacity: drag?.n === n ? 0.2 : usable ? 1 : 0.3 }}><Shape id={id} cell={21} /></div>}
                </button>
              );
            })}
          </div>
          <p className="text-white/50 text-sm text-center min-h-[1.25rem]">{picked !== null ? 'Now tap where it goes.' : 'Drag a shape into the grid.'}</p>
        </div>
      </div>

      {drag && (
        <div className="fixed z-40 pointer-events-none" style={{ left: drag.x, top: drag.y, transform: 'translate(-50%, -50%)' }}>
          <Shape id={game.tray[drag.n]} cell={drag.cell} />
        </div>
      )}

      {game.over && (
        <ResultPanel>
          <div className="text-5xl mb-2">{record ? '🏆' : '🧱'}</div>
          <h2 className="text-2xl font-bold text-game-gold mb-1">{record ? 'Your best yet!' : 'No more room'}</h2>
          <p className="text-white text-3xl font-black mb-1">{game.score}</p>
          <p className="text-white/60 text-sm mb-4">{game.lines} line{game.lines === 1 ? '' : 's'} cleared · Best {best}</p>
          <div className="flex gap-3">
            <Button variant="ghost" className="flex-1" onClick={() => navigate('/')}>Home</Button>
            <Button variant="gold" className="flex-1" onClick={restart}>Play Again</Button>
          </div>
        </ResultPanel>
      )}
    </div>
  );
}
