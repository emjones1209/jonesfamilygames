/**
 * TriviaNightTable — the Trivia Night screen, drawn from a game view (see
 * triviaNightEngine.js) turned round so the player looking at it is seat 0.
 */
import { ArrowLeft } from 'lucide-react';
import { Button } from '../../components/Button';
import { Countdown } from '../../components/Countdown';
import { RulesButton } from '../../components/RulesButton';
import { STREAK, FIRST_BONUS } from './triviaNightEngine';

const CATEGORY = { bible: '✝️ Bible', history: '📜 History', geography: '🌍 Geography' };
const LEVEL = { easy: 'bg-green-600/40 text-green-200', medium: 'bg-amber-600/40 text-amber-200', hard: 'bg-red-700/50 text-red-200' };

export function TriviaNightTable({ view: v, names, clock, onAction, onExit, error, reactions = {}, overlay, gameOverActions }) {
  const seats = names.slice(0, v.players).map((_, i) => i);
  const over = v.phase === 'gameOver', shown = v.phase === 'reveal';
  const mine = v.answers[0];
  const ranked = [...seats].sort((a, b) => v.scores[b] - v.scores[a]);
  const waiting = seats.filter(i => !v.answered[i]);

  const says = shown
    ? (mine == null ? '⏰ Out of time!' : mine === v.question.right
      ? `✅ Right! +${v.gains[0]}${v.first === 0 ? ` (first: +${FIRST_BONUS})` : ''}${v.streaks[0] >= STREAK ? ` 🔥 ${v.streaks[0]} in a row` : ''}` : '❌ Not this time.')
    : mine != null ? `Waiting for ${waiting.length > 2 ? `${waiting.length} others` : waiting.map(i => names[i]).join(' and ')}…` : 'What\'s your answer?';

  return (
    <div className="min-h-screen bg-gradient-to-br from-game-bg to-fuchsia-950 p-3 flex flex-col items-center gap-3 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games"><ArrowLeft size={20} /></button>
          <RulesButton game="trivianight" title="Trivia Night" />
        </div>
        <div className="text-white/80 text-sm font-semibold">🎤 Trivia Night</div>
        <div className="text-white/60 text-xs">{over ? 'Finished' : `Question ${v.n + 1} of ${v.total}`}</div>
      </header>

      {over ? (
        <div className="card-panel w-full max-w-md text-center">
          <div className="text-5xl mb-2">{v.winners.includes(0) ? '🏆' : '👏'}</div>
          <h2 className="text-2xl font-bold text-game-gold mb-3">
            {v.winners.length > 1 ? `It's a tie: ${v.winners.map(i => names[i]).join(' & ')}!` : `${names[v.winners[0]]} ${v.winners[0] === 0 ? 'win' : 'wins'}!`}
          </h2>
          <ol className="flex flex-col gap-1.5 mb-5">
            {ranked.map((i, place) => (
              <li key={i} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${i === 0 ? 'bg-game-gold/20' : 'bg-white/5'}`}>
                <span className="w-6">{['🥇', '🥈', '🥉'][place] ?? `${place + 1}.`}</span>
                <span className="flex-1 text-left text-white font-semibold truncate">{names[i]}</span>
                <span className="text-white/50 text-xs">{v.right[i]}/{v.total} right</span>
                <b className="text-game-gold tabular-nums">{v.scores[i]}</b>
              </li>
            ))}
          </ol>
          {gameOverActions}
        </div>
      ) : (
        <div className="w-full max-w-2xl flex-1 flex flex-col gap-3 justify-center">
          <Countdown clock={shown ? null : clock} />
          <div className="card-panel !p-5">
            <div className="flex justify-between mb-3 text-xs font-bold">
              <span className="text-white/60">{CATEGORY[v.question.category]}</span>
              <span className={`rounded-full px-2 py-0.5 capitalize ${LEVEL[v.question.difficulty]}`}>{v.question.difficulty}</span>
            </div>
            <p className="text-white text-xl font-medium leading-relaxed text-center">{v.question.question}</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {v.question.choices.map((text, i) => {
              const right = shown && i === v.question.right, picked = mine === i;
              const look = right ? 'border-primary-500 bg-primary-600/40' : shown && picked ? 'border-game-red bg-game-red/25'
                : picked ? 'border-game-gold bg-game-gold/25' : shown || mine != null ? 'border-white/10 bg-white/5 opacity-60' : 'border-white/20 bg-white/10 active:scale-[0.98]';
              const who = shown ? seats.filter(s => v.answers[s] === i) : [];
              return (
                <button key={i} type="button" disabled={shown || mine != null} onClick={() => onAction({ type: 'answer', choice: i })}
                  className={`min-h-[64px] rounded-2xl border-2 px-4 py-3 text-left text-white font-medium ${look}`}>
                  <span className="text-white/40 mr-2">{'ABCD'[i]}.</span>{text}{right && ' ✅'}
                  {who.length > 0 && <span className="block text-xs text-white/70 mt-1">{who.map(s => names[s]).join(', ')}</span>}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-center gap-4 min-h-[56px]">
            <p className={`font-semibold text-center ${error ? 'text-red-300' : 'text-white'}`}>{error || says}</p>
            {shown && <Button variant="gold" onClick={() => onAction({ type: 'next' })}>{v.n + 1 < v.total ? 'Next' : 'Results'}</Button>}
          </div>
        </div>
      )}

      {!over && (
        <div className="flex flex-wrap justify-center gap-2 max-w-3xl pb-16">
          {ranked.map(i => (
            <div key={i} className={`rounded-full px-3 py-1.5 text-sm flex items-center gap-1.5 ${i === 0 ? 'bg-game-gold/25 text-white' : 'bg-white/10 text-white/80'}`}>
              <span aria-hidden>{shown ? (v.answers[i] === v.question.right ? '✅' : '❌') : v.answered[i] ? '✋' : '🤔'}</span>
              {names[i]} <b className="tabular-nums">{v.scores[i]}</b>{shown && v.gains[i] > 0 && <span className="text-green-300">+{v.gains[i]}</span>}
              {reactions[i] && <span>{reactions[i]}</span>}
            </div>
          ))}
        </div>
      )}
      {overlay}
    </div>
  );
}
