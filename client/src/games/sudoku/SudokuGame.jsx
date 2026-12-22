/**
 * Sudoku: today's puzzle (the same for the whole family) or as many others as
 * you like. Tap a square, then a number. Pencil marks, undo, and hints that
 * explain themselves. A game in progress is kept on this device, so you can
 * put it down and come back to it.
 */
import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Eraser, Lightbulb, Pencil, Undo2 } from 'lucide-react';
import { Button } from '../../components/Button';
import { DadJokeModal } from '../../components/DadJokeModal';
import { FamilyTimes } from '../../components/FamilyTimes';
import { formatTime } from '../../utils/formatTime';
import { RulesButton } from '../../components/RulesButton';
import { ResultPanel } from '../cards/GameSetup';
import { useAuth } from '../../context/AuthContext';
import { useFamilyDaily } from '../../utils/useFamilyDaily';
import api from '../../utils/api';
import { dateKey } from '../wordsearch/wordSearchLogic';
import {
  DIFFICULTIES, PEERS, makePuzzle, dailyPuzzle, clashes, hint as findHint, scoreFor, rowOf, colOf, boxOf,
} from './sudokuLogic';

const LEVELS = Object.keys(DIFFICULTIES);
const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const MAX_UNDO = 300;

// Kept on this device, per person: the game in progress, and today's times
const store = {
  get: (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set: (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
  remove: key => { try { localStorage.removeItem(key); } catch { /* private mode */ } },
};

export default function SudokuGame() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const me = user?.id ?? 'guest';
  const saveKey = `sudoku:${me}:game`, dailyKey = day => `sudoku:${me}:${day}`;
  const [today] = useState(() => dateKey());
  const [difficulty, setDifficulty] = useState('easy');
  // { difficulty, daily (the day, or null), givens, solution, grid, notes (81 bit masks), seconds, hints }
  const [game, setGame] = useState(null);
  const [saved, setSaved] = useState(() => store.get(saveKey, null));
  const [myDaily, setMyDaily] = useState(() => store.get(dailyKey(today), {}));
  const [selected, setSelected] = useState(null);
  const [pencil, setPencil] = useState(false);
  const [showMistakes, setShowMistakes] = useState(() => store.get('sudoku:showMistakes', true));
  const [undo, setUndo] = useState([]);
  const [tip, setTip] = useState(null);
  const [done, setDone] = useState(null);             // { score } once it's solved
  const [joke, setJoke] = useState(false);
  const family = useFamilyDaily('sudoku', today);
  const latest = useRef(null);
  useEffect(() => { latest.current = game; }, [game]);

  const playing = !!game && !done;
  // The clock, stopped while the app is in the background
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') setGame(g => (g ? { ...g, seconds: g.seconds + 1 } : g));
    }, 1000);
    return () => clearInterval(timer);
  }, [playing]);
  // Kept every so often, and whenever the grid changes
  const { grid, notes } = game ?? {};
  const tenth = game ? Math.floor(game.seconds / 10) : 0;
  useEffect(() => {
    if (playing && latest.current) store.set(saveKey, latest.current);
  }, [playing, grid, notes, tenth, saveKey]);

  const open = g => { setGame(g); setSelected(null); setPencil(false); setUndo([]); setTip(null); setDone(null); setJoke(false); };
  const start = daily => {
    const { givens, solution } = daily ? dailyPuzzle(today, difficulty) : makePuzzle(difficulty, Math.floor(Math.random() * 2 ** 32));
    open({ difficulty, daily: daily ? today : null, givens, solution, grid: givens, notes: Array(81).fill(0), seconds: 0, hints: 0 });
  };
  const leave = () => { if (playing) { store.set(saveKey, game); setSaved(game); } else setSaved(null); setGame(null); };

  const finish = g => {
    const score = scoreFor(g.seconds, g.difficulty, g.hints);
    setDone({ score });
    setSelected(null);
    store.remove(saveKey);
    const firstDaily = g.daily === today && myDaily[g.difficulty] == null;
    if (firstDaily) {
      const times = { ...myDaily, [g.difficulty]: g.seconds };
      setMyDaily(times);
      store.set(dailyKey(today), times);
    }
    api.post('/scores', {
      game: 'sudoku', score, durationS: g.seconds, difficulty: g.difficulty,
      metadata: { hints: g.hints, daily: firstDaily ? today : null },
    }).then(family.reload).catch(() => {});
  };

  const change = (cells, marks, extra = {}) => {
    setUndo(u => [...u, { grid, notes }].slice(-MAX_UNDO));
    setTip(null);
    const next = { ...game, grid: cells, notes: marks, ...extra };
    setGame(next);
    if (cells.every((d, i) => d === game.solution[i])) finish(next);
  };

  /** Writes a number in, rubbing out the pencil marks it settles. */
  const write = (cell, d, extra) => {
    const bit = 1 << d;
    change(
      grid.map((x, i) => (i === cell ? d : x)),
      notes.map((m, i) => (i === cell ? 0 : PEERS[cell].includes(i) ? m & ~bit : m)),
      extra,
    );
  };
  const editable = cell => cell != null && !game.givens[cell];
  const enter = d => {
    if (!editable(selected)) return;
    if (pencil) {
      if (grid[selected]) return;
      change(grid, notes.map((m, i) => (i === selected ? m ^ (1 << d) : m)));
    } else if (grid[selected] === d) erase();
    else write(selected, d);
  };
  const erase = () => {
    if (!editable(selected) || (!grid[selected] && !notes[selected])) return;
    change(grid.map((x, i) => (i === selected ? 0 : x)), notes.map((m, i) => (i === selected ? 0 : m)));
  };
  const goBack = () => {
    if (!undo.length) return;
    setGame({ ...game, ...undo.at(-1) });
    setUndo(undo.slice(0, -1));
    setTip(null);
  };
  const askHint = () => {
    const h = findHint(grid, game.solution);
    if (!h) return;
    setTip(h);
    setSelected(h.cell);
    if (!h.wrong) setGame({ ...game, hints: game.hints + 1 });
  };

  // A keyboard works too: arrows, numbers, Backspace and N for pencil marks
  const onKey = useRef(null);
  useEffect(() => {
    onKey.current = e => {
      if (!playing || e.metaKey || e.ctrlKey || e.altKey) return;
      const step = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (step) { e.preventDefault(); setSelected(s => (s == null ? 40 : (s + step + 81) % 81)); }
      else if (/^[1-9]$/.test(e.key)) enter(Number(e.key));
      else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') erase();
      else if (e.key.toLowerCase() === 'n') setPencil(p => !p);
    };
  });
  useEffect(() => {
    const listen = e => onKey.current?.(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  const clash = useMemo(() => (grid ? clashes(grid) : new Set()), [grid]);

  if (!game) {
    return (
      <Setup today={today} difficulty={difficulty} setDifficulty={setDifficulty} myDaily={myDaily} family={family}
        saved={saved} onResume={() => open(saved)} onDaily={() => start(true)} onAnother={() => start(false)} onExit={() => navigate('/')} />
    );
  }

  const picked = selected != null ? grid[selected] : 0;
  const left = d => 9 - grid.filter(x => x === d).length;
  const looking = new Set(tip?.cells);
  const wrong = i => !game.givens[i] && grid[i] && (clash.has(i) || (showMistakes && grid[i] !== game.solution[i]));
  const background = i => {
    if (i === selected) return '#f5c96b';
    if (looking.has(i)) return '#bbf7d0';
    if (picked && grid[i] === picked) return '#fbe3ad';
    if (selected != null && (rowOf(i) === rowOf(selected) || colOf(i) === colOf(selected) || boxOf(i) === boxOf(selected))) return '#f1ead9';
    return '#fdf8ee';
  };
  const todays = (family.rows ?? []).filter(f => f.difficulty === game.difficulty);

  return (
    <div className="min-h-screen bg-gradient-to-b from-game-bg to-sky-950 flex flex-col items-center gap-3 p-3 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={leave} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back (your game is kept)">
            <ArrowLeft size={20} />
          </button>
          <RulesButton game="sudoku" title="Sudoku" />
        </div>
        <div className="text-white/80 text-sm font-semibold">{game.daily ? 'Daily ' : ''}Sudoku · {DIFFICULTIES[game.difficulty].label}</div>
        <div className="font-mono font-bold text-white">⏱ {formatTime(game.seconds)}</div>
      </header>

      <div className="flex-1 flex flex-col landscape:flex-row items-center landscape:items-start justify-center gap-4 w-full">
        <div className="grid grid-cols-9 shrink-0 rounded-lg overflow-hidden border-[3px] border-slate-800 bg-slate-800 shadow-2xl w-[min(calc(100vw_-_24px),calc(100dvh_-_350px),620px)] landscape:w-[min(calc(100dvh_-_90px),calc(100vw_-_330px),700px)]"
          style={{ aspectRatio: '1', containerType: 'inline-size' }}>
          {grid.map((d, i) => (
            <button key={i} type="button" onClick={() => { setSelected(i); setTip(null); }}
              aria-label={`Row ${rowOf(i) + 1}, column ${colOf(i) + 1}: ${d || 'empty'}`}
              className="relative flex items-center justify-center min-w-0 min-h-0 leading-none"
              style={{
                background: background(i), aspectRatio: '1', fontSize: '6.6cqw',
                borderRight: colOf(i) === 8 ? 'none' : colOf(i) % 3 === 2 ? '3px solid #1e293b' : '1px solid #b8ad97',
                borderBottom: rowOf(i) === 8 ? 'none' : rowOf(i) % 3 === 2 ? '3px solid #1e293b' : '1px solid #b8ad97',
                color: wrong(i) ? '#dc2626' : game.givens[i] ? '#0f172a' : '#1d4ed8',
                fontWeight: game.givens[i] ? 700 : 500,
                textDecoration: wrong(i) ? 'underline' : 'none',
              }}>
              {d || (notes[i] ? (
                <span className="grid grid-cols-3 w-full h-full p-[4%] font-semibold text-slate-600" style={{ fontSize: '2.7cqw' }}>
                  {NUMBERS.map(n => (
                    <span key={n} className="flex items-center justify-center"
                      style={picked === n ? { color: '#b45309', fontWeight: 900 } : undefined}>{notes[i] & (1 << n) ? n : ''}</span>
                  ))}
                </span>
              ) : '')}
            </button>
          ))}
        </div>

        <div className="w-full max-w-md landscape:w-[290px] flex flex-col gap-3">
          <div className="grid grid-cols-9 landscape:grid-cols-3 gap-1.5">
            {NUMBERS.map(n => (
              <button key={n} type="button" onClick={() => enter(n)} disabled={!left(n) && !pencil}
                aria-label={`${pencil ? 'Pencil in' : 'Write'} ${n}`}
                className={`rounded-xl min-h-[54px] flex flex-col items-center justify-center font-bold active:scale-95 disabled:opacity-25 ${pencil ? 'bg-sky-200 text-sky-900' : 'bg-white/15 text-white'}`}>
                <span className="text-2xl leading-none">{n}</span>
                <span className="text-[10px] opacity-60">{Math.max(0, left(n))}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 landscape:grid-cols-2 gap-1.5">
            <Tool icon={Pencil} on={pencil} onClick={() => setPencil(!pencil)}>Pencil {pencil ? 'on' : 'off'}</Tool>
            <Tool icon={Eraser} onClick={erase} disabled={!editable(selected)}>Erase</Tool>
            <Tool icon={Undo2} onClick={goBack} disabled={!undo.length}>Undo</Tool>
            <Tool icon={Lightbulb} onClick={askHint} disabled={!!done}>Hint</Tool>
          </div>
          {tip ? (
            <div className="bg-green-500/15 border border-green-400/40 rounded-2xl px-4 py-3 text-sm text-white/90 flex flex-col gap-2 landscape:max-h-[38dvh] overflow-y-auto">
              {tip.reasons.map((r, i) => <p key={i}>{tip.reasons.length > 1 && <b className="text-green-300">{i + 1}. </b>}{r}</p>)}
              {!tip.wrong && <Button variant="ghost" className="!min-h-[44px]" onClick={() => write(tip.cell, tip.digit)}>Fill in the {tip.digit}</Button>}
            </div>
          ) : (
            <p className="text-white/40 text-xs text-center">
              {selected == null ? 'Tap a square, then a number.' : pencil ? 'Pencil marks: jot down the numbers a square might be.' : 'The small number says how many are left to place.'}
            </p>
          )}
          <label className="flex items-center justify-center gap-2 text-white/60 text-sm min-h-[44px]">
            <input type="checkbox" checked={showMistakes} className="w-5 h-5"
              onChange={e => { setShowMistakes(e.target.checked); store.set('sudoku:showMistakes', e.target.checked); }} />
            Show mistakes in red
          </label>
        </div>
      </div>

      {done && !joke && (
        <ResultPanel>
          <div className="text-5xl mb-2">🎉</div>
          <h2 className="text-2xl font-bold text-game-gold mb-1">Solved!</h2>
          <p className="text-white/60 text-sm mb-1">
            {DIFFICULTIES[game.difficulty].label} in {formatTime(game.seconds)}{game.hints ? ` with ${game.hints} hint${game.hints > 1 ? 's' : ''}` : ', no hints'}
          </p>
          <p className="text-white font-bold mb-4">Score: {done.score}</p>
          {game.daily && todays.length > 0 && <div className="mb-4 max-h-[30vh] overflow-y-auto"><FamilyTimes rows={todays} /></div>}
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

function Tool({ icon, on, children, ...props }) {
  const Icon = icon;
  return (
    <button type="button" {...props}
      className={`rounded-xl min-h-[52px] flex flex-col items-center justify-center gap-0.5 text-xs font-semibold active:scale-95 disabled:opacity-30 ${on ? 'bg-game-gold text-game-bg' : 'bg-white/10 text-white'}`}>
      <Icon size={18} /> {children}
    </button>
  );
}

function Setup({ today, difficulty, setDifficulty, myDaily, family, saved, onResume, onDaily, onAnother, onExit }) {
  const [y, m, d] = today.split('-').map(Number);
  const dayName = new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const doneIn = myDaily[difficulty];
  const byLevel = LEVELS.map(level => [level, (family.rows ?? []).filter(f => f.difficulty === level)]).filter(([, rows]) => rows.length);
  return (
    <div className="min-h-screen bg-gradient-to-b from-game-bg to-sky-950 p-5">
      <div className="max-w-md mx-auto flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <button onClick={onExit} className="flex items-center gap-2 text-white/50 hover:text-white min-h-[44px]"><ArrowLeft size={18} /> Back</button>
          <RulesButton game="sudoku" title="Sudoku" />
        </div>
        <div className="text-center">
          <div className="text-6xl mb-2">🧮</div>
          <h1 className="game-title text-3xl mb-1">Sudoku</h1>
          <p className="text-white/50 text-sm">{dayName}</p>
        </div>

        {saved && (
          <Button variant="gold" onClick={onResume}>
            Carry on: {saved.daily ? 'daily ' : ''}{DIFFICULTIES[saved.difficulty].label} · {formatTime(saved.seconds)}
          </Button>
        )}

        <div className="grid grid-cols-2 gap-2">
          {LEVELS.map(level => (
            <button key={level} onClick={() => setDifficulty(level)}
              className={`rounded-2xl p-3 text-center active:scale-95 ${difficulty === level ? 'bg-white/25 text-white ring-2 ring-game-gold' : 'bg-white/10 text-white'}`}>
              <div className="font-bold">{DIFFICULTIES[level].label}</div>
              <div className="text-[11px] text-white/50">{DIFFICULTIES[level].note}</div>
              {myDaily[level] != null && <div className="text-xs font-semibold mt-1 text-green-300">✓ Today: {formatTime(myDaily[level])}</div>}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2">
          {doneIn == null
            ? <Button variant="primary" className="text-lg" onClick={onDaily}>Today&apos;s {DIFFICULTIES[difficulty].label} puzzle</Button>
            : <p className="text-center text-white/70 text-sm">You solved today&apos;s {DIFFICULTIES[difficulty].label} puzzle in <b className="text-white">{formatTime(doneIn)}</b>.</p>}
          <Button variant="ghost" onClick={onAnother}>{doneIn == null ? 'Or a different puzzle' : 'Play another puzzle'}</Button>
          {saved && <p className="text-white/40 text-xs text-center">Starting a new puzzle replaces the one you&apos;re part way through.</p>}
        </div>

        <div className="rounded-3xl bg-white/5 border border-white/10 p-4">
          <div className="text-white font-semibold mb-3">🏆 Today&apos;s family times</div>
          {family.rows === null ? <p className="text-white/40 text-sm">Loading…</p>
            : family.offline ? <p className="text-white/40 text-sm">You&apos;re offline. Family times will show when you&apos;re back online (yours will be sent then too).</p>
              : !byLevel.length ? <p className="text-white/40 text-sm">No one has solved today&apos;s puzzle yet. Be the first!</p>
                : byLevel.map(([level, rows]) => (
                  <div key={level} className="mb-3">
                    <div className="text-white/50 text-xs font-semibold uppercase tracking-wide mb-1">{DIFFICULTIES[level].label}</div>
                    <FamilyTimes rows={rows} />
                  </div>
                ))}
        </div>
      </div>
    </div>
  );
}
