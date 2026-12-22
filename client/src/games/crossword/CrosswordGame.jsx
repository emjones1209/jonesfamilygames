/**
 * Mini Crossword: five by five, and a few minutes' fun. There's one a day for
 * the whole family, and more to play any time. A puzzle in progress is kept on
 * this device.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, ChevronRight, Delete } from 'lucide-react';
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
import { PUZZLES } from './puzzles';
import { SIZE, puzzleAt, dailyIndex, blank, entryAt, isFull, isSolved, wrongCells, nextSpot, stepEntry, scoreFor } from './crosswordLogic';

const KEYS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

export default function CrosswordGame() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const me = user?.id ?? 'guest';
  const saveKey = `crossword:${me}:game`, doneKey = `crossword:${me}:done`;
  const [today] = useState(() => dateKey());
  // { index, daily (the day, or null), letters, seconds, helps }
  const [game, setGame] = useState(null);
  const [saved, setSaved] = useState(() => store.get(saveKey, null));
  const [done, setDone] = useState(() => store.get(doneKey, {}));   // the puzzles you've finished: index → seconds
  const [daily, setDaily] = useState(() => store.get(`crossword:${me}:${today}`, null));   // today's time
  const [at, setAt] = useState({ entry: 0, cell: 0 });
  const [wrong, setWrong] = useState([]);
  const [message, setMessage] = useState('');
  const [score, setScore] = useState(null);
  const [joke, setJoke] = useState(false);
  const family = useFamilyDaily('crossword', today);

  const playing = !!game && score === null;
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') setGame(g => (g ? { ...g, seconds: g.seconds + 1 } : g));
    }, 1000);
    return () => clearInterval(timer);
  }, [playing]);
  useEffect(() => { if (playing) store.set(saveKey, game); }, [playing, game, saveKey]);

  const puzzle = game && puzzleAt(game.index);
  const open = g => {
    const p = puzzleAt(g.index), cell = p.entries[0].cells[0];
    setGame(g); setAt({ entry: 0, cell }); setWrong([]); setMessage(''); setScore(null); setJoke(false);
  };
  const start = (index, day = null) => open({ index, daily: day, letters: blank(puzzleAt(index)), seconds: 0, helps: 0 });
  const another = () => {
    const all = PUZZLES.map((_, i) => i).filter(i => i !== dailyIndex(today)), fresh = all.filter(i => done[i] == null);
    const from = fresh.length ? fresh : all;
    start(from[Math.floor(Math.random() * from.length)]);
  };
  const leave = () => { setSaved(playing ? game : null); setGame(null); };

  /** The letters have changed: is that it? */
  const fill = (letters, helps = game.helps) => {
    const next = { ...game, letters, helps };
    setGame(next);
    setWrong([]);
    setMessage('');
    if (!isFull(letters)) return;
    if (!isSolved(puzzle, letters)) { setMessage('Full, but something isn\'t right yet.'); return; }
    const points = scoreFor(next.seconds, helps);
    setScore(points);
    store.remove(saveKey);
    const times = { ...done, [next.index]: next.seconds };
    setDone(times);
    store.set(doneKey, times);
    const firstDaily = next.daily === today && daily === null;
    if (firstDaily) { setDaily(next.seconds); store.set(`crossword:${me}:${today}`, next.seconds); }
    api.post('/scores', {
      game: 'crossword', score: points, durationS: next.seconds, metadata: { helps, daily: firstDaily ? today : null },
    }).then(family.reload).catch(() => {});
  };

  const type = ch => {
    if (!playing) return;
    const letters = game.letters.map((x, i) => (i === at.cell ? ch : x));
    fill(letters);
    setAt(nextSpot(puzzle, letters, at.entry, at.cell));
  };
  const erase = () => {
    if (!playing) return;
    const { cells } = puzzle.entries[at.entry], before = cells[cells.indexOf(at.cell) - 1];
    // An empty square? Then it's the one before that goes
    const cell = game.letters[at.cell] || before === undefined ? at.cell : before;
    fill(game.letters.map((x, i) => (i === cell ? '' : x)));
    setAt({ ...at, cell });
  };
  const tap = cell => {
    const { dir } = puzzle.entries[at.entry];
    const turn = cell === at.cell;                          // tapping the same square again turns the corner
    setAt({ cell, entry: entryAt(puzzle, cell, turn ? (dir === 'across' ? 'down' : 'across') : dir) });
  };
  const step = by => setAt(stepEntry(puzzle, game.letters, at.entry, by));
  const check = () => {
    const bad = wrongCells(puzzle, game.letters);
    setWrong(bad);
    setMessage(!bad.length ? 'All right so far!' : bad.length === 1 ? 'One letter isn\'t right.' : `${bad.length} letters aren't right.`);
    setGame({ ...game, helps: game.helps + 1 });
  };
  const reveal = () => {
    const letters = game.letters.map((x, i) => (i === at.cell ? puzzle.solution[i] : x));
    fill(letters, game.helps + 1);
    setAt(nextSpot(puzzle, letters, at.entry, at.cell));
  };

  // A real keyboard works too
  const onKey = useRef(null);
  useEffect(() => {
    onKey.current = e => {
      if (!playing || e.metaKey || e.ctrlKey || e.altKey) return;
      const { key } = e, move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -SIZE, ArrowDown: SIZE }[key];
      if (/^[a-z]$/i.test(key)) type(key.toUpperCase());
      else if (key === 'Backspace') erase();
      else if (key === 'Enter' || key === 'Tab') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
      else if (move) {
        e.preventDefault();
        const to = at.cell + move, dir = Math.abs(move) === 1 ? 'across' : 'down';
        const line = puzzle.entries[entryAt(puzzle, at.cell, dir)];
        if (line.cells.includes(to)) setAt({ cell: to, entry: entryAt(puzzle, to, dir) });
      }
    };
  });
  useEffect(() => {
    const listen = e => onKey.current?.(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  if (!game) {
    const rows = family.rows ?? [];
    return (
      <div className="min-h-screen bg-gradient-to-b from-game-bg to-cyan-950 p-5">
        <div className="max-w-md mx-auto flex flex-col gap-5">
          <div className="flex items-center justify-between">
            <button onClick={() => navigate('/')} className="flex items-center gap-2 text-white/50 hover:text-white min-h-[44px]"><ArrowLeft size={18} /> Back</button>
            <RulesButton game="crossword" title="Mini Crossword" />
          </div>
          <div className="text-center">
            <div className="text-6xl mb-2">📰</div>
            <h1 className="game-title text-3xl mb-1">Mini Crossword</h1>
            <p className="text-white/50 text-sm">Ten clues, and the clock starts when you do</p>
          </div>
          {saved && <Button variant="gold" onClick={() => open(saved)}>Carry on: {saved.daily === today ? 'today\'s puzzle' : 'your puzzle'} · {formatTime(saved.seconds)}</Button>}
          <div className="flex flex-col gap-2">
            {daily === null ? saved?.daily !== today && <Button variant="primary" className="text-lg" onClick={() => start(dailyIndex(today), today)}>Today&apos;s puzzle</Button>
              : <p className="text-center text-white/70 text-sm">You finished today&apos;s in <b className="text-white">{formatTime(daily)}</b>. There&apos;s a new one tomorrow.</p>}
            <Button variant="ghost" onClick={another}>{daily === null ? 'Or a different one' : 'Play another'}</Button>
            {saved && <p className="text-white/40 text-xs text-center">Starting a new one replaces the one you&apos;re part way through.</p>}
          </div>
          <div className="rounded-3xl bg-white/5 border border-white/10 p-4">
            <div className="text-white font-semibold mb-3">🏆 Today&apos;s family times</div>
            {family.rows === null ? <p className="text-white/40 text-sm">Loading…</p>
              : family.offline ? <p className="text-white/40 text-sm">You&apos;re offline. Family times will show when you&apos;re back online (yours will be sent then too).</p>
                : rows.length ? <FamilyTimes rows={rows} /> : <p className="text-white/40 text-sm">No one has finished today&apos;s yet. Be the first!</p>}
          </div>
        </div>
      </div>
    );
  }

  const entry = puzzle.entries[at.entry];
  const small = 'px-3 min-h-[44px] rounded-xl bg-white/10 text-white text-sm font-semibold active:scale-95';
  const clueList = dir => (
    <div className="min-w-0">
      <h2 className="text-white/50 text-xs font-bold uppercase tracking-wide mb-1">{dir}</h2>
      {puzzle.entries.map((e, n) => e.dir === dir && (
        <button key={n} type="button" onClick={() => setAt({ entry: n, cell: e.cells.find(i => !game.letters[i]) ?? e.cells[0] })}
          className={`block w-full text-left rounded-lg px-2 py-1.5 text-sm leading-snug ${n === at.entry ? 'bg-sky-300 text-slate-900' : e.cells.every(i => game.letters[i]) ? 'text-white/35' : 'text-white/85'}`}>
          <b>{e.number}</b> {e.clue}
        </button>
      ))}
    </div>
  );
  return (
    <div className="min-h-screen bg-gradient-to-b from-game-bg to-cyan-950 flex flex-col items-center gap-3 p-3 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={leave} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back (your puzzle is kept)"><ArrowLeft size={20} /></button>
          <RulesButton game="crossword" title="Mini Crossword" />
        </div>
        <div className="font-mono font-bold text-white">⏱ {formatTime(game.seconds)}</div>
        <div className="flex gap-2">
          <button type="button" className={small} onClick={check}>Check</button>
          <button type="button" className={small} onClick={reveal}>Letter</button>
        </div>
      </header>

      <div className="flex-1 w-full flex flex-col landscape:flex-row items-center justify-center gap-4 landscape:gap-10">
        <div className="flex flex-col items-center gap-2">
          <div className="grid bg-slate-900 border-[3px] border-slate-900 rounded-lg overflow-hidden gap-0.5 w-[min(86vw,calc(100dvh_-_430px),440px)] md:portrait:w-[min(86vw,calc(100dvh_-_690px),460px)] landscape:w-[min(calc(100dvh_-_130px),44vw,520px)]" role="group" aria-label="The grid"
            style={{ minWidth: 220, gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${SIZE}, minmax(0, 1fr))`, aspectRatio: '1', containerType: 'inline-size' }}>
            {game.letters.map((x, i) => (x === null ? <div key={i} /> : (
              <button key={i} type="button" onClick={() => tap(i)} aria-label={`Row ${Math.floor(i / SIZE) + 1}, column ${(i % SIZE) + 1}: ${x || 'empty'}${wrong.includes(i) ? ', not right' : ''}`}
                className={`relative min-w-0 min-h-0 flex items-center justify-center font-bold leading-none ${i === at.cell && playing ? 'bg-amber-300' : entry.cells.includes(i) && playing ? 'bg-sky-200' : 'bg-white'} ${wrong.includes(i) ? 'text-red-600' : 'text-slate-900'}`}
                style={{ fontSize: '11cqw' }}>
                {puzzle.numbers[i] && <span className="absolute left-[6%] top-[5%] font-semibold text-slate-600" style={{ fontSize: '4cqw' }}>{puzzle.numbers[i]}</span>}
                {x}
              </button>
            )))}
          </div>
          <p role="status" className="min-h-[1.25rem] text-amber-200 text-sm font-semibold">{message}</p>
        </div>

        <div className="w-full max-w-lg flex flex-col gap-3">
          <div className="hidden md:grid grid-cols-2 gap-3">{clueList('across')}{clueList('down')}</div>
          <div className="flex items-center rounded-xl bg-sky-300 text-slate-900 min-h-[56px]">
            <button type="button" onClick={() => step(-1)} className="p-3" aria-label="Clue before"><ChevronLeft size={22} /></button>
            <div className="flex-1 text-center font-semibold leading-snug" aria-live="polite"><b>{entry.number} {entry.dir}</b> · {entry.clue}</div>
            <button type="button" onClick={() => step(1)} className="p-3" aria-label="Next clue"><ChevronRight size={22} /></button>
          </div>
          <div className="flex flex-col gap-1.5">
            {KEYS.map((row, r) => (
              <div key={row} className="flex justify-center gap-1">
                {[...row].map(k => <Key key={k} onClick={() => type(k)} label={k}>{k}</Key>)}
                {r === 2 && <Key wide onClick={erase} label="Delete"><Delete size={20} /></Key>}
              </div>
            ))}
          </div>
        </div>
      </div>

      {score !== null && !joke && (
        <ResultPanel>
          <div className="text-5xl mb-2">🎉</div>
          <h2 className="text-2xl font-bold text-game-gold mb-1">Solved!</h2>
          <p className="text-white/60 text-sm mb-1">{formatTime(game.seconds)}{game.helps ? `, with help ${game.helps === 1 ? 'once' : `${game.helps} times`}` : ', and no help'}</p>
          <p className="text-white font-bold mb-4">Score: {score}</p>
          {game.daily && family.rows?.length > 0 && <div className="mb-4 max-h-[25vh] overflow-y-auto"><FamilyTimes rows={family.rows} /></div>}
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

function Key({ wide, label, onClick, children }) {
  return (
    <button type="button" aria-label={label} onClick={e => { e.currentTarget.blur(); onClick(); }}
      className={`${wide ? 'flex-[1.6]' : 'flex-1'} min-w-0 h-14 rounded-lg font-bold text-lg flex items-center justify-center active:scale-95 bg-white/20 text-white`}>{children}</button>
  );
}
