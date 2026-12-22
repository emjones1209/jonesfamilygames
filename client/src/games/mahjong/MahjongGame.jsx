/**
 * Mahjong Solitaire: take matching pairs of free tiles until none are left.
 * Every deal can be cleared. A game in progress is kept on this device.
 */
import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Lightbulb, Shuffle, Undo2 } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button } from '../../components/Button';
import { DadJokeModal } from '../../components/DadJokeModal';
import { RulesButton } from '../../components/RulesButton';
import { ResultPanel } from '../cards/GameSetup';
import { useAuth } from '../../context/AuthContext';
import { formatTime } from '../../utils/formatTime';
import { store } from '../../utils/store';
import api from '../../utils/api';
import { LAYOUTS, newGame, matches, take, moves, freeTiles, hint as findHint, reshuffle, remaining, scoreFor } from './mahjongLogic';
import { TileFace, nameOf } from './TileFace';

const W = 60, H = 80, DEEP = 7;               // a tile's size, and how thick it is
const LEVELS = Object.keys(LAYOUTS);

/** Where each place is drawn, back to front, and the space the whole layout needs. */
const drawn = Object.fromEntries(LEVELS.map(level => {
  const list = LAYOUTS[level].places
    .map((p, i) => ({ i, x: (p.x * W) / 2 - p.z * DEEP, y: (p.y * H) / 2 - p.z * DEEP, z: p.z }))
    .sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
  const x = Math.min(...list.map(t => t.x)) - 4, y = Math.min(...list.map(t => t.y)) - 4;
  return [level, { list, box: [x, y, Math.max(...list.map(t => t.x)) + W + DEEP + 4 - x, Math.max(...list.map(t => t.y)) + H + DEEP + 4 - y] }];
}));

export default function MahjongGame() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const saveKey = `mahjong:${user?.id ?? 'guest'}:game`;
  const [level, setLevel] = useState('easy');
  const [game, setGame] = useState(null);             // see newGame, and undo: the tiles before each step
  const [saved, setSaved] = useState(() => store.get(saveKey, null));
  const [picked, setPicked] = useState(null);
  const [tip, setTip] = useState(null);               // the pair a hint is showing
  const [note, setNote] = useState('');
  const [dim, setDim] = useState(() => store.get('mahjong:dim', true));
  const [joke, setJoke] = useState(false);
  const latest = useRef(null);
  useEffect(() => { latest.current = game; }, [game]);

  const left = game ? remaining(game) : 0;
  const playing = !!game && left > 0;
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') setGame(g => (g ? { ...g, seconds: g.seconds + 1 } : g));
    }, 1000);
    return () => clearInterval(timer);
  }, [playing]);
  const tiles = game?.tiles, playingOn = game?.level, tenth = game ? Math.floor(game.seconds / 10) : 0;
  useEffect(() => { if (playing && latest.current) store.set(saveKey, latest.current); }, [playing, tiles, tenth, saveKey]);

  const free = useMemo(() => new Set(tiles ? freeTiles({ tiles, level: playingOn }) : []), [tiles, playingOn]);
  const choices = useMemo(() => (tiles ? moves({ tiles, level: playingOn }).length : 0), [tiles, playingOn]);

  const clear = () => { setPicked(null); setTip(null); setNote(''); };
  const open = g => { clear(); setJoke(false); setGame(g); };
  const leave = () => { if (playing) { store.set(saveKey, game); setSaved(game); } else setSaved(null); setGame(null); };

  const step = next => { clear(); setGame({ ...next, undo: [...game.undo, game.tiles] }); };
  const finish = g => {
    store.remove(saveKey);
    api.post('/scores', { game: 'mahjong', score: scoreFor(g), durationS: g.seconds, difficulty: g.level, metadata: { hints: g.hints, shuffles: g.shuffles } }).catch(() => {});
  };
  const tap = i => {
    setNote('');
    if (!free.has(i)) { setNote('That tile is stuck: it needs nothing on top, and its left or right side open.'); return; }
    if (picked === i) { setPicked(null); return; }
    if (picked != null && matches(tiles[picked], tiles[i])) {
      const next = take(game, picked, i);
      step(next);
      if (!remaining(next)) finish(next);
      return;
    }
    setTip(null);
    setPicked(i);
  };
  const undo = () => {
    if (!game.undo.length) return;
    clear();
    setGame({ ...game, tiles: game.undo.at(-1), undo: game.undo.slice(0, -1) });
  };
  const askHint = () => {
    const pair = findHint(game);
    if (!pair) return;
    clear();
    setTip(pair);
    setGame({ ...game, hints: game.hints + 1 });
  };
  const mix = () => {
    const next = reshuffle(game);
    if (next) step(next);
    else setNote('Shuffling can\'t help here: the last tiles are stacked on each other. Undo a few steps instead.');
  };

  if (!game) {
    return <Setup {...{ level, setLevel, saved }} onResume={() => open(saved)} onStart={() => open({ ...newGame(level), undo: [] })} onExit={() => navigate('/')} />;
  }

  const { list, box } = drawn[game.level];
  const stuck = playing && !choices;
  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-950 to-game-bg flex flex-col items-center gap-2 p-2 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={leave} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back (your game is kept)"><ArrowLeft size={20} /></button>
          <RulesButton game="mahjong" title="Mahjong Solitaire" />
        </div>
        <div className="text-white/80 text-sm font-semibold text-center">{LAYOUTS[game.level].label}<span className="block text-xs text-white/50 font-normal">{left} tiles · {choices} match{choices === 1 ? '' : 'es'}</span></div>
        <div className="font-mono font-bold text-white pr-1">⏱ {formatTime(game.seconds)}</div>
      </header>

      <div className="flex-1 flex items-center justify-center w-full">
        <svg viewBox={box.join(' ')} role="group" aria-label="The tiles" style={{ width: `min(calc(100vw - 16px), calc((100dvh - 175px) * ${box[2] / box[3]}))`, touchAction: 'manipulation' }}>
          <AnimatePresence initial={false}>
            {list.map(({ i, x, y }) => {
              const face = tiles[i];
              if (!face) return null;
              const on = picked === i, hinted = tip?.includes(i), blocked = dim && !free.has(i);
              return (
                <motion.g key={i} onClick={() => tap(i)} role="button" aria-label={`${nameOf(face)}${free.has(i) ? '' : ', stuck'}`} style={{ cursor: free.has(i) ? 'pointer' : 'default' }}
                  exit={{ opacity: 0, scale: 0.5 }} transition={{ duration: 0.22 }}>
                  <g transform={`translate(${x} ${y})`}>
                    <rect x={DEEP} y={DEEP} width={W} height={H} rx="7" fill="#14532d" />
                    <rect x={DEEP / 2} y={DEEP / 2} width={W} height={H} rx="7" fill="#d6c9a5" />
                    <rect width={W} height={H} rx="7" fill={on ? '#fcd34d' : hinted ? '#86efac' : '#fdf9ec'} stroke={on ? '#b45309' : hinted ? '#15803d' : '#b8ab86'} strokeWidth={on || hinted ? 4 : 1} />
                    <TileFace face={face} />
                    {blocked && <rect width={W} height={H} rx="7" fill="#1c1917" opacity="0.34" />}
                  </g>
                </motion.g>
              );
            })}
          </AnimatePresence>
        </svg>
      </div>

      <p className="text-amber-200 text-sm text-center min-h-[1.25rem]">{note}</p>
      <div className="flex flex-wrap items-center justify-center gap-2 pb-1">
        <Button variant="ghost" className="!px-4" onClick={askHint} disabled={!choices}><Lightbulb size={16} /> Hint</Button>
        <Button variant="ghost" className="!px-4" onClick={undo} disabled={!game.undo.length || !playing}><Undo2 size={16} /> Undo</Button>
        <Button variant="ghost" className="!px-4" onClick={mix} disabled={!playing}><Shuffle size={16} /> Shuffle</Button>
        <label className="flex items-center gap-2 text-white/60 text-sm min-h-[44px] px-2">
          <input type="checkbox" checked={dim} className="w-5 h-5" onChange={e => { setDim(e.target.checked); store.set('mahjong:dim', e.target.checked); }} />
          Shade stuck tiles
        </label>
      </div>

      {stuck && !note && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex justify-center p-4">
          <div className="card-panel !p-4 text-center max-w-sm w-full border-2 border-game-gold">
            <h2 className="text-lg font-bold text-game-gold mb-1">No more matches</h2>
            <p className="text-white/70 text-sm mb-3">Shuffle the tiles that are left, or go back a few steps and try another way.</p>
            <div className="flex gap-3">
              <Button variant="ghost" className="flex-1" onClick={undo} disabled={!game.undo.length}><Undo2 size={16} /> Undo</Button>
              <Button variant="gold" className="flex-1" onClick={mix}><Shuffle size={16} /> Shuffle</Button>
            </div>
          </div>
        </div>
      )}

      {left === 0 && !joke && (
        <ResultPanel>
          <div className="text-5xl mb-2">🎉</div>
          <h2 className="text-2xl font-bold text-game-gold mb-1">All clear!</h2>
          <p className="text-white/60 text-sm mb-1">
            {LAYOUTS[game.level].label} in {formatTime(game.seconds)}
            {game.hints ? ` · ${game.hints} hint${game.hints > 1 ? 's' : ''}` : ''}{game.shuffles ? ` · ${game.shuffles} shuffle${game.shuffles > 1 ? 's' : ''}` : ''}
          </p>
          <p className="text-white font-bold mb-4">Score: {scoreFor(game)}</p>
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

function Setup({ level, setLevel, saved, onResume, onStart, onExit }) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-950 to-game-bg p-5">
      <div className="max-w-md mx-auto flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <button onClick={onExit} className="flex items-center gap-2 text-white/50 hover:text-white min-h-[44px]"><ArrowLeft size={18} /> Back</button>
          <RulesButton game="mahjong" title="Mahjong Solitaire" />
        </div>
        <div className="text-center">
          <div className="text-6xl mb-2">🀄</div>
          <h1 className="game-title text-3xl mb-1">Mahjong Solitaire</h1>
          <p className="text-white/50 text-sm">Match the tiles, two by two. Every board can be cleared.</p>
        </div>
        {saved && (
          <Button variant="gold" onClick={onResume}>Carry on: {LAYOUTS[saved.level].label} · {remaining(saved)} tiles left</Button>
        )}
        <div className="flex flex-col gap-3">
          {LEVELS.map(key => {
            const { list, box } = drawn[key];
            return (
              <button key={key} onClick={() => setLevel(key)}
                className={`rounded-2xl p-3 flex items-center gap-4 text-left active:scale-95 ${level === key ? 'bg-white/25 ring-2 ring-game-gold' : 'bg-white/10'}`}>
                <svg viewBox={box.join(' ')} className="w-32 h-20 shrink-0" aria-hidden="true">
                  {list.map(({ i, x, y, z }) => <rect key={i} x={x} y={y} width={W} height={H} rx="6" fill={['#a7c4a0', '#c9d8b0', '#e4e4bf', '#f5efd2', '#fffaf0'][z]} stroke="#3f5f45" strokeWidth="4" />)}
                </svg>
                <span><span className="block text-white font-bold">{LAYOUTS[key].label}</span><span className="block text-white/50 text-xs">{LAYOUTS[key].note}</span></span>
              </button>
            );
          })}
        </div>
        <Button variant="primary" className="text-lg" onClick={onStart}>New game</Button>
        {saved && <p className="text-white/40 text-xs text-center">Starting a new game replaces the one you&apos;re part way through.</p>}
      </div>
    </div>
  );
}
