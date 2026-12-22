/**
 * Nonograms: work out which squares to fill from the numbers, and a picture
 * appears. Today's picture is the same for the whole family; there are plenty
 * of others to find too. A game in progress is kept on this device.
 */
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Lightbulb, Square, Undo2, X } from 'lucide-react';
import { Button } from '../../components/Button';
import { DadJokeModal } from '../../components/DadJokeModal';
import { FamilyTimes } from '../../components/FamilyTimes';
import { RulesButton } from '../../components/RulesButton';
import { ResultPanel } from '../cards/GameSetup';
import { useAuth } from '../../context/AuthContext';
import { useFamilyDaily } from '../../utils/useFamilyDaily';
import { formatTime } from '../../utils/formatTime';
import { store } from '../../utils/store';
import api from '../../utils/api';
import { dateKey } from '../wordsearch/wordSearchLogic';
import { PICTURES, COLOURS } from './pictures';
import {
  DIFFICULTIES, UNKNOWN, FILLED, CROSSED, puzzleFrom, dailyPicture, isSolved, lineDone, mistakes, hint as findHint, scoreFor, linesOf,
} from './nonogramLogic';

const LEVELS = Object.keys(DIFFICULTIES);
const MAX_UNDO = 200;

/** The finished picture, in colour. */
function Picture({ puzzle, className }) {
  const { size, art } = puzzle;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={className} role="img" aria-label={puzzle.name} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#dbeafe" />
      {art.map((ch, i) => ch !== '.' && <rect key={i} x={i % size} y={Math.floor(i / size)} width="1.02" height="1.02" fill={COLOURS[ch]} />)}
    </svg>
  );
}

export default function NonogramGame() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const me = user?.id ?? 'guest';
  const saveKey = `nonogram:${me}:game`, foundKey = `nonogram:${me}:found`, dailyKey = day => `nonogram:${me}:${day}`;
  const [today] = useState(() => dateKey());
  const [level, setLevel] = useState('easy');
  // { level, index, flipped, daily (the day, or null), grid, seconds, hints }
  const [game, setGame] = useState(null);
  const [saved, setSaved] = useState(() => store.get(saveKey, null));
  const [myDaily, setMyDaily] = useState(() => store.get(dailyKey(today), {}));
  const [found, setFound] = useState(() => store.get(foundKey, {}));       // level → the pictures solved so far (by name)
  const [crossing, setCrossing] = useState(false);
  const [showMistakes, setShowMistakes] = useState(() => store.get('nonogram:showMistakes', true));
  const [undo, setUndo] = useState([]);
  const [tip, setTip] = useState(null);
  const [done, setDone] = useState(null);
  const [joke, setJoke] = useState(false);
  const family = useFamilyDaily('nonogram', today);
  const latest = useRef(null);
  useEffect(() => { latest.current = game; }, [game]);

  const playing = !!game && !done;
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') setGame(g => (g ? { ...g, seconds: g.seconds + 1 } : g));
    }, 1000);
    return () => clearInterval(timer);
  }, [playing]);
  const grid = game?.grid, tenth = game ? Math.floor(game.seconds / 10) : 0;
  useEffect(() => { if (playing && latest.current) store.set(saveKey, latest.current); }, [playing, grid, tenth, saveKey]);

  const open = g => { setGame(g); setCrossing(false); setUndo([]); setTip(null); setDone(null); setJoke(false); };
  const start = pick => open({ level, daily: null, ...pick, grid: Array(DIFFICULTIES[level].size ** 2).fill(UNKNOWN), seconds: 0, hints: 0 });
  const startDaily = () => start({ ...dailyPicture(today, level), daily: today });
  /** Another picture: one you haven't found yet, if there are any (and not today's, so that's still a surprise). */
  const startOther = () => {
    const all = PICTURES[level].map((p, index) => ({ p, index })).filter(({ index }) => index !== dailyPicture(today, level).index);
    const fresh = all.filter(({ p }) => !found[level]?.includes(p.name));
    const from = fresh.length ? fresh : all;
    start({ index: from[Math.floor(Math.random() * from.length)].index, flipped: Math.random() < 0.5 });
  };
  const leave = () => { if (playing) { store.set(saveKey, game); setSaved(game); } else setSaved(null); setGame(null); };

  const puzzle = game && puzzleFrom(PICTURES[game.level][game.index], game.flipped);

  const finish = g => {
    const score = scoreFor(g.seconds, g.level, g.hints);
    setDone({ score });
    store.remove(saveKey);
    const names = { ...found, [g.level]: [...new Set([...(found[g.level] ?? []), puzzle.name])] };
    setFound(names);
    store.set(foundKey, names);
    const firstDaily = g.daily === today && myDaily[g.level] == null;
    if (firstDaily) {
      const times = { ...myDaily, [g.level]: g.seconds };
      setMyDaily(times);
      store.set(dailyKey(today), times);
    }
    api.post('/scores', {
      game: 'nonogram', score, durationS: g.seconds, difficulty: g.level,
      metadata: { hints: g.hints, picture: puzzle.name, daily: firstDaily ? today : null },
    }).then(family.reload).catch(() => {});
  };

  /** Squares have been drawn on: `before` is the grid to go back to. */
  const settle = (before, after, extra = {}) => {
    if (before.every((v, i) => v === after[i])) return;
    setUndo(u => [...u, before].slice(-MAX_UNDO));
    setTip(null);
    const next = { ...latest.current, grid: after, ...extra };
    setGame(next);
    if (isSolved(puzzle, after)) finish(next);
  };
  const goBack = () => {
    if (!undo.length) return;
    setGame({ ...game, grid: undo.at(-1) });
    setUndo(undo.slice(0, -1));
    setTip(null);
  };
  const askHint = () => {
    const h = findHint(puzzle, grid);
    if (!h) return;
    setTip(h);
    if (!h.wrong) setGame({ ...game, hints: game.hints + 1 });
  };
  const applyHint = () => {
    const after = [...grid];
    for (const [i, v] of tip.cells) after[i] = v;
    settle(grid, after);
  };

  if (!game) {
    return (
      <Setup {...{ today, level, setLevel, myDaily, family, saved, found }} onResume={() => open(saved)} onDaily={startDaily} onOther={startOther} onExit={() => navigate('/')} />
    );
  }

  const todays = (family.rows ?? []).filter(f => f.difficulty === game.level);
  const tool = on => `rounded-xl min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-sm font-semibold active:scale-95 disabled:opacity-30 ${on ? 'bg-game-gold text-game-bg' : 'bg-white/10 text-white'}`;
  return (
    <div className="min-h-screen bg-gradient-to-b from-game-bg to-indigo-950 flex flex-col items-center gap-3 p-3 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={leave} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back (your game is kept)"><ArrowLeft size={20} /></button>
          <RulesButton game="nonogram" title="Nonograms" />
        </div>
        <div className="text-white/80 text-sm font-semibold">{game.daily ? 'Daily ' : ''}Nonogram · {DIFFICULTIES[game.level].note}</div>
        <div className="font-mono font-bold text-white">⏱ {formatTime(game.seconds)}</div>
      </header>

      <div className="flex-1 flex flex-col landscape:flex-row items-center justify-center gap-4 w-full">
        <Board puzzle={puzzle} grid={grid} crossing={crossing} wrong={showMistakes ? mistakes(puzzle, grid) : []} tip={tip}
          onDraw={after => { setTip(null); setGame(g => ({ ...g, grid: after })); }} onSettle={settle} locked={!!done} />
        <div className="w-full max-w-md landscape:w-[270px] flex flex-col gap-3">
          <div className="grid grid-cols-4 landscape:grid-cols-2 gap-2">
            <button type="button" className={tool(!crossing)} onClick={() => setCrossing(false)} aria-pressed={!crossing}><Square size={18} fill="currentColor" /> Fill</button>
            <button type="button" className={tool(crossing)} onClick={() => setCrossing(true)} aria-pressed={crossing}><X size={20} /> Cross</button>
            <button type="button" className={tool(false)} onClick={goBack} disabled={!undo.length || !!done}><Undo2 size={18} /> Undo</button>
            <button type="button" className={tool(false)} onClick={askHint} disabled={!!done}><Lightbulb size={18} /> Hint</button>
          </div>
          {tip ? (
            <div className={`${tip.wrong ? 'bg-red-500/15 border-red-400/40' : 'bg-green-500/15 border-green-400/40'} border rounded-2xl px-4 py-3 text-sm text-white/90 flex flex-col gap-2`}>
              <p>{tip.text}</p>
              <Button variant="ghost" className="!min-h-[44px]" onClick={applyHint}>{tip.wrong ? 'Clear them' : 'Do it for me'}</Button>
            </div>
          ) : (
            <p className="text-white/40 text-xs text-center">
              {crossing ? 'Tap or drag to cross off squares you know are empty.' : 'Tap or drag to fill squares. Switch to Cross to mark the empty ones.'}
            </p>
          )}
          <label className="flex items-center justify-center gap-2 text-white/60 text-sm min-h-[44px]">
            <input type="checkbox" checked={showMistakes} className="w-5 h-5"
              onChange={e => { setShowMistakes(e.target.checked); store.set('nonogram:showMistakes', e.target.checked); }} />
            Show mistakes in red
          </label>
        </div>
      </div>

      {done && !joke && (
        <ResultPanel>
          <Picture puzzle={puzzle} className="w-44 h-44 mx-auto rounded-2xl mb-3" />
          <h2 className="text-2xl font-bold text-game-gold mb-1">{puzzle.name}!</h2>
          <p className="text-white/60 text-sm mb-1">
            {DIFFICULTIES[game.level].label} in {formatTime(game.seconds)}{game.hints ? ` with ${game.hints} hint${game.hints > 1 ? 's' : ''}` : ', no hints'}
          </p>
          <p className="text-white font-bold mb-4">Score: {done.score}</p>
          {game.daily && todays.length > 0 && <div className="mb-4 max-h-[25vh] overflow-y-auto"><FamilyTimes rows={todays} /></div>}
          <div className="flex gap-3">
            <Button variant="ghost" className="flex-1" onClick={leave}>Done</Button>
            <Button variant="gold" className="flex-1" onClick={() => setJoke(true)}>Dad joke!</Button>
          </div>
        </ResultPanel>
      )}
      <DadJokeModal isOpen={joke} onClose={leave} />
    </div>
  );
}

/**
 * The grid and its clues, drawn as one picture that scales to fit. Draw with a
 * finger: a stroke keeps to one row or column, and only changes squares like
 * the one it started on (so filling along a row never wipes out a cross).
 */
function Board({ puzzle, grid, crossing, wrong, tip, onDraw, onSettle, locked }) {
  const { size, clues } = puzzle;
  const svg = useRef(null), stroke = useRef(null);
  const [at, setAt] = useState(null);                      // the square under your finger
  const step = 0.62;                                       // room for each number, in squares
  const left = Math.max(...clues.slice(0, size).map(c => c.length), 1) * step + 0.3;
  const top = Math.max(...clues.slice(size).map(c => c.length), 1) * step + 0.3;
  const w = left + size + 0.1, h = top + size + 0.1;
  const bad = new Set(wrong), hinted = new Map(tip?.cells ?? []);

  const squareAt = e => {
    const rect = svg.current.getBoundingClientRect();
    return [Math.floor(((e.clientY - rect.top) / rect.height) * h - top), Math.floor(((e.clientX - rect.left) / rect.width) * w - left)];
  };
  const inside = n => n >= 0 && n < size;
  const down = e => {
    const [r, c] = squareAt(e);
    if (locked || stroke.current || !inside(r) || !inside(c)) return;
    try { svg.current.setPointerCapture(e.pointerId); } catch { /* not essential */ }
    const was = grid[r * size + c], ink = crossing ? CROSSED : FILLED;
    // A square that's already marked is rubbed out
    stroke.current = { id: e.pointerId, r, c, was, now: was === UNKNOWN ? ink : UNKNOWN, before: grid, after: grid, along: null };
    paint(r, c);
  };
  const paint = (r, c) => {
    const s = stroke.current;
    if (!s.along && (r !== s.r || c !== s.c)) s.along = Math.abs(c - s.c) >= Math.abs(r - s.r) ? 'row' : 'column';
    const keep = n => Math.max(0, Math.min(size - 1, n));
    const [er, ec] = s.along === 'row' ? [s.r, keep(c)] : s.along === 'column' ? [keep(r), s.c] : [s.r, s.c];
    const after = [...s.before];
    for (let y = Math.min(s.r, er); y <= Math.max(s.r, er); y++) {
      for (let x = Math.min(s.c, ec); x <= Math.max(s.c, ec); x++) if (s.before[y * size + x] === s.was) after[y * size + x] = s.now;
    }
    s.after = after;
    setAt([er, ec]);
    onDraw(after);
  };
  const move = e => { if (stroke.current?.id === e.pointerId) paint(...squareAt(e)); };
  const up = e => {
    const s = stroke.current;
    if (s?.id !== e.pointerId) return;
    stroke.current = null;
    setAt(null);
    onSettle(s.before, s.after);
  };

  const clue = (l, across) => {
    const runs = clues[l].length ? clues[l] : [0], n = across ? l : l - size;
    const finished = lineDone(puzzle, grid, l), lit = tip?.line === l || (at && at[across ? 0 : 1] === n);
    return (
      <g key={l}>
        <rect x={across ? 0 : left + n + 0.03} y={across ? top + n + 0.03 : 0} width={across ? left - 0.08 : 0.94} height={across ? 0.94 : top - 0.08} rx="0.15"
          fill={lit ? (tip?.line === l ? '#166534' : '#475569') : '#ffffff14'} />
        {runs.map((run, i) => {
          const back = (runs.length - 1 - i) * step + 0.42;
          return (
            <text key={i} x={across ? left - back : left + n + 0.5} y={(across ? top + n + 0.5 : top - back) + 0.2} fontSize="0.56" fontWeight="700" textAnchor="middle"
              fill={finished ? '#64748b' : '#f8fafc'}>{run}</text>
          );
        })}
      </g>
    );
  };

  return (
    <svg ref={svg} viewBox={`0 0 ${w} ${h}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      role="group" aria-label="The grid" className="shrink-0 w-[min(calc(100vw_-_24px),calc((100dvh_-_330px)*var(--shape)),700px)] landscape:w-[min(calc((100dvh_-_90px)*var(--shape)),calc(100vw_-_320px),760px)]"
      style={{ '--shape': w / h, touchAction: 'none', fontFamily: 'system-ui, sans-serif' }}>
      {linesOf(size).map((_, l) => clue(l, l < size))}
      <g transform={`translate(${left} ${top})`}>
        <rect width={size} height={size} fill="#fdf8ee" />
        {grid.map((v, i) => {
          const x = i % size, y = Math.floor(i / size), isBad = bad.has(i);
          return (
            <g key={i}>
              {hinted.has(i) && <rect x={x} y={y} width="1" height="1" fill={tip.wrong ? '#fecaca' : hinted.get(i) === FILLED ? '#4ade80' : '#dcfce7'} />}
              {v === FILLED && <rect x={x + 0.05} y={y + 0.05} width="0.9" height="0.9" rx="0.12" fill={isBad ? '#dc2626' : '#312e81'} />}
              {(v === CROSSED || (hinted.get(i) === CROSSED && !tip.wrong)) && <path d={`M${x + 0.3} ${y + 0.3}l0.4 0.4m0 -0.4l-0.4 0.4`} stroke={isBad ? '#dc2626' : '#94a3b8'} strokeWidth="0.1" strokeLinecap="round" />}
            </g>
          );
        })}
        {Array.from({ length: size + 1 }, (_, n) => {
          const thick = n % 5 === 0;
          return <path key={n} d={`M${n} 0V${size}M0 ${n}H${size}`} stroke={thick ? '#1e293b' : '#b8ad97'} strokeWidth={thick ? 0.08 : 0.03} />;
        })}
        {/* While you draw: how many squares this stroke covers is easier to see with its square ringed */}
        {at && <rect x={at[1]} y={at[0]} width="1" height="1" fill="none" stroke="#f59e0b" strokeWidth="0.12" />}
      </g>
    </svg>
  );
}

function Setup({ today, level, setLevel, myDaily, family, saved, found, onResume, onDaily, onOther, onExit }) {
  const [y, m, d] = today.split('-').map(Number);
  const dayName = new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const doneIn = myDaily[level];
  const byLevel = LEVELS.map(l => [l, (family.rows ?? []).filter(f => f.difficulty === l)]).filter(([, rows]) => rows.length);
  const mine = PICTURES[level].filter(p => found[level]?.includes(p.name));
  return (
    <div className="min-h-screen bg-gradient-to-b from-game-bg to-indigo-950 p-5">
      <div className="max-w-md mx-auto flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <button onClick={onExit} className="flex items-center gap-2 text-white/50 hover:text-white min-h-[44px]"><ArrowLeft size={18} /> Back</button>
          <RulesButton game="nonogram" title="Nonograms" />
        </div>
        <div className="text-center">
          <div className="text-6xl mb-2">🖼️</div>
          <h1 className="game-title text-3xl mb-1">Nonograms</h1>
          <p className="text-white/50 text-sm">Follow the numbers to find the hidden picture · {dayName}</p>
        </div>
        {saved && (
          <Button variant="gold" onClick={onResume}>Carry on: {saved.daily ? 'daily ' : ''}{DIFFICULTIES[saved.level].label} · {formatTime(saved.seconds)}</Button>
        )}
        <div className="grid grid-cols-3 gap-2">
          {LEVELS.map(l => (
            <button key={l} onClick={() => setLevel(l)}
              className={`rounded-2xl p-3 text-center active:scale-95 text-white ${level === l ? 'bg-white/25 ring-2 ring-game-gold' : 'bg-white/10'}`}>
              <div className="font-bold">{DIFFICULTIES[l].label}</div>
              <div className="text-[11px] text-white/50">{DIFFICULTIES[l].note}</div>
              {myDaily[l] != null && <div className="text-xs font-semibold mt-1 text-green-300">✓ Today: {formatTime(myDaily[l])}</div>}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          {doneIn == null
            ? <Button variant="primary" className="text-lg" onClick={onDaily}>Today&apos;s {DIFFICULTIES[level].label.toLowerCase()} picture</Button>
            : <p className="text-center text-white/70 text-sm">You found today&apos;s {DIFFICULTIES[level].label.toLowerCase()} picture in <b className="text-white">{formatTime(doneIn)}</b>.</p>}
          <Button variant="ghost" onClick={onOther}>{doneIn == null ? 'Or a different picture' : 'Find another picture'}</Button>
          {saved && <p className="text-white/40 text-xs text-center">Starting a new picture replaces the one you&apos;re part way through.</p>}
        </div>

        <div className="rounded-3xl bg-white/5 border border-white/10 p-4">
          <div className="text-white font-semibold mb-3">🖼️ {DIFFICULTIES[level].label} pictures you&apos;ve found: {mine.length} of {PICTURES[level].length}</div>
          {mine.length ? (
            <div className="grid grid-cols-6 gap-2">
              {mine.map(p => <Picture key={p.name} puzzle={puzzleFrom(p)} className="w-full rounded-lg" />)}
            </div>
          ) : <p className="text-white/40 text-sm">They&apos;ll be hung here as you solve them.</p>}
        </div>

        <div className="rounded-3xl bg-white/5 border border-white/10 p-4">
          <div className="text-white font-semibold mb-3">🏆 Today&apos;s family times</div>
          {family.rows === null ? <p className="text-white/40 text-sm">Loading…</p>
            : family.offline ? <p className="text-white/40 text-sm">You&apos;re offline. Family times will show when you&apos;re back online (yours will be sent then too).</p>
              : !byLevel.length ? <p className="text-white/40 text-sm">No one has found today&apos;s picture yet. Be the first!</p>
                : byLevel.map(([l, rows]) => (
                  <div key={l} className="mb-3">
                    <div className="text-white/50 text-xs font-semibold uppercase tracking-wide mb-1">{DIFFICULTIES[l].label}</div>
                    <FamilyTimes rows={rows} />
                  </div>
                ))}
        </div>
      </div>
    </div>
  );
}
