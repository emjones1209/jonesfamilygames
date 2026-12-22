/**
 * Word Groups: sort sixteen words into four groups of four that have something
 * in common. There's one a day for the whole family, more to play any time,
 * and you can make your own (in-jokes and all) and send it as a link.
 */
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Shuffle } from 'lucide-react';
import { Button } from '../../components/Button';
import { DadJokeModal } from '../../components/DadJokeModal';
import { FamilyTimes } from '../../components/FamilyTimes';
import { RulesButton } from '../../components/RulesButton';
import { useAuth } from '../../context/AuthContext';
import { useFamilyDaily } from '../../utils/useFamilyDaily';
import { shareInvite } from '../../utils/share';
import { store } from '../../utils/store';
import api from '../../utils/api';
import { dateKey } from '../wordsearch/wordSearchLogic';
import { PUZZLES } from './puzzles';
import {
  COLORS, MAX_MISTAKES, MAX_NAME, MAX_WORD, dailyIndex, newGame, guess, outcome, mistakesIn, scoreFor, describeScore, squaresFor, shuffle,
  draftProblem, tidy, encodePuzzle, decodePuzzle,
} from './groupsLogic';

const SAYS = { right: '', close: 'One away…', wrong: 'Not a group.', again: 'You\'ve already tried those four.' };
const EMPTY = Array.from({ length: 4 }, () => ({ name: '', words: ['', '', '', ''] }));
const BACK = 'p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]';

export default function GroupsGame() {
  const { user } = useAuth();
  const me = user?.id ?? 'guest';
  const [params, setParams] = useSearchParams();
  const [today] = useState(() => dateKey());
  const dayKey = `groups:${me}:${today}`, playedKey = `groups:${me}:played`;
  const daily = () => store.get(dayKey, null) ?? { ...newGame(PUZZLES[dailyIndex(today)], today), kind: 'daily', started: null };
  // Opened from a link someone sent? Then play their puzzle
  const [game, setGame] = useState(() => {
    const sent = params.get('puzzle') && decodePuzzle(params.get('puzzle'));
    return sent ? { ...newGame(sent), kind: 'made' } : daily();
  });
  const [note, setNote] = useState(params.get('puzzle') && game.kind !== 'made' ? 'That link didn\'t have a whole puzzle in it, so here\'s today\'s.' : '');
  const [making, setMaking] = useState(false);
  const family = useFamilyDaily('groups', today);

  const play = g => { setGame(g); setNote(''); setMaking(false); if (params.has('puzzle')) setParams({}, { replace: true }); };
  const extra = () => {
    const played = store.get(playedKey, []);
    const all = PUZZLES.map((_, i) => i).filter(i => i !== dailyIndex(today));
    const fresh = all.filter(i => !played.includes(i));
    const from = fresh.length ? fresh : all, index = from[Math.floor(Math.random() * from.length)];
    play({ ...newGame(PUZZLES[index]), kind: 'extra', index });
  };
  /** A guess has been made: keep the day's game, and send the score once it's over. */
  const update = next => {
    const g = { ...next, started: game.started ?? Date.now() };
    setGame(g);
    if (g.kind === 'daily') store.set(dayKey, g);
    if (!outcome(g) || g.kind === 'made') return;
    const index = g.kind === 'daily' ? dailyIndex(today) : g.index;
    store.set(playedKey, [...new Set([...store.get(playedKey, []), index])]);
    api.post('/scores', {
      game: 'groups', score: scoreFor(g), durationS: Math.round((Date.now() - g.started) / 1000),
      metadata: { result: outcome(g), mistakes: mistakesIn(g), daily: g.kind === 'daily' ? today : null },
    }).then(family.reload).catch(() => {});
  };

  if (making) return <Maker draftKey={`groups:${me}:draft`} onBack={() => setMaking(false)} onPlay={puzzle => play({ ...newGame(puzzle), kind: 'made' })} />;
  return (
    <Play key={`${game.kind}-${game.puzzle[0].words.join()}-${game.puzzle[1].words[0]}`} game={game} note={note} family={family} onUpdate={update}
      onExtra={extra} onDaily={() => play(daily())} onMake={() => setMaking(true)} />
  );
}

/** Long words get smaller letters, so they stay on their tile. */
const sizeFor = word => { const n = Math.max(...word.split(' ').map(w => w.length)); return n > 10 ? 8.5 : n > 8 ? 10.5 : n > 6 ? 13 : 16; };

function Group({ group, n, muted }) {
  return (
    <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="rounded-xl px-3 py-3 text-center text-slate-900" style={{ background: COLORS[n], opacity: muted ? 0.8 : 1 }}>
      <div className="font-black">{group.name}</div>
      <div className="text-sm font-semibold">{group.words.join(', ')}</div>
    </motion.div>
  );
}

function Play({ game, note, family, onUpdate, onExtra, onDaily, onMake }) {
  const navigate = useNavigate();
  const [picked, setPicked] = useState([]);
  const [order, setOrder] = useState(game.order);
  const [message, setMessage] = useState(note);
  const [shake, setShake] = useState(0);
  const [joke, setJoke] = useState(false);
  const [shared, setShared] = useState('');
  const over = outcome(game), left = MAX_MISTAKES - mistakesIn(game);
  const words = order.filter(w => game.order.includes(w));

  const toggle = w => {
    setMessage('');
    setPicked(p => (p.includes(w) ? p.filter(x => x !== w) : p.length < 4 ? [...p, w] : p));
  };
  const submit = () => {
    const { game: next, result } = guess(game, picked);
    if (!result) return;
    setMessage(SAYS[result]);
    if (result === 'right') setPicked([]); else setShake(s => s + 1);
    if (next !== game) onUpdate(next);
  };
  const share = async () => {
    const how = await shareInvite({ title: 'Word Groups', text: `Word Groups, ${game.kind === 'daily' ? 'today' : 'extra puzzle'}: ${describeScore(scoreFor(game))}\n${squaresFor(game)}\n`, url: `${window.location.origin}/games/groups` });
    setShared(how === 'copied' ? 'Copied: paste it anywhere.' : how === 'failed' ? 'That couldn\'t be shared here.' : '');
  };
  // (Best first; the quicker of two equal scores wins. Only shown at the end)
  const rows = [...(family.rows ?? [])].sort((a, b) => b.score - a.score || a.seconds - b.seconds);
  const title = { daily: 'Today\'s puzzle', extra: 'Extra puzzle', made: 'Family puzzle' }[game.kind];

  return (
    <div className="min-h-screen bg-gradient-to-b from-game-bg to-slate-900 flex flex-col items-center gap-3 p-3 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={() => navigate('/')} className={BACK} aria-label="Back to games"><ArrowLeft size={20} /></button>
          <RulesButton game="groups" title="Word Groups" />
        </div>
        <div className="text-game-gold font-bold">🧩 Word Groups</div>
        <div className="text-white/60 text-xs text-right w-20">{title}</div>
      </header>

      <div className="flex-1 w-full max-w-xl flex flex-col justify-center gap-2">
        {over && note && <p role="status" className="text-center text-amber-200 text-sm font-semibold">{note}</p>}
        {game.found.map(n => <Group key={n} n={n} group={game.puzzle[n]} />)}
        {over === 'lost' && [0, 1, 2, 3].filter(n => !game.found.includes(n)).map(n => <Group key={n} n={n} group={game.puzzle[n]} muted />)}
        {!over && (
          <>
            {!game.found.length && <p className="text-center text-white/60 text-sm mb-1">Find four groups of four that have something in common.</p>}
            <motion.div key={shake} className="grid grid-cols-4 gap-2" animate={shake ? { x: [0, -8, 8, -5, 5, 0] } : undefined} transition={{ duration: 0.35 }}>
              {words.map(w => (
                <button key={w} type="button" onClick={() => toggle(w)} aria-pressed={picked.includes(w)}
                  className={`min-w-0 h-[4.5rem] md:h-24 rounded-xl px-1 font-black leading-tight active:scale-95 transition-colors ${picked.includes(w) ? 'bg-game-gold text-game-bg' : 'bg-white/15 text-white'}`}
                  style={{ fontSize: `clamp(${sizeFor(w)}px, ${sizeFor(w) * 0.17}vw, ${sizeFor(w) * 1.4}px)` }}>{w}</button>
              ))}
            </motion.div>
            <p role="status" className="min-h-[1.5rem] text-center text-amber-200 text-sm font-semibold">{message}</p>
            <div className="flex items-center justify-center gap-2 text-white/60 text-sm" aria-label={`${left} mistakes left`}>
              Mistakes left {Array.from({ length: MAX_MISTAKES }, (_, i) => <span key={i} className={`w-3.5 h-3.5 rounded-full ${i < left ? 'bg-white/70' : 'bg-white/10'}`} />)}
            </div>
            <div className="flex gap-2 mt-1">
              <Button variant="ghost" className="flex-1 !px-2" onClick={() => setOrder(shuffle(words))}><Shuffle size={16} /> Shuffle</Button>
              <Button variant="ghost" className="flex-1 !px-2" onClick={() => setPicked([])} disabled={!picked.length}>Clear</Button>
              <Button variant="gold" className="flex-1 !px-2" onClick={submit} disabled={picked.length !== 4}>Guess</Button>
            </div>
          </>
        )}
        {over && (
          <div className="card-panel !p-5 text-center mt-2">
            <h2 className="text-xl font-bold text-game-gold">{over === 'lost' ? 'So close! Here\'s how they went.' : mistakesIn(game) ? 'You got it!' : 'Perfect! Not one mistake.'}</h2>
            <p className="whitespace-pre-line text-xl leading-tight my-3">{squaresFor(game)}</p>
            {game.kind === 'daily' && (
              <div className="mb-4">
                <div className="text-white/50 text-xs font-semibold uppercase tracking-wide mb-2">How the family did today</div>
                {family.offline ? <p className="text-white/40 text-sm">You&apos;re offline: the family&apos;s results will show when you&apos;re back online.</p>
                  : rows.length ? <div className="max-h-[25vh] overflow-y-auto"><FamilyTimes rows={rows} show={f => describeScore(f.score)} /></div>
                    : <p className="text-white/40 text-sm">Loading…</p>}
              </div>
            )}
            {shared && <p className="text-white/60 text-sm mb-2">{shared}</p>}
            <div className="flex gap-3">
              <Button variant="ghost" className="flex-1 !px-2" onClick={() => setJoke(true)}>Dad joke</Button>
              {game.kind !== 'made' && <Button variant="ghost" className="flex-1 !px-2" onClick={share}>Share</Button>}
              <Button variant="gold" className="flex-1 !px-2" onClick={onExtra}>Another</Button>
            </div>
          </div>
        )}
        <div className="flex justify-center gap-4 text-sm">
          {game.kind !== 'daily' && <button onClick={onDaily} className="text-white/60 underline min-h-[44px]">Today&apos;s puzzle</button>}
          <button onClick={onMake} className="text-white/60 underline min-h-[44px]">Make your own</button>
        </div>
      </div>
      <DadJokeModal isOpen={joke} onClose={() => setJoke(false)} />
    </div>
  );
}

/** Write a puzzle of your own. What you've typed is kept on this device. */
function Maker({ draftKey, onBack, onPlay }) {
  const [draft, setDraft] = useState(() => store.get(draftKey, EMPTY));
  const [message, setMessage] = useState('');
  useEffect(() => { store.set(draftKey, draft); }, [draft, draftKey]);
  const problem = draftProblem(draft);
  const edit = (n, change) => { setMessage(''); setDraft(d => d.map((g, i) => (i === n ? { ...g, ...change } : g))); };
  const send = async () => {
    const url = `${window.location.origin}/games/groups?puzzle=${encodePuzzle(tidy(draft))}`;
    const how = await shareInvite({ title: 'Word Groups', text: 'I made you a Word Groups puzzle!', url });
    setMessage({ copied: 'Link copied: paste it into a message.', shared: 'Sent!', failed: 'That couldn\'t be shared here.' }[how] ?? '');
  };
  const box = 'min-w-0 w-full rounded-lg px-3 min-h-[44px] text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-white';
  return (
    <div className="min-h-screen bg-gradient-to-b from-game-bg to-slate-900 p-3">
      <div className="max-w-xl mx-auto flex flex-col gap-3">
        <div className="flex items-center gap-1">
          <button onClick={onBack} className={BACK} aria-label="Back to the game"><ArrowLeft size={20} /></button>
          <h1 className="text-game-gold font-bold text-lg">Make your own Word Groups</h1>
        </div>
        <p className="text-white/60 text-sm">Pets, vacations, things Grandpa says… Start with the easiest group. It&apos;s more fun if a word looks as if it could go in two, as long as there&apos;s only one way to sort them all.</p>
        {draft.map((g, n) => (
          <div key={n} className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: COLORS[n] }}>
            <input className={`${box} bg-white font-bold`} value={g.name} maxLength={MAX_NAME} placeholder="What they have in common" aria-label={`Group ${n + 1}: what they have in common`} onChange={e => edit(n, { name: e.target.value })} />
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {g.words.map((w, i) => (
                <input key={i} className={`${box} bg-white/80 uppercase placeholder:normal-case`} value={w} maxLength={MAX_WORD} placeholder={`Word ${i + 1}`} aria-label={`Group ${n + 1}, word ${i + 1}`}
                  onChange={e => edit(n, { words: g.words.map((x, k) => (k === i ? e.target.value : x)) })} />
              ))}
            </div>
          </div>
        ))}
        <p role="status" className="text-center text-sm text-amber-200 min-h-[1.25rem]">{message || problem}</p>
        <div className="flex gap-3">
          <Button variant="ghost" className="flex-1 !px-2" onClick={() => setDraft(EMPTY)}>Clear</Button>
          <Button variant="ghost" className="flex-1 !px-2" onClick={() => onPlay(tidy(draft))} disabled={!!problem}>Try it</Button>
          <Button variant="gold" className="flex-1 !px-2" onClick={send} disabled={!!problem}>Send link</Button>
        </div>
      </div>
    </div>
  );
}
