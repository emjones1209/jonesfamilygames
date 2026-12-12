/**
 * WordSpiesTable — the Word Spies screen, drawn from a game view (see
 * wordSpiesEngine.js) turned round so the player looking at it is seat 0.
 * Only played at play-together tables (it's a game for people, not robots).
 *
 * Guessing takes two taps (pick a word, then Guess) so a stray finger can't
 * end the game on the trap.
 */
import { useState } from 'react';
import { ArrowLeft, Flag } from 'lucide-react';
import { Button } from '../../components/Button';
import { RulesButton } from '../../components/RulesButton';
import { clueProblem, emojiIn, guessable, teamLeft, foundCount, historyTurns, TEAMS, TEAM_EMOJI, TOTAL_TOGETHER, MAX_EMOJI } from './wordSpiesEngine';
import { EmojiPicker } from './EmojiPicker';

const BG = 'from-game-bg to-slate-900';
const SIDES = ['A', 'B'];
const SIDE_EMOJI = ['🔶', '🔷'];

// What a card looks like once turned over (a solid tile), and — still a card, with a thick
// coloured edge — when it's yet to be found and you can see the key
const LOOKS = {
  a: { solid: 'bg-amber-400 text-amber-950 border-2 border-amber-200', faint: 'bg-[#efe6d2] text-amber-800 border-[5px] border-amber-500', badge: '☀️' },
  b: { solid: 'bg-indigo-500 text-white border-2 border-indigo-200', faint: 'bg-[#efe6d2] text-indigo-800 border-[5px] border-indigo-500', badge: '🌙' },
  n: { solid: 'bg-rose-300 text-rose-950 border-2 border-rose-100', faint: 'bg-[#efe6d2] text-stone-900 border-2 border-[#fff8e8]', badge: '🚶' },
  x: { solid: 'bg-black text-white border-2 border-red-500', faint: 'bg-stone-800 text-red-100 border-[5px] border-red-600', badge: '💣' },
  g: { solid: 'bg-emerald-500 text-emerald-950 border-2 border-emerald-200', faint: 'bg-[#efe6d2] text-emerald-800 border-[5px] border-emerald-500', badge: '✓' },
};
const HIDDEN = 'bg-[#efe6d2] text-stone-900 border-2 border-[#fff8e8]';
// Together: a bystander on the other side's key, so you can't guess it any more (they still might)
const MISSED = 'bg-rose-200 text-rose-950 border-2 border-dashed border-rose-400';

// A clue as it's shown: a word in capitals; emoji as they are
const clueText = word => (/\p{L}/u.test(word) ? word.toUpperCase() : word);

const teamName = (mode, t) => (mode === 'teams' ? `${TEAM_EMOJI[t]} ${TEAMS[t]}` : `${SIDE_EMOJI[t]} Side ${SIDES[t]}`);

function describe(e, names, mode) {
  const who = names[e.seat] ?? 'Someone';
  if (e.kind === 'clue') return `${who} gave the clue ${clueText(e.word)} · ${e.count ?? '∞'}`;
  if (e.kind === 'stop') return `${who} stopped guessing.`;
  if (e.kind === 'takeClues') return `${who} took over the clues for ${teamName(mode, e.side)}.`;
  const what = {
    a: 'a ☀️ Sun word', b: 'a 🌙 Moon word', n: 'a bystander 🚶', x: 'the trap 💣', g: 'a word to find ✓',
  }[e.result];
  return `${who} guessed ${e.word.toUpperCase()}: ${what}${e.result === 'n' && mode === 'together' ? ' (on that clue giver\'s key)' : ''}.`;
}

/**
 * The clues so far, turn by turn, newest first: each clue (who gave it, for which team
 * or side) with the words guessed on it, coloured as they turned out, and how many of
 * its words have been found. `only` keeps just one team's (or side's) clues; `live`
 * marks the newest clue as the one being guessed now.
 */
function History({ log, names, mode, only = null, live = false, empty }) {
  const all = historyTurns(log);
  const newest = all.at(-1);
  const turns = all.filter(t => only == null || t.clue?.side === only).reverse();
  if (!turns.length) return <div className="w-full max-w-md card-panel !p-3 text-xs text-white/50 text-center">{empty}</div>;
  return (
    <div className="w-full max-w-md card-panel !p-3 flex flex-col gap-2 max-h-[40vh] overflow-y-auto text-left">
      {turns.map(t => {
        const now = live && t === newest;
        const left = t.clue?.count ? Math.max(0, t.clue.count - t.found) : null;
        return (
          <div key={t.n} className={`flex flex-col gap-1 ${now ? 'rounded-xl bg-game-gold/10 ring-1 ring-game-gold/50 -mx-1 px-1 py-1' : ''}`}>
            {t.clue && (
              <div className="text-xs text-white/60 flex flex-wrap items-baseline gap-x-1">
                <span className="text-white/40">{t.n}.</span>
                {only == null && <span>{teamName(mode, t.clue.side)} ·</span>}
                <span>{names[t.clue.seat] ?? 'Someone'}:</span>
                <span className="text-white font-bold text-base">{clueText(t.clue.word)}</span>
                <span className="text-white/80">· {t.clue.count ?? '∞'}</span>
                {t.clue.count ? (
                  <span className={left ? 'text-game-gold' : 'text-emerald-300'}>
                    — found {t.found} of {t.clue.count}{left ? '' : ' ✓'}
                  </span>
                ) : t.found ? <span className="text-emerald-300">— found {t.found}</span> : null}
                {now && <span className="text-game-gold font-semibold">· guessing now</span>}
              </div>
            )}
            {t.events.length > 0 && (
              <div className="flex flex-wrap gap-1 pl-4">
                {t.events.map((e, j) => (e.kind === 'guess' ? (
                  <span key={j} title={`${names[e.seat] ?? 'Someone'} guessed it`}
                    className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${LOOKS[e.result]?.solid ?? HIDDEN}`}>
                    {LOOKS[e.result]?.badge} {e.word.toUpperCase()}
                    <span className="font-normal opacity-70"> · {names[e.seat] ?? '?'}</span>
                  </span>
                ) : (
                  <span key={j} className="text-xs text-white/50 italic self-center">{describe(e, names, mode)}</span>
                )))}
              </div>
            )}
            {t.clue && !t.events.length && <div className="text-xs text-white/40 pl-4">No guesses yet…</div>}
          </div>
        );
      })}
    </div>
  );
}

/**
 * @param view     game view, the viewer as seat 0
 * @param names    each seat's name, 'You' first
 * @param absent   each seat (turned the same way): has that person gone? (lets a guesser take over the clues)
 */
export function WordSpiesTable({ view, names, onAction, onExit, error, reactions = {}, overlay, gameOverActions, absent = [] }) {
  const [picked, setPicked] = useState(null);       // the card you're about to guess
  const [word, setWord] = useState('');
  const [count, setCount] = useState(1);
  const [planning, setPlanning] = useState(false);   // emoji games: the picker is open while it's someone else's clue
  const [confirmGiveUp, setConfirmGiveUp] = useState(false);
  const [historyView, setHistoryView] = useState(null);   // 'mine' (your team's clues) or 'all'; null = not chosen yet
  const v = view;
  const teams = v.mode === 'teams';
  const emoji = v.clues === 'emoji';
  const mySide = v.side[0];
  const over = v.phase === 'gameOver';
  const amCluer = teams && v.cluers[mySide] === 0;
  const myClue = !over && v.phase === 'clue' && (teams ? amCluer && v.turn === mySide : v.turn === mySide);
  const myGuess = !over && v.phase === 'guess' && (teams ? !amCluer && v.turn === mySide : v.turn !== mySide);
  const typed = word.trim();
  const typedEmoji = emoji ? emojiIn(word) : [];
  // Emoji games: keep only the emoji from what's typed (or pasted), up to the most allowed
  const setEmoji = list => setWord(list.slice(0, MAX_EMOJI).join(''));
  const problem = typed ? clueProblem(v, typed) : null;
  // Who can plan an emoji clue ahead: anyone who'll give one later (in Teams, the clue givers), when it isn't their turn to now
  const canPlan = emoji && !over && !myClue && (!teams || amCluer);
  const seats = v.side.map((side, seat) => ({ seat, side }));

  // Emoji games: the clue box, a search and every emoji to pick from (or use your own keyboard's).
  // Used to give a clue, and to plan one while it's someone else's turn.
  const emojiPicker = <EmojiPicker value={typedEmoji} onChange={setEmoji} />;

  const send = action => { setPicked(null); onAction(action); };
  const giveClue = e => {
    e.preventDefault();
    if (!typed || problem) return;
    send({ type: 'clue', word: typed, count: teams && count === '∞' ? null : count });
    setWord('');
    setCount(1);
  };
  const tap = i => {
    if (!myGuess || !guessable(v, i)) return;
    setPicked(p => (p === i ? null : i));
  };

  // Each card: its word, what's known about it, and what your key says (if you can see one)
  const card = i => {
    const shown = v.shown[i];
    const secret = v.mine?.[i];
    const theirs = v.theirs?.[i];
    let look = HIDDEN, badge = null;
    if (shown) { look = LOOKS[shown].solid; badge = LOOKS[shown].badge; } else if (secret && (secret !== 'n' || over)) {
      look = LOOKS[secret].faint; badge = LOOKS[secret].badge;
    }
    // Together: you guess on the other side's clues, so only a bystander on THEIR key rules a word out
    // for you. One on your own key you already know about, and you can still guess that word.
    const outForMe = !teams && !shown && v.missed[1 - mySide][i];
    const outForAll = outForMe && v.missed[mySide][i];
    if (outForAll) { look = LOOKS.n.solid; badge = LOOKS.n.badge; } else if (outForMe && look === HIDDEN) look = MISSED;
    const can = myGuess && guessable(v, i);
    const w = v.words[i];
    return (
      <button key={i} onClick={() => tap(i)} disabled={!can}
        className={`relative rounded-lg flex items-center justify-center font-bold uppercase leading-none shadow-md transition-transform
          ${look} ${picked === i ? 'ring-4 ring-game-gold scale-105 z-10' : ''} ${can ? 'active:scale-95 cursor-pointer' : 'cursor-default'}
          `}
        style={{ aspectRatio: '1.55', fontSize: `min(${19 / Math.max(w.length, 5)}cqw, 3.4cqw)`, letterSpacing: '0.02em' }}>
        <span className="px-0.5 whitespace-nowrap text-center">{w}</span>
        {badge && <span className="absolute top-0.5 right-1" style={{ fontSize: '2.2cqw' }}>{badge}</span>}
        {/* Together: a bystander on the other side's key, so not one for you to guess */}
        {outForMe && !outForAll && (
          <span className="absolute bottom-0.5 left-1 font-normal normal-case" style={{ fontSize: '1.9cqw' }}>🚶 not yours</span>
        )}
        {/* At the end: what the other side's key said */}
        {over && !teams && theirs && theirs !== 'n' && (
          <span className="absolute bottom-0.5 right-1" style={{ fontSize: '1.9cqw' }}>{SIDES[1 - mySide]}:{LOOKS[theirs].badge}</span>
        )}
      </button>
    );
  };

  // ── The line that says what's happening ────────────────────────────────────
  const cluerName = t => names[v.cluers[t]];
  const sideNames = t => seats.filter(s => s.side === t).map(s => names[s.seat]).join(' & ');
  let status;
  if (over) status = '';
  else if (myClue) {
    status = teams ? `You're the clue giver: give your team ${emoji ? 'an emoji' : 'a'} clue.`
      : `Your side gives the clue: pick ${emoji ? 'some emoji that link' : 'a word that links'} some of your green words.`;
  }
  else if (myGuess) status = picked != null ? `Guess ${v.words[picked].toUpperCase()}? Tap Guess — or another word.` : 'Tap a word to guess it.';
  else if (v.phase === 'clue') status = teams ? `${cluerName(v.turn)} is thinking of a clue for ${teamName('teams', v.turn)}…` : `${sideNames(v.turn)} ${v.side.filter(x => x === v.turn).length > 1 ? 'are' : 'is'} thinking of a clue…`;
  else if (teams) status = `${teamName('teams', v.turn)} is guessing…`;
  else status = `${sideNames(1 - v.turn)} ${v.side.filter(x => x !== v.turn).length > 1 ? 'are' : 'is'} guessing…`;

  const guessesLeft = v.clue && teams && v.clue.count ? v.clue.count + 1 - v.guesses : null;
  const myCluerGone = teams && !over && !amCluer && absent[v.cluers[mySide]];
  const recent = v.log.slice(-4).reverse();
  // The clues you guess from: your team's (teams), or the other side's (together, where each side clues for the other)
  const myClueSide = teams ? mySide : 1 - mySide;
  const showing = historyView ?? (over ? 'all' : 'mine');   // (until you choose: your clues while playing, everything at the end)

  const tab = (id, label) => (
    <button key={id} type="button" onClick={() => setHistoryView(id)}
      className={`rounded-full px-3 min-h-[32px] text-xs font-semibold ${showing === id ? 'bg-white/20 text-white' : 'text-white/50 hover:text-white'}`}>
      {label}
    </button>
  );
  const clueHistory = v.log.length > 0 && (
    <div className="w-full max-w-md flex flex-col items-center gap-1">
      <div className="flex gap-1">
        {tab('mine', teams ? `${TEAM_EMOJI[mySide]} Your team's clues` : '🔎 Clues for you')}
        {tab('all', '📜 Whole game')}
      </div>
      <History log={v.log} names={names} mode={v.mode} only={showing === 'mine' ? myClueSide : null}
        live={!over && v.phase === 'guess'}
        empty={teams ? 'No clues for your team yet.' : 'No clues for you yet.'} />
    </div>
  );

  return (
    <div className={`min-h-screen bg-gradient-to-br ${BG} p-3 flex flex-col items-center gap-2 select-none`}>
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games">
            <ArrowLeft size={20} />
          </button>
          <RulesButton game="wordspies" title="Word Spies" />
        </div>
        <div className="text-white/80 text-sm font-semibold">🕵️ Word Spies</div>
        <div className="text-white/80 text-xs text-right font-semibold">
          {teams ? (
            <>
              <div>☀️ {teamLeft(v, 0)} left · 🌙 {teamLeft(v, 1)} left</div>
              <div className="text-white/50 font-normal">Wins ☀️ {v.wins[0]} · 🌙 {v.wins[1]}</div>
            </>
          ) : (
            <>
              <div>Found {foundCount(v)}/{TOTAL_TOGETHER} · ⏳ {v.turnsLeft} {v.turnsLeft === 1 ? 'turn' : 'turns'}</div>
              <div className="text-white/50 font-normal">Won {v.record.won} · Lost {v.record.lost}</div>
            </>
          )}
        </div>
      </header>

      {/* Who's on which team (or side), and who gives the clues */}
      <div className="flex flex-wrap justify-center gap-2 max-w-3xl">
        {[0, 1].map(t => (
          <div key={t} className={`flex flex-wrap items-center gap-1 rounded-full px-3 py-1 text-sm
            ${!over && v.turn === t ? 'bg-white/15 ring-1 ring-game-gold' : 'bg-white/5'}`}>
            <span className="text-white/80 font-semibold mr-1">{teamName(v.mode, t)}{t === mySide ? ' (you)' : ''}:</span>
            {seats.filter(s => s.side === t).map(({ seat }) => (
              <span key={seat} className={`text-white/80 ${absent[seat] ? 'opacity-50' : ''}`}>
                {teams && v.cluers[t] === seat ? '🔑 ' : ''}{names[seat]}{reactions[seat] ? ` ${reactions[seat]}` : ''}
              </span>
            )).reduce((list, el, i) => (i ? [...list, <span key={`,${i}`} className="text-white/30">·</span>, el] : [el]), [])}
          </div>
        ))}
      </div>

      {/* The clue */}
      <div className="min-h-[3.5rem] flex flex-col items-center justify-center text-center">
        {v.clue && !over ? (
          <>
            <div className="text-white/50 text-xs">
              {teams ? `${cluerName(v.clue.side)}'s clue for ${teamName('teams', v.clue.side)}` : `${names[v.clue.seat]}'s clue (${teamName('together', v.clue.side)}'s key)`}
            </div>
            <div className={`${emoji ? 'text-4xl' : 'text-2xl'} font-black tracking-wide text-game-gold`}>
              {clueText(v.clue.word)} <span className="text-white">· {v.clue.count ?? '∞'}</span>
            </div>
            {guessesLeft != null && <div className="text-white/50 text-xs">{guessesLeft} {guessesLeft === 1 ? 'guess' : 'guesses'} left</div>}
          </>
        ) : !over && (
          <div className="text-white/40 text-sm">
            {teams ? (amCluer ? 'Only clue givers 🔑 can see the colours behind the words.' : 'Your clue giver 🔑 knows which words are your team\'s.')
              : 'You can see your side\'s key: green words are the ones your side wants found; 💣 are traps.'}
          </div>
        )}
      </div>

      {/* The board */}
      <div className="w-full max-w-3xl" style={{ containerType: 'inline-size' }}>
        <div className="grid grid-cols-5 gap-[1.2cqw]">{v.words.map((_, i) => card(i))}</div>
      </div>

      <div className="text-center min-h-[1.5rem] max-w-md">
        <p className={`font-semibold ${error ? 'text-red-300' : myClue || myGuess ? 'text-game-gold' : 'text-white/80'}`}>{error || status}</p>
      </div>

      {/* Giving a clue */}
      {myClue && (
        <form onSubmit={giveClue} className="w-full max-w-md card-panel !p-4 flex flex-col gap-3">
          {emoji ? emojiPicker : (
            <input value={word} onChange={e => setWord(e.target.value.replace(/\s/g, ''))} placeholder="One-word clue"
              autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={24}
              className="text-center text-2xl font-bold uppercase rounded-xl bg-white/10 text-white py-2 placeholder:text-white/25 placeholder:normal-case" />
          )}
          {problem && <p className="text-red-300 text-sm text-center">{problem}</p>}
          <div>
            <p className="text-white/60 text-xs mb-1">How many words is it for?{teams ? ' (∞: as many as you like)' : ''}</p>
            <div className="flex flex-wrap gap-1 justify-center">
              {(teams ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, '∞'] : [1, 2, 3, 4, 5, 6, 7, 8, 9]).map(n => (
                <button key={n} type="button" onClick={() => setCount(n)}
                  className={`rounded-lg min-w-[40px] min-h-[40px] text-lg font-bold ${count === n ? 'bg-game-gold text-game-bg' : 'bg-white/10 text-white'}`}>{n}</button>
              ))}
            </div>
          </div>
          <Button variant="gold" type="submit" disabled={!typed || !!problem}>
            Give the clue{typed && !problem ? `: ${clueText(typed)} · ${count}` : ''}
          </Button>
        </form>
      )}

      {/* Guessing */}
      {myGuess && (
        <div className="flex gap-2 flex-wrap justify-center">
          {picked != null && (
            <Button variant="gold" onClick={() => send({ type: 'guess', card: picked })}>Guess {v.words[picked].toUpperCase()}</Button>
          )}
          <Button variant="ghost" disabled={!v.guesses} onClick={() => send({ type: 'endTurn' })}>
            {v.guesses ? 'Stop guessing' : 'Stop (after one guess)'}
          </Button>
        </div>
      )}

      {/* What's happened lately */}
      {recent.length > 0 && !over && (
        <div className="w-full max-w-md text-xs text-white/60 flex flex-col gap-0.5 text-center">
          {recent.map((e, i) => <div key={v.log.length - i} className={i === 0 ? 'text-white/85' : ''}>{describe(e, names, v.mode)}</div>)}
        </div>
      )}

      {/* The clues so far: kept in view while playing, to look back on as you guess */}
      {!over && clueHistory}

      {/* Emoji games: look through the emoji and put a clue together while someone else has the turn.
          Only you see it, and it's waiting in the box when your turn to give a clue comes. */}
      {canPlan && (
        planning ? (
          <div className="w-full max-w-md card-panel !p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/80 text-sm font-semibold">😀 Plan your next clue</span>
              <button type="button" onClick={() => setPlanning(false)} className="text-white/50 hover:text-white text-sm min-h-[40px] px-2">Hide</button>
            </div>
            <p className="text-white/50 text-xs -mt-2">Only you can see this. It&apos;ll be ready in the box when it&apos;s your turn to give a clue.</p>
            {emojiPicker}
          </div>
        ) : (
          <Button variant="ghost" className="!min-h-[40px] text-sm" onClick={() => setPlanning(true)}>
            😀 Plan your next clue{typedEmoji.length ? `: ${typedEmoji.join('')}` : ''}
          </Button>
        )
      )}

      {myCluerGone && (
        <div className="max-w-md text-center text-sm text-white/80 bg-amber-500/15 border border-amber-400/40 rounded-2xl px-4 py-2 flex flex-col gap-2">
          <span>{names[v.cluers[mySide]]} has gone. Someone on your team can give the clues instead (and see the key).</span>
          <Button variant="ghost" onClick={() => send({ type: 'takeClues' })}>🔑 I&apos;ll give the clues</Button>
        </div>
      )}


      {over && (
        <div className="w-full max-w-md card-panel !p-4 text-center">
          <div className="text-4xl mb-1">{teams ? (v.winner === mySide ? '🏆' : '😢') : v.winner ? '🎉' : '😢'}</div>
          <h2 className="text-xl font-bold text-game-gold mb-1">
            {teams ? `${teamName('teams', v.winner)} ${v.winner === mySide ? '(your team) wins!' : 'wins!'}`
              : v.winner ? 'You found them all — well done, spies!' : 'Not this time…'}
          </h2>
          <p className="text-white/70 text-sm mb-3">{
            v.reason === 'trap' ? `${names[v.log.at(-1)?.seat] ?? 'Someone'} found ${teams ? 'the' : 'a'} trap 💣${teams ? `, so ${teamName('teams', 1 - v.winner)} lost` : ''}.`
              : v.reason === 'allFound' ? (teams ? 'They found all their words.' : `All ${TOTAL_TOGETHER} words in ${v.turns - v.turnsLeft + 1} turns.`)
                : v.reason === 'outOfTurns' ? `The turns ran out with ${TOTAL_TOGETHER - foundCount(v)} still to find.`
                  : 'Someone gave up.'
          } The board shows every word now.</p>
          {gameOverActions}
        </div>
      )}

      {over && clueHistory}

      {!over && (
        <Button variant={confirmGiveUp ? 'danger' : 'ghost'} className="!min-h-[40px] text-sm mt-1" onClick={() => {
          if (!confirmGiveUp) { setConfirmGiveUp(true); setTimeout(() => setConfirmGiveUp(false), 3000); return; }
          setConfirmGiveUp(false); send({ type: 'giveUp' });
        }}>
          <Flag size={14} className="inline -mt-0.5" /> {confirmGiveUp ? 'Tap again to give up' : 'Give up'}
        </Button>
      )}
      {overlay}
    </div>
  );
}

