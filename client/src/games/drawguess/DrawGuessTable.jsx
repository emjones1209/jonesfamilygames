/**
 * DrawGuessTable — the Draw and Guess screen, drawn from a game view (see
 * drawEngine.js) turned round so the player looking at it is seat 0. The
 * drawing itself is looked after by DrawBoard.
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '../../components/Button';
import { Countdown } from '../../components/Countdown';
import { RulesButton } from '../../components/RulesButton';
import { DrawBoard } from './DrawBoard';
import { MAX_GUESS } from './drawEngine';

/** The room there is to draw in, less the on-screen keyboard while it's up. */
function useRoom() {
  const read = () => ({ w: window.innerWidth, h: window.visualViewport?.height ?? window.innerHeight });
  const [room, setRoom] = useState(read);
  useEffect(() => {
    const update = () => setRoom(read());
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => { window.removeEventListener('resize', update); window.visualViewport?.removeEventListener('resize', update); };
  }, []);
  return room;
}

export function DrawGuessTable({ view: v, names, clock, absent = [], onAction, onExit, error, reactions = {}, overlay, gameOverActions }) {
  const [text, setText] = useState('');
  const chatEnd = useRef(null);
  const room = useRoom();
  const wide = room.w >= 900;
  const seats = names.slice(0, v.players).map((_, i) => i);
  const artist = v.drawer === 0, drawing = artist && v.phase === 'draw';
  const gotIt = v.guessed[0] != null;
  const over = v.phase === 'gameOver';
  const who = artist ? 'You' : names[v.drawer];
  const ranked = [...seats].sort((a, b) => v.scores[b] - v.scores[a]);
  const width = Math.round(Math.max(220, Math.min(room.w - (wide ? 330 : 16), (room.h - (drawing ? 265 : 215)) * (4 / 3), 900)));

  useEffect(() => { chatEnd.current?.scrollTo({ top: chatEnd.current.scrollHeight }); }, [v.chat.length]);

  const guess = e => {
    e.preventDefault();
    if (!text.trim()) return;
    onAction({ type: 'guess', text: text.trim() });
    setText('');
  };

  const latest = [...v.chat].reverse().find(c => c.seat === 0);
  let headline;
  if (v.phase === 'choose') headline = artist ? 'Pick a word to draw:' : `${who} is choosing a word…`;
  else if (v.phase === 'reveal') headline = <>It was <b className="text-game-gold uppercase">{v.word}</b>{v.reason === 'all' ? '. Everyone got it! 🎉' : v.reason === 'skipped' ? ' (skipped)' : ''}</>;
  else if (artist) headline = <>Draw <b className="text-game-gold uppercase">{v.word}</b></>;
  else if (gotIt) headline = <>You got it: <b className="text-green-300 uppercase">{v.word}</b></>;
  else headline = `${who} is drawing. What is it?`;

  const scores = (
    <div className="flex flex-wrap justify-center gap-1.5">
      {ranked.map(i => (
        <div key={i} className={`rounded-full px-3 py-1 text-sm flex items-center gap-1.5 ${v.guessed[i] != null && v.phase === 'draw' ? 'bg-green-600/40 text-white' : i === 0 ? 'bg-game-gold/25 text-white' : 'bg-white/10 text-white/80'} ${absent[i] ? 'opacity-50' : ''}`}>
          {i === v.drawer && !over && '✏️ '}{names[i]} <b className="tabular-nums">{v.scores[i]}</b>
          {v.phase === 'reveal' && v.gains[i] > 0 && <span className="text-green-300">+{v.gains[i]}</span>}
          {reactions[i] && <span>{reactions[i]}</span>}
        </div>
      ))}
    </div>
  );

  const chat = (
    <div ref={chatEnd} className={`w-full rounded-2xl bg-black/25 p-3 text-sm overflow-y-auto flex flex-col gap-1 ${wide ? 'h-[45vh]' : 'h-28'}`}>
      {!v.chat.length && <p className="text-white/40 text-center">Guesses show up here.</p>}
      {v.chat.map((c, i) => (c.got
        ? <p key={i} className="text-green-300 font-semibold">✅ {names[c.seat]} got it!</p>
        : <p key={i} className="text-white/80"><b className="text-white/50">{names[c.seat]}:</b> {c.text}{c.close && <span className="text-amber-300 font-semibold"> (so close!)</span>}</p>))}
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-game-bg to-orange-950 p-2 flex flex-col items-center gap-2 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games"><ArrowLeft size={20} /></button>
          <RulesButton game="drawguess" title="Draw and Guess" />
        </div>
        <div className="text-white/80 text-sm font-semibold">🎨 Draw and Guess</div>
        <div className="text-white/60 text-xs">{over ? 'Finished' : `Drawing ${v.n + 1} of ${v.total}`}</div>
      </header>

      {over ? (
        <div className="card-panel w-full max-w-md text-center my-auto">
          <div className="text-5xl mb-2">{v.winners.includes(0) ? '🏆' : '👏'}</div>
          <h2 className="text-2xl font-bold text-game-gold mb-3">
            {v.winners.length > 1 ? `It's a tie: ${v.winners.map(i => names[i]).join(' & ')}!` : `${names[v.winners[0]]} ${v.winners[0] === 0 ? 'win' : 'wins'}!`}
          </h2>
          <ol className="flex flex-col gap-1.5 mb-5">
            {ranked.map((i, place) => (
              <li key={i} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${i === 0 ? 'bg-game-gold/20' : 'bg-white/5'}`}>
                <span className="w-6">{['🥇', '🥈', '🥉'][place] ?? `${place + 1}.`}</span>
                <span className="flex-1 text-left text-white font-semibold truncate">{names[i]}</span>
                <b className="text-game-gold tabular-nums">{v.scores[i]}</b>
              </li>
            ))}
          </ol>
          {gameOverActions}
        </div>
      ) : (
        <div className={`flex-1 w-full flex justify-center gap-4 ${wide ? 'flex-row items-start' : 'flex-col items-center'}`}>
          <div className="flex flex-col items-center gap-2" style={{ width }}>
            <p className="text-white text-lg text-center leading-tight">{headline}</p>
            {v.phase === 'draw' && !artist && !gotIt && (
              <p className="font-mono font-bold text-2xl text-white tracking-[0.25em] leading-none text-center" aria-label={`${v.pattern.filter(c => c !== ' ').length} letters`}>
                {v.pattern.map((c, i) => (c === ' ' ? <span key={i}>&nbsp;&nbsp;</span> : <span key={i}>{c}</span>))}
              </p>
            )}
            <Countdown clock={v.phase === 'reveal' ? null : clock} className="w-full" />
            {v.phase === 'choose' ? (
              <div className="w-full rounded-2xl bg-white/5 flex flex-col items-center justify-center gap-3 p-5" style={{ minHeight: Math.round(width * 0.6) }}>
                {artist
                  ? v.options.map((w, i) => <Button key={w} variant="gold" className="w-full max-w-xs text-xl capitalize" onClick={() => onAction({ type: 'choose', choice: i })}>{w}</Button>)
                  : <span className="text-6xl animate-pulse">🤔</span>}
              </div>
            ) : <DrawBoard inkKey={v.ink} drawing={drawing} width={width} />}
          </div>

          <div className={`flex flex-col gap-2 ${wide ? 'w-[300px] pt-8' : ''} pb-20`} style={wide ? undefined : { width }}>
            {v.phase === 'draw' && !artist && !gotIt && (
              <form onSubmit={guess} className="flex gap-2">
                <input value={text} onChange={e => setText(e.target.value)} maxLength={MAX_GUESS} placeholder="Type your guess" aria-label="Your guess"
                  autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="send"
                  className="flex-1 min-w-0 rounded-xl bg-white text-slate-900 text-lg font-semibold px-4 min-h-[48px] select-text" />
                <Button variant="gold" type="submit" className="!px-4" disabled={!text.trim()} onMouseDown={e => e.preventDefault()}>Guess</Button>
              </form>
            )}
            {(error || (v.phase === 'draw' && !gotIt && latest?.close)) && (
              <p className={`text-center text-sm font-semibold ${error ? 'text-red-300' : 'text-amber-300'}`}>{error || 'So close! Check the spelling.'}</p>
            )}
            {v.phase === 'reveal' && <Button variant="gold" onClick={() => onAction({ type: 'next' })}>{v.n + 1 < v.total ? 'Next drawing' : 'Results'}</Button>}
            {v.phase !== 'reveal' && (artist || absent[v.drawer]) && (
              <Button variant="ghost" className="!min-h-[44px] text-sm" onClick={() => onAction({ type: 'skip' })}>{artist ? 'Skip my turn' : `${who} has gone: skip their turn`}</Button>
            )}
            {chat}
            {scores}
          </div>
        </div>
      )}
      {overlay}
    </div>
  );
}
