/**
 * The leaderboard for two playing Draw and Guess as a team: each pair's best at
 * one length of game and kind of words.
 */
import { useEffect, useState } from 'react';
import api from '../../utils/api';
import { getSocket } from '../../utils/socket';
import { LEVELS, MINUTES_CHOICES, raceKind } from './drawEngine';

const MEDALS = ['🥇', '🥈', '🥉'];
const capital = s => s[0].toUpperCase() + s.slice(1);

/** @param team the user ids of the two playing now, if any (their row is picked out) */
export function TeamBoard({ words, minutes, team, score }) {
  const kind = raceKind(words, minutes);
  const [found, setFound] = useState(null);               // { kind, rows | failed }
  useEffect(() => {
    let live = true;
    const load = () => api.get(`/scores/teams/drawguess?difficulty=${kind}`)
      .then(({ data }) => { if (live) setFound({ kind, rows: data }); })
      .catch(() => { if (live) setFound({ kind, failed: true }); });
    load();
    // (The result of the game that's just finished may take a moment to be saved)
    const socket = getSocket();
    socket.on('mp:scored', load);
    return () => { live = false; socket.off('mp:scored', load); };
  }, [kind]);

  const now = found?.kind === kind ? found : null;
  const ours = row => (team ? team.length === row.ids.length && team.every(id => row.ids.includes(id)) : row.you);
  const mine = now?.rows?.find(ours);
  return (
    <section className="w-full">
      <h3 className="text-white font-bold text-center">🏆 Best teams</h3>
      <p className="text-white/50 text-xs text-center mb-2">{capital(words)} words, {minutes} minutes</p>
      {team && score > 0 && mine?.score === score && <p className="text-green-300 font-semibold text-center text-sm mb-2">That&apos;s your best together! 🎉</p>}
      {!now ? <p className="text-white/50 text-sm text-center">Loading…</p>
        : now.failed ? <p className="text-white/50 text-sm text-center">Couldn&apos;t get the leaderboard just now.</p>
          : !now.rows.length ? <p className="text-white/50 text-sm text-center">Nobody yet. Be the first!</p> : (
            <ol className="flex flex-col gap-1">
              {now.rows.map((row, i) => (
                <li key={row.ids.join('+')} className={`flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm ${ours(row) ? 'bg-game-gold/20 text-white' : 'bg-white/5 text-white/80'}`}>
                  <span className="w-6 text-center">{MEDALS[i] ?? `${i + 1}.`}</span>
                  <span className="flex-1 min-w-0 truncate text-left font-semibold">{row.names.join(' & ')}</span>
                  <b className="text-game-gold tabular-nums">{row.score}</b>
                </li>
              ))}
            </ol>
          )}
    </section>
  );
}

/** The same, choosing which leaderboard to look at. */
export function TeamBoards() {
  const [words, setWords] = useState('easy');
  const [minutes, setMinutes] = useState(3);
  const pick = (on, onClick, text) => (
    <button key={text} type="button" onClick={onClick} aria-pressed={on}
      className={`rounded-lg px-3 min-h-[40px] text-sm ${on ? 'bg-game-gold text-game-bg font-bold' : 'bg-white/10 text-white'}`}>{text}</button>
  );
  return (
    <div className="card-panel flex flex-col gap-3">
      <TeamBoard words={words} minutes={minutes} />
      <div className="flex flex-wrap justify-center gap-1">{LEVELS.map(l => pick(words === l, () => setWords(l), capital(l)))}</div>
      <div className="flex flex-wrap justify-center gap-1">{MINUTES_CHOICES.map(m => pick(minutes === m, () => setMinutes(m), `${m} min`))}</div>
    </div>
  );
}
