/**
 * Daily Word: find the five-letter word in six guesses. Everyone gets the same
 * word each day and can see how the family did — but not the word, until
 * they've had their own go. Extra words can be played any time.
 */
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Delete } from 'lucide-react';
import { Button } from '../../components/Button';
import { DadJokeModal } from '../../components/DadJokeModal';
import { FamilyTimes } from '../../components/FamilyTimes';
import { RulesButton } from '../../components/RulesButton';
import { useAuth } from '../../context/AuthContext';
import { useFamilyDaily } from '../../utils/useFamilyDaily';
import api from '../../utils/api';
import { dateKey } from '../wordsearch/wordSearchLogic';
import {
  LENGTH, MAX_GUESSES, mark, keyMarks, guessProblem, outcome, wordForDay, extraWord, scoreFor, guessesFrom,
} from './dailyWordLogic';

const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const COLORS = { hit: 'bg-green-600 border-green-600 text-white', near: 'bg-amber-500 border-amber-500 text-white', miss: 'bg-slate-600 border-slate-600 text-white/80' };
const MEANS = { hit: 'right place', near: 'in the word, wrong place', miss: 'not in the word' };
const PRAISE = ['Incredible!', 'Amazing!', 'Brilliant!', 'Great job!', 'Nicely done!', 'Phew!'];
const FLIP = 0.22;           // seconds between one tile turning over and the next

const load = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };

export default function DailyWordGame() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [today] = useState(() => dateKey());
  const key = `dailyword:${user?.id ?? 'guest'}:${today}`;
  // { answer, guesses, daily }: today's word comes back as you left it
  const [game, setGame] = useState(() => ({ answer: wordForDay(today), guesses: load(key)?.guesses ?? [], daily: true }));
  const [typed, setTyped] = useState('');
  const [message, setMessage] = useState('');
  const [turning, setTurning] = useState(false);       // the last guess's tiles are still turning over
  const [shake, setShake] = useState(0);
  const [joke, setJoke] = useState(false);
  const family = useFamilyDaily('dailyword', today);
  const timer = useRef(null);
  const began = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const { answer, guesses, daily } = game;
  const over = outcome(guesses, answer);
  const showResult = over && !turning;
  const known = keyMarks(turning ? guesses.slice(0, -1) : guesses, answer);

  const guess = () => {
    const problem = guessProblem(typed, guesses);
    if (problem) { setMessage(problem); setShake(n => n + 1); return; }
    const next = [...guesses, typed];
    began.current ??= Date.now();
    setGame({ ...game, guesses: next });
    setTyped('');
    setMessage('');
    setTurning(true);
    timer.current = setTimeout(() => setTurning(false), (LENGTH * FLIP + 0.3) * 1000);
    if (daily) save(key, { guesses: next });
    const result = outcome(next, answer);
    if (result) {
      api.post('/scores', {
        game: 'dailyword', score: scoreFor(next, answer), durationS: Math.round((Date.now() - began.current) / 1000),
        metadata: { result, guesses: next.length, daily: daily ? today : null },
      }).then(family.reload).catch(() => {});
    }
  };
  const press = k => {
    if (over || turning) return;
    setMessage('');
    if (k === 'enter') guess();
    else if (k === 'back') setTyped(t => t.slice(0, -1));
    else setTyped(t => (t.length < LENGTH ? t + k : t));
  };

  // A real keyboard works too
  const onKey = useRef(null);
  useEffect(() => {
    onKey.current = e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Enter') { e.preventDefault(); press('enter'); }
      else if (e.key === 'Backspace') press('back');
      else if (/^[a-z]$/i.test(e.key)) press(e.key.toLowerCase());
    };
  });
  useEffect(() => {
    const listen = e => onKey.current?.(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  const another = () => {
    clearTimeout(timer.current);
    setGame({ answer: extraWord(today), guesses: [], daily: false });
    setTyped(''); setMessage(''); setTurning(false); setJoke(false);
    began.current = null;
  };

  const rows = Array.from({ length: MAX_GUESSES }, (_, r) => {
    if (r < guesses.length) return { word: guesses[r], marks: mark(guesses[r], answer), fresh: turning && r === guesses.length - 1 };
    return { word: r === guesses.length && !over ? typed : '', current: r === guesses.length && !over };
  });
  // (Fewest guesses first, then quickest. Only shown once you've finished: seeing them can't help you)
  const results = [...(family.rows ?? [])].sort((a, b) => b.score - a.score || a.seconds - b.seconds);

  return (
    <div className="min-h-screen bg-gradient-to-b from-game-bg to-emerald-950 flex flex-col items-center gap-3 p-3 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={() => navigate('/')} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games">
            <ArrowLeft size={20} />
          </button>
          <RulesButton game="dailyword" title="Daily Word" />
        </div>
        <div className="text-game-gold font-bold">🔤 Daily Word</div>
        <div className="text-white/60 text-xs w-20 text-right">{daily ? 'Today\'s word' : 'Extra word'}</div>
      </header>

      <div className="flex-1 w-full flex flex-col short:flex-row landscape:flex-row items-center justify-center gap-4 landscape:gap-10">
        <div className="flex flex-col items-center gap-2">
          <div className="grid gap-1.5" style={{ width: 'min(86vw, calc((100dvh - 330px) * 0.83), 360px)', minWidth: 220 }}>
            {rows.map(({ word, marks, fresh, current }, r) => (
              <motion.div key={current ? `c${shake}` : r} className="grid grid-cols-5 gap-1.5"
                animate={current && shake && message ? { x: [0, -8, 8, -5, 5, 0] } : undefined} transition={{ duration: 0.35 }}>
                {Array.from({ length: LENGTH }, (_, c) => (
                  <Tile key={c} letter={word[c]} mark={marks?.[c]} turnAfter={fresh ? c * FLIP : null} />
                ))}
              </motion.div>
            ))}
          </div>
          <p role="status" className="min-h-[1.5rem] text-amber-200 text-sm font-semibold">{message}</p>
        </div>

        {showResult ? (
          <div className="card-panel !p-5 w-full max-w-sm text-center">
            <div className="text-4xl mb-1">{over === 'won' ? '🎉' : '😅'}</div>
            <h2 className="text-xl font-bold text-game-gold">{over === 'won' ? PRAISE[guesses.length - 1] : 'So close!'}</h2>
            <p className="text-white/70 text-sm mb-3">
              {over === 'won' ? `You got ${answer.toUpperCase()} in ${guesses.length} ${guesses.length === 1 ? 'guess' : 'guesses'}.` : <>The word was <b className="text-white">{answer.toUpperCase()}</b>.</>}
              {daily && ' There\'s a new word tomorrow.'}
            </p>
            {daily && (
              <div className="mb-4">
                <div className="text-white/50 text-xs font-semibold uppercase tracking-wide mb-2">Today&apos;s family guesses</div>
                {family.offline ? <p className="text-white/40 text-sm">You&apos;re offline: the family&apos;s results will show when you&apos;re back online.</p>
                  : results.length ? <div className="max-h-[28vh] overflow-y-auto"><FamilyTimes rows={results} show={f => `${guessesFrom(f.score) ?? 'X'}/${MAX_GUESSES}`} /></div>
                    : <p className="text-white/40 text-sm">Loading…</p>}
              </div>
            )}
            <div className="flex gap-3">
              <Button variant="ghost" className="flex-1 !px-3" onClick={() => setJoke(true)}>Dad joke</Button>
              <Button variant="gold" className="flex-1 !px-3" onClick={another}>Extra word</Button>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-lg flex flex-col gap-1.5">
            {KEYS.map((row, r) => (
              <div key={row} className="flex justify-center gap-1">
                {r === 2 && <Key wide onClick={() => press('enter')} label="Enter">ENTER</Key>}
                {[...row].map(k => (
                  <Key key={k} onClick={() => press(k)} label={known[k] ? `${k}, ${MEANS[known[k]]}` : k}
                    className={known[k] ? COLORS[known[k]] + (known[k] === 'miss' ? ' opacity-40' : '') : 'bg-white/20 text-white'}>{k.toUpperCase()}</Key>
                ))}
                {r === 2 && <Key wide onClick={() => press('back')} label="Delete"><Delete size={20} /></Key>}
              </div>
            ))}
          </div>
        )}
      </div>
      <DadJokeModal isOpen={joke} onClose={() => setJoke(false)} />
    </div>
  );
}

function Tile({ letter, mark: m, turnAfter }) {
  const base = 'flex items-center justify-center rounded-lg border-2 font-black uppercase text-3xl leading-none';
  const label = letter ? `${letter}${m && turnAfter == null ? `, ${MEANS[m]}` : ''}` : 'empty';
  if (turnAfter == null) {
    return <div aria-label={label} className={`${base} ${m ? COLORS[m] : letter ? 'border-white/50 text-white' : 'border-white/15'}`} style={{ aspectRatio: '1' }}>{letter}</div>;
  }
  // Turning over: the colour appears as each tile comes round
  return (
    <div className="relative" style={{ aspectRatio: '1' }} aria-label={label}>
      <motion.div className={`${base} absolute inset-0 border-white/50 text-white`} initial={{ scaleY: 1 }} animate={{ scaleY: 0 }} transition={{ delay: turnAfter, duration: 0.15 }}>{letter}</motion.div>
      <motion.div className={`${base} absolute inset-0 ${COLORS[m]}`} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: turnAfter + 0.15, duration: 0.15 }}>{letter}</motion.div>
    </div>
  );
}

function Key({ wide, label, className = 'bg-white/20 text-white', onClick, children }) {
  return (
    <button type="button" aria-label={label} onClick={e => { e.currentTarget.blur(); onClick(); }}
      className={`${wide ? 'flex-[1.6] text-xs' : 'flex-1 text-lg'} min-w-0 h-14 rounded-lg font-bold flex items-center justify-center active:scale-95 ${className}`}>
      {children}
    </button>
  );
}
