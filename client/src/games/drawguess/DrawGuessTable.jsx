/**
 * DrawGuessTable — the Draw and Guess screen, drawn from a game view (see
 * drawEngine.js) turned round so the player looking at it is seat 0. The
 * drawing itself is looked after by DrawBoard.
 *
 * While you're guessing, the screen is exactly as big as what can be seen above
 * the on-screen keyboard, and the picture shrinks to fit, so that on a phone the
 * picture, the clock, the letters and your guess are all there as you type.
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '../../components/Button';
import { Countdown } from '../../components/Countdown';
import { RulesButton } from '../../components/RulesButton';
import { DrawBoard } from './DrawBoard';
import { PictureRecap } from './PictureRecap';
import { TeamBoard } from './TeamBoard';
import { MAX_GUESS, gotCount } from './drawEngine';
import { SHAPE } from './ink';

const KEYBOARD_PX = 120;          // the screen losing more than this while typing means a keyboard is up

/**
 * The part of the screen that can be seen: its size, and how far down the page it
 * is (`top`: iPhones slide the page up to make room for the keyboard). `full` is
 * the most height there's been at this width: with the keyboard away.
 */
function useRoom() {
  const read = before => {
    const vv = window.visualViewport;
    const w = window.innerWidth, h = Math.round(vv?.height ?? window.innerHeight);
    return { w, h, top: Math.round(vv?.offsetTop ?? 0), full: before?.w === w ? Math.max(before.full, h) : Math.max(h, window.innerHeight) };
  };
  const [room, setRoom] = useState(() => read());
  useEffect(() => {
    const update = () => setRoom(before => {
      const now = read(before);
      return Object.keys(now).every(k => now[k] === before[k]) ? before : now;
    });
    const vv = window.visualViewport;
    window.addEventListener('resize', update);
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
    };
  }, []);
  return room;
}

/** The size of an element, as it changes: [ref, { w, h }]. */
function useSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const watch = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, size];
}

export function DrawGuessTable(props) {
  const { view: v, names, overlay, onExit } = props;
  const over = v.phase === 'gameOver';
  const got = gotCount(v);
  const progress = over ? 'Finished' : v.race ? `Got ${got}` : `Drawing ${v.n + 1} of ${v.total}`;
  const header = (
    <header className="self-stretch flex-none flex items-center justify-between gap-2">
      <div className="flex items-center gap-1">
        <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games"><ArrowLeft size={20} /></button>
        <RulesButton game="drawguess" title="Draw and Guess" />
      </div>
      <div className="text-white/80 text-sm font-semibold">🎨 Draw and Guess</div>
      <div className="text-white/60 text-xs">{progress}</div>
    </header>
  );
  if (!over && v.phase !== 'ready') return <Playing {...props} header={header} got={got} />;
  return (
    <div className="min-h-screen bg-gradient-to-br from-game-bg to-orange-950 p-2 flex flex-col items-center gap-2 select-none">
      {header}
      {over ? <Results {...props} got={got} /> : (
        <div className="card-panel w-full max-w-md text-center my-auto flex flex-col gap-4">
          <div>
            <div className="text-5xl mb-2">🤝</div>
            <h2 className="text-2xl font-bold text-game-gold">You and {names[1]} are a team!</h2>
            <p className="text-white/80 mt-2">You have {v.minutes} minutes to get as many pictures as you can. One draws, the other guesses, then swap. {v.drawer === 0 ? 'You draw' : `${names[1]} draws`} first.</p>
          </div>
          <Button variant="gold" className="text-lg" onClick={() => props.onAction({ type: 'go' })}>Start the clock</Button>
          <TeamBoard words={v.level} minutes={v.minutes} team={props.userIds} />
        </div>
      )}
      {overlay}
    </div>
  );
}

/** The end of the game: who won (or how the team did), and everyone's pictures. */
function Results({ view: v, names, userIds, got, gameOverActions }) {
  const ranked = v.scores.map((_, i) => i).sort((a, b) => v.scores[b] - v.scores[a]);
  return (
    <div className="card-panel w-full max-w-xl text-center my-auto flex flex-col gap-5 mb-24">
      {v.race ? (
        <div>
          <div className="text-5xl mb-2">{got ? '🎉' : '👏'}</div>
          <h2 className="text-2xl font-bold text-game-gold">You two got {got} {got === 1 ? 'picture' : 'pictures'}!</h2>
          <p className="text-white/60 text-sm mt-1">in {v.minutes} minutes</p>
        </div>
      ) : (
        <div>
          <div className="text-5xl mb-2">{v.winners.includes(0) ? '🏆' : '👏'}</div>
          <h2 className="text-2xl font-bold text-game-gold mb-3">
            {v.winners.length > 1 ? `It's a tie: ${v.winners.map(i => names[i]).join(' & ')}!` : `${names[v.winners[0]]} ${v.winners[0] === 0 ? 'win' : 'wins'}!`}
          </h2>
          <ol className="flex flex-col gap-1.5">
            {ranked.map((i, place) => (
              <li key={i} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${i === 0 ? 'bg-game-gold/20' : 'bg-white/5'}`}>
                <span className="w-6">{['🥇', '🥈', '🥉'][place] ?? `${place + 1}.`}</span>
                <span className="flex-1 text-left text-white font-semibold truncate">{names[i]}</span>
                <b className="text-game-gold tabular-nums">{v.scores[i]}</b>
              </li>
            ))}
          </ol>
        </div>
      )}
      {gameOverActions}
      {v.race && <TeamBoard words={v.level} minutes={v.minutes} team={userIds} score={got} />}
      <PictureRecap history={v.history} names={names} />
    </div>
  );
}

function Playing({ view: v, names, clock, absent = [], onAction, error, reactions = {}, overlay, header, got }) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const chatEnd = useRef(null);
  const room = useRoom();
  const [paper, paperSize] = useSize();
  const artist = v.drawer === 0, drawing = artist && v.phase === 'draw';
  const gotIt = v.guessed[0] != null;
  const guessing = v.phase === 'draw' && !artist && !gotIt;
  const typing = guessing && focused && room.h < room.full - KEYBOARD_PX;
  // Side by side on an iPad on its side, or (guessing) a phone on its side
  const row = room.w >= 900 || (guessing && room.w > room.full * 1.2);
  const who = artist ? 'You' : names[v.drawer];
  const ranked = v.scores.map((_, i) => i).sort((a, b) => v.scores[b] - v.scores[a]);
  const roomy = Math.max(220, Math.min(room.w - (row ? 330 : 16), (room.h - (drawing ? 265 : 215)) * SHAPE, 900));
  // Guessing: as big as fits in the space that's left for it
  const width = Math.round(guessing ? Math.max(80, Math.min(paperSize.w, paperSize.h * SHAPE, 900)) : roomy);

  useEffect(() => { chatEnd.current?.scrollTo({ top: chatEnd.current.scrollHeight }); }, [v.chat.length, typing]);

  const guess = e => {
    e.preventDefault();
    if (!text.trim()) return;
    onAction({ type: 'guess', text: text.trim() });
    setText('');
  };
  const skip = () => { setText(''); onAction({ type: 'skip', n: v.n }); };
  const keepKeyboard = e => e.preventDefault();         // (tapping a button would put the keyboard away)

  const latest = [...v.chat].reverse().find(c => c.seat === 0);
  const last = v.race && v.phase === 'choose' ? v.history.at(-1) : null;
  let headline;
  if (v.phase === 'choose') headline = artist ? 'Pick a word to draw:' : `${who} is choosing a word…`;
  else if (v.phase === 'reveal') headline = <>It was <b className="text-game-gold uppercase">{v.word}</b>{v.reason === 'all' ? '. Everyone got it! 🎉' : v.reason === 'skipped' ? ' (skipped)' : ''}</>;
  else if (artist) headline = <>Draw <b className="text-game-gold uppercase">{v.word}</b></>;
  else if (gotIt) headline = <>You got it: <b className="text-green-300 uppercase">{v.word}</b></>;
  else headline = `${who} is drawing. What is it?`;

  const scores = v.race ? (
    <div className="flex flex-wrap justify-center items-center gap-1.5 text-sm">
      <span className="rounded-full bg-game-gold/25 text-white px-3 py-1">🖼️ Got <b className="tabular-nums">{got}</b></span>
      {names.map((name, i) => reactions[i] && <span key={i} className="rounded-full bg-white/10 text-white/80 px-3 py-1">{name} {reactions[i]}</span>)}
    </div>
  ) : (
    <div className="flex flex-wrap justify-center gap-1.5">
      {ranked.map(i => (
        <div key={i} className={`rounded-full px-3 py-1 text-sm flex items-center gap-1.5 ${v.guessed[i] != null && v.phase === 'draw' ? 'bg-green-600/40 text-white' : i === 0 ? 'bg-game-gold/25 text-white' : 'bg-white/10 text-white/80'} ${absent[i] ? 'opacity-50' : ''}`}>
          {i === v.drawer && '✏️ '}{names[i]} <b className="tabular-nums">{v.scores[i]}</b>
          {v.phase === 'reveal' && v.gains[i] > 0 && <span className="text-green-300">+{v.gains[i]}</span>}
          {reactions[i] && <span>{reactions[i]}</span>}
        </div>
      ))}
    </div>
  );

  const info = (
    <div className="flex-none w-full flex flex-col items-center gap-1.5">
      {last && <p className={`text-center font-semibold ${last.by.length ? 'text-green-300' : 'text-white/60'}`}>{last.by.length ? '✅' : 'Passed:'} <span className="uppercase">{last.word}</span></p>}
      {!typing && <p className="text-white text-lg text-center leading-tight">{headline}</p>}
      {guessing && (
        <p className={`font-mono font-bold text-white leading-none text-center ${row && room.w < 900 ? 'text-lg tracking-[0.15em]' : 'text-2xl tracking-[0.25em]'}`} aria-label={`${v.pattern.filter(c => c !== ' ').length} letters`}>
          {v.pattern.map((c, i) => (c === ' ' ? <span key={i}>&nbsp;&nbsp;</span> : <span key={i}>{c}</span>))}
        </p>
      )}
      <Countdown clock={v.phase === 'reveal' ? null : clock} className="w-full" />
    </div>
  );

  // (While typing there's only room for the newest guesses: two lines, or none on a phone on its side)
  const chatHeight = typing ? (row ? 'flex-1 min-h-0' : 'h-12 flex-none') : guessing ? 'flex-1 min-h-[4rem]' : row ? 'h-[45vh]' : 'h-28';
  const chat = (
    <div ref={chatEnd} className={`w-full rounded-2xl bg-black/25 text-sm overflow-y-auto flex flex-col ${typing ? 'px-3 py-1' : 'p-3 gap-1'} ${chatHeight}`}>
      {!v.chat.length && <p className="text-white/40 text-center">Guesses show up here.</p>}
      {v.chat.map((c, i) => (c.got
        ? <p key={i} className="text-green-300 font-semibold">✅ {names[c.seat]} got it!</p>
        : <p key={i} className="text-white/80"><b className="text-white/50">{names[c.seat]}:</b> {c.text}{c.close && <span className="text-amber-300 font-semibold"> (so close!)</span>}</p>))}
    </div>
  );

  // Guessing: fixed to exactly the part of the screen that can be seen, wherever the keyboard has put it
  const fitted = guessing ? {
    position: 'fixed', left: 'var(--safe-left)', right: 'var(--safe-right)',
    top: `calc(var(--safe-top) + ${room.top}px)`,
    height: `calc(${room.h}px - var(--safe-top) - ${typing ? '0px' : 'var(--safe-bottom)'})`,
  } : undefined;
  const infoOnRight = guessing && row;
  const side = row ? (room.w >= 900 ? 300 : Math.round(room.w * 0.42)) : undefined;

  return (
    <div className={`${guessing ? 'overflow-hidden' : 'min-h-screen'} bg-gradient-to-br from-game-bg to-orange-950 p-2 flex flex-col items-center gap-2 select-none`} style={fitted}>
      {!typing && header}
      <div className={`flex-1 min-h-0 w-full flex justify-center ${row ? 'flex-row items-start gap-4' : 'flex-col items-center justify-start gap-2'}`}>
        <div className={`flex flex-col items-center gap-2 ${guessing ? `min-h-0 ${row ? 'flex-1 min-w-0 self-stretch' : 'w-full'}` : ''}`} style={guessing ? undefined : { width: roomy }}>
          {!infoOnRight && info}
          {v.phase === 'choose' ? (
            <div className="w-full rounded-2xl bg-white/5 flex flex-col items-center justify-center gap-3 p-5" style={{ minHeight: Math.round(width * 0.6) }}>
              {artist
                ? v.options.map((w, i) => <Button key={w} variant="gold" className="w-full max-w-xs text-xl capitalize" onClick={() => onAction({ type: 'choose', choice: i })}>{w}</Button>)
                : <span className="text-6xl animate-pulse">🤔</span>}
            </div>
          ) : null}
          {/* The space for the picture. Guessing, it's as tall as the picture would like, and gives way to everything else */}
          <div ref={paper} className={`w-full flex justify-center ${guessing ? 'min-h-0 overflow-hidden' : ''} ${v.phase === 'choose' ? 'hidden' : ''}`}
            style={guessing ? { flex: row ? '1 1 0px' : `0 1 ${Math.round(Math.min(room.w - 16, 900) / SHAPE)}px` } : undefined}>
            {v.phase !== 'choose' && <DrawBoard inkKey={v.ink} drawing={drawing} width={width} />}
          </div>
        </div>

        <div className={`flex flex-col gap-2 ${row ? 'flex-none' : 'w-full'} ${guessing ? `min-h-0 ${row ? 'self-stretch' : 'flex-[1_0_auto]'} ${typing ? '' : 'pb-16'}` : `pb-20 ${row ? 'pt-8' : ''}`}`}
          style={row ? { width: side } : guessing ? undefined : { width: roomy }}>
          {infoOnRight && info}
          {guessing && (
            <form onSubmit={guess} className="flex-none flex gap-2">
              <input value={text} onChange={e => setText(e.target.value)} maxLength={MAX_GUESS} placeholder="Type your guess" aria-label="Your guess"
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="send"
                className="flex-1 min-w-0 rounded-xl bg-white text-slate-900 text-lg font-semibold px-4 min-h-[48px] select-text" />
              <Button variant="gold" type="submit" className="!px-4" disabled={!text.trim()} onMouseDown={keepKeyboard}>Guess</Button>
              {v.race && <Button variant="ghost" className="!px-3 text-sm" onMouseDown={keepKeyboard} onClick={skip}>Pass</Button>}
            </form>
          )}
          {(error || (guessing && latest?.close)) && (
            <p className={`flex-none text-center text-sm font-semibold ${error ? 'text-red-300' : 'text-amber-300'}`}>{error || 'So close! Check the spelling.'}</p>
          )}
          {v.phase === 'reveal' && <Button variant="gold" onClick={() => onAction({ type: 'next' })}>{v.n + 1 < v.total ? 'Next drawing' : 'Results'}</Button>}
          {v.phase !== 'reveal' && !(guessing && v.race) && (artist || absent[v.drawer]) && (
            <Button variant="ghost" className="flex-none !min-h-[44px] text-sm" onClick={skip}>{artist ? (v.race ? 'Pass' : 'Skip my turn') : `${who} has gone: skip their turn`}</Button>
          )}
          {chat}
          {!typing && scores}
        </div>
      </div>
      {overlay}
    </div>
  );
}
