/**
 * SeaTable — the Sea Battle screen, drawn from a game view (see seaEngine.js) in
 * which the player looking at it is seat 0. Used by the single-player game and
 * by play-together tables. First you hide your fleet; then the other player's
 * sea is the big one, to fire at, with your own beside it.
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, RotateCw, Shuffle } from 'lucide-react';
import { motion } from 'framer-motion';
import { Button } from '../../components/Button';
import { RulesButton } from '../../components/RulesButton';
import { ResultPanel } from '../cards/GameSetup';
import { SEAS, waitingOn, cellsFor, randomFleet } from './seaEngine';

const SHOW_END_MS = 1500;               // time to see the last ship go down
const BIG = 'w-[min(calc(100vw_-_24px),calc(100dvh_-_525px),620px)] landscape:w-[min(calc(100dvh_-_230px),52vw,680px)] min-w-[280px]';
const SMALL = 'w-[min(56vw,calc(100dvh_-_800px),285px)] min-w-[190px] landscape:w-[min(calc(100dvh_-_330px),30vw,380px)]';

/** A ship from above, drawn over the squares it covers. */
function Ship({ cells, size, sunk, state }) {
  const [first] = cells, down = cells[1] - first === size;
  const pct = n => `${(100 * n) / size}%`;
  const hull = sunk ? 'linear-gradient(#7f1d1d, #450a0a)' : state === 'clash' ? 'linear-gradient(#f87171, #b91c1c)' : 'linear-gradient(#cbd5e1, #64748b)';
  return (
    <div className="absolute pointer-events-none p-[0.6%]"
      style={{ left: pct(first % size), top: pct(Math.floor(first / size)), width: pct(down ? 1 : cells.length), height: pct(down ? cells.length : 1) }}>
      <div className={`w-full h-full flex items-center justify-evenly ${down ? 'flex-col' : ''} ${state === 'picked' ? 'ring-4 ring-game-gold' : ''}`}
        style={{ background: hull, opacity: sunk ? 0.85 : 1, borderRadius: down ? '50% 50% 25% 25% / 22% 22% 8% 8%' : '22% 8% 8% 22% / 50% 25% 25% 50%', boxShadow: 'inset 0 0 0 2px rgba(255,255,255,.25), 0 2px 5px rgba(0,0,0,.4)' }}>
        {cells.map(c => <span key={c} className="rounded-full bg-black/25" style={{ width: '2.6cqw', height: '2.6cqw' }} />)}
      </div>
    </div>
  );
}

/** A sea: its ships (those you may see), the shots fired into it, and squares to tap. */
function Sea({ size, ships, shots, last, onCell, className, label, children, ...props }) {
  return (
    <div className={`relative rounded-xl overflow-hidden shadow-2xl border-2 border-sky-300/40 shrink-0 ${className}`}
      style={{ aspectRatio: '1', containerType: 'inline-size', background: 'linear-gradient(135deg, #0369a1, #075985 60%, #0c4a6e)' }} aria-label={label} {...props}>
      {ships.map((s, i) => <Ship key={i} size={size} {...s} />)}
      <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${size}, minmax(0, 1fr))` }}>
        {Array.from({ length: size * size }, (_, i) => {
          const shot = shots?.[i];
          return (
            <button key={i} type="button" tabIndex={onCell ? 0 : -1} disabled={!onCell || !!shot} onClick={() => onCell(i)}
              aria-label={`Row ${Math.floor(i / size) + 1}, column ${(i % size) + 1}${shot ? `: ${shot}` : ''}`}
              className={`relative flex items-center justify-center border border-white/15 min-w-0 min-h-0 ${onCell && !shot ? 'hover:bg-white/20 active:bg-white/30' : ''}`}>
              {shot && (
                <motion.span key={shot} initial={last === i ? { scale: 2.2, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.35 }}
                  className="flex items-center justify-center leading-none" style={{ fontSize: `${62 / size}cqw` }}>
                  {shot === 'hit' ? '🔥' : <span className="rounded-full bg-white/75" style={{ width: `${26 / size}cqw`, height: `${26 / size}cqw` }} />}
                </motion.span>
              )}
              {last === i && <span className="absolute inset-0 border-[3px] border-yellow-300" />}
            </button>
          );
        })}
      </div>
      {children}
    </div>
  );
}

/** Hide your fleet: drag a ship to move it, tap it to turn it. */
function HideFleet({ sea, onReady }) {
  const { size, fleet } = SEAS[sea];
  const [ships, setShips] = useState(() => randomFleet(sea));
  const [picked, setPicked] = useState(null);
  const box = useRef(null), drag = useRef(null);
  const laid = ships.map((s, i) => cellsFor(size, fleet[i][1], s));
  const clash = laid.map((cells, i) => laid.some((other, j) => j !== i && other.some(c => cells.includes(c))));

  /** Put a ship with its first square here, or as near as it fits. */
  const put = (i, r, c, down) => {
    const room = size - fleet[i][1], keep = (n, max) => Math.max(0, Math.min(max, n));
    const cell = keep(r, down ? room : size - 1) * size + keep(c, down ? size - 1 : room);
    setShips(list => list.map((s, k) => (k === i ? { cell, down } : s)));
  };
  const turn = i => put(i, Math.floor(ships[i].cell / size), ships[i].cell % size, !ships[i].down);
  const squareAt = e => {
    const rect = box.current.getBoundingClientRect();
    return [Math.floor(((e.clientY - rect.top) / rect.height) * size), Math.floor(((e.clientX - rect.left) / rect.width) * size)];
  };
  const onDown = e => {
    const [r, c] = squareAt(e), cell = r * size + c;
    // (Where two overlap, the one you picked last moves)
    const i = picked != null && laid[picked].includes(cell) ? picked : laid.findIndex(cells => cells.includes(cell));
    if (i < 0) { if (picked != null) put(picked, r, c, ships[picked].down); return; }
    try { box.current.setPointerCapture(e.pointerId); } catch { /* not essential */ }
    drag.current = { i, dr: r - Math.floor(ships[i].cell / size), dc: c - (ships[i].cell % size), r, c, moved: false };
    setPicked(i);
  };
  const onMove = e => {
    const d = drag.current;
    if (!d) return;
    const [r, c] = squareAt(e);
    if (!d.moved && r === d.r && c === d.c) return;
    d.moved = true;
    put(d.i, r - d.dr, c - d.dc, ships[d.i].down);
  };
  const onUp = e => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved && e.type === 'pointerup') turn(d.i);
  };

  return (
    <>
      <p className="text-game-gold font-semibold text-center">Hide your fleet! Drag a ship to move it, or tap it to turn it.</p>
      <div ref={box} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} style={{ touchAction: 'none' }}>
        <Sea size={size} label="Your sea" className="w-[min(calc(100vw_-_24px),calc(100dvh_-_280px),640px)]"
          ships={laid.map((cells, i) => ({ cells, state: clash[i] ? 'clash' : i === picked ? 'picked' : null }))} />
      </div>
      <p className={`text-sm min-h-[1.25rem] ${clash.some(Boolean) ? 'text-red-300' : 'text-white/50'}`}>
        {clash.some(Boolean) ? 'The red ships overlap: move one of them.' : picked != null ? `${fleet[picked][0]}: ${fleet[picked][1]} squares` : 'They\'re hidden at random to begin with.'}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="ghost" disabled={picked == null} onClick={() => turn(picked)}><RotateCw size={16} /> Turn</Button>
        <Button variant="ghost" onClick={() => { setShips(randomFleet(sea)); setPicked(null); }}><Shuffle size={16} /> Shuffle</Button>
        <Button variant="gold" disabled={clash.some(Boolean)} onClick={() => onReady(ships)}>Ready!</Button>
      </div>
    </>
  );
}

/** Which of a fleet's ships are still afloat. */
function Afloat({ ships }) {
  return (
    <div className="flex flex-wrap justify-center gap-x-3 gap-y-1">
      {ships.map((s, i) => (
        <span key={i} className={`text-xs flex items-center gap-1 ${s.sunk ? 'text-red-300 line-through opacity-70' : 'text-white/80'}`}>
          {s.name}
          <span className="flex gap-0.5">{Array.from({ length: s.length ?? s.cells.length }, (_, k) => <span key={k} className={`w-2 h-2 rounded-sm ${s.sunk ? 'bg-red-400' : 'bg-slate-300'}`} />)}</span>
        </span>
      ))}
    </div>
  );
}

function describe(shot, names) {
  if (!shot) return '';
  const you = shot.seat === 0, who = names[shot.seat];
  if (shot.sunk) return you ? `💥 You sank their ${shot.sunk}!` : `💥 ${who} sank your ${shot.sunk}!`;
  if (shot.hit) return you ? '🔥 You hit something!' : `🔥 ${who} hit one of your ships!`;
  return you ? '💦 Splash! You missed.' : `💦 ${who} missed.`;
}

export function SeaTable({ view, names, onAction, onExit, error, subtitle, reactions = {}, overlay, gameOverActions }) {
  const [shown, setShown] = useState(false);       // the result, a moment after the last shot
  const v = view, over = v.phase === 'gameOver';
  const myTurn = v.phase === 'playing' && v.turn === 0;
  useEffect(() => {
    if (!over) return undefined;
    const timer = setTimeout(() => setShown(true), SHOW_END_MS);
    return () => { clearTimeout(timer); setShown(false); };
  }, [over]);
  const visible = seat => (v.fleets[seat] ?? []).filter(s => s.cells).sort((a, b) => (a.sunk ? 1 : 0) - (b.sunk ? 1 : 0));
  const last = seat => (v.lastShot?.seat === seat ? v.lastShot.cell : null);
  const left = seat => v.fleets[seat].filter(s => !s.sunk).length;
  // (The sea being fired at is the one that's lit up)
  const tag = (seat, text) => (
    <div className={`text-sm px-3 py-1 rounded-full ${waitingOn(v).includes(1 - seat) ? 'bg-game-gold text-game-bg font-bold' : 'bg-white/5 text-white/75'}`}>{text}{reactions[seat] ? ` ${reactions[seat]}` : ''}</div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-game-bg to-sky-950 p-3 flex flex-col items-center gap-2 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games"><ArrowLeft size={20} /></button>
          <RulesButton game="seabattle" title="Sea Battle" />
        </div>
        <div className="text-white/80 text-sm font-semibold">Sea Battle{subtitle ? ` · ${subtitle}` : ''}</div>
        <div className="text-white/90 text-xs font-semibold text-right">{names[0]} {v.wins[0]} · {names[1]} {v.wins[1]}</div>
      </header>

      {v.phase === 'placing' ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3">
          {!v.fleets[0]
            ? <HideFleet sea={v.sea} onReady={ships => onAction({ type: 'place', seat: 0, ships })} />
            : (
              <>
                <p className="text-white/85 font-semibold">Your fleet is hidden. {names[1]} is still hiding theirs…</p>
                <Sea size={v.size} ships={visible(0)} label="Your sea" className="w-[min(calc(100vw_-_24px),calc(100dvh_-_280px),640px)]" />
              </>
            )}
          {error && <p className="text-red-300 font-semibold">{error}</p>}
          {v.fleets[1] && !v.fleets[0] && <p className="text-white/50 text-sm">{names[1]} is ready.</p>}
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 w-full">
          <div className="text-center min-h-[3rem]">
            <p className={`font-semibold text-lg ${error ? 'text-red-300' : 'text-white'}`}>{error || describe(v.lastShot, names)}</p>
            <p className={myTurn ? 'text-game-gold font-semibold' : 'text-white/60'}>{over ? '' : myTurn ? 'Your turn: tap a square to fire.' : `${names[1]} is taking aim…`}</p>
          </div>
          <div className="flex flex-col landscape:flex-row items-center landscape:items-start justify-center gap-3 landscape:gap-8">
            <div className="flex flex-col items-center gap-2">
              {tag(1, `${names[1]}'s sea · ${left(1)} afloat`)}
              <Sea size={v.size} ships={visible(1)} shots={v.shots[0]} last={last(0)} label={`${names[1]}'s sea`} className={BIG}
                onCell={myTurn ? cell => onAction({ type: 'fire', seat: 0, cell }) : undefined} />
              <Afloat ships={v.fleets[1]} />
            </div>
            <div className="flex flex-col items-center gap-2">
              {tag(0, `Your sea · ${left(0)} afloat`)}
              <Sea size={v.size} ships={visible(0)} shots={v.shots[1]} last={last(1)} label="Your sea" className={SMALL} />
              <Afloat ships={v.fleets[0]} />
            </div>
          </div>
        </div>
      )}
      {overlay}

      {over && shown && (
        <ResultPanel>
          <div className="text-5xl mb-2">{v.winner === 0 ? '🏆' : '🌊'}</div>
          <h2 className="text-2xl font-bold text-game-gold mb-1">{v.winner === 0 ? 'You win!' : `${names[1]} wins!`}</h2>
          <p className="text-white/60 text-sm mb-3">
            {v.winner === 0 ? `You sank the whole fleet, with ${left(0)} of your own still afloat.` : 'Your whole fleet is at the bottom of the sea.'}
          </p>
          {gameOverActions}
        </ResultPanel>
      )}
    </div>
  );
}
