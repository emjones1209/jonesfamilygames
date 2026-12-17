/**
 * BackgammonTable — the Backgammon screen, drawn from a game view (see
 * backgammonEngine.js) in which the player looking at it is seat 0: your
 * checkers are the light ones, moving round to your home board at the bottom
 * right and off into the tray beside it.
 *
 * On your turn tap a checker (or one on the bar) and then where it should go
 * — the places it can go light up. Undo takes a step back; Done plays the
 * turn. Hint shows a good way to play the roll.
 */
import { useState } from 'react';
import { ArrowLeft, Lightbulb, Undo2, Check } from 'lucide-react';
import { Button } from '../../components/Button';
import { RulesButton } from '../../components/RulesButton';
import { ResultPanel } from '../cards/GameSetup';
import { BAR, OFF, CHECKERS, applyStep, diceFor, checkTurn, pips } from './backgammonRules';
import { waitingFor, sideOf, legalNext, canDouble, cubeInPlay, bestMove } from './backgammonEngine';

const BG = 'from-game-bg to-stone-900';
const LIGHT = { background: 'radial-gradient(circle at 35% 30%, #fffdf5, #e7dcc0)', border: '1px solid #a8956b' };
const DARK = { background: 'radial-gradient(circle at 35% 30%, #b91c1c, #5b0f0f)', border: '1px solid #300' };
const KIND = { single: 'the game', gammon: 'a gammon (double points)', backgammon: 'a backgammon (triple points)', dropped: 'the game — the double was dropped' };

// Left to right: the top row is 13–18, bar, 19–24; the bottom row 12–7, bar, 6–1
const TOP = [13, 14, 15, 16, 17, 18, null, 19, 20, 21, 22, 23, 24];
const BOTTOM = [12, 11, 10, 9, 8, 7, null, 6, 5, 4, 3, 2, 1];

function Checker({ dark, label, ring }) {
  return (
    <span className="relative w-[88%] aspect-square rounded-full shrink-0 shadow-md flex items-center justify-center"
      style={{ ...(dark ? DARK : LIGHT), boxShadow: ring ? '0 0 0 3px #facc15' : '0 2px 3px rgba(0,0,0,.5)' }}>
      {label && <span className={`text-[10px] md:text-sm font-bold ${dark ? 'text-white' : 'text-stone-800'}`}>{label}</span>}
    </span>
  );
}

/** A stack of checkers (at most five drawn, with the count on the last). */
function Stack({ n, dark, up, ring }) {
  const shown = Math.min(n, 5);
  return (
    <div className={`absolute inset-x-0 ${up ? 'bottom-0 flex-col-reverse' : 'top-0 flex-col'} flex items-center gap-[1px] py-0.5`}>
      {Array.from({ length: shown }, (_, k) => (
        <Checker key={k} dark={dark} label={k === shown - 1 && n > 5 ? n : null} ring={ring && k === shown - 1} />
      ))}
    </div>
  );
}

function Die({ n, used }) {
  const dots = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }[n] ?? [];
  return (
    <span className={`grid grid-cols-3 grid-rows-3 w-8 h-8 md:w-10 md:h-10 rounded-lg bg-white p-1 shadow ${used ? 'opacity-30' : ''}`}>
      {Array.from({ length: 9 }, (_, k) => (
        <span key={k} className="flex items-center justify-center">{dots.includes(k) && <span className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-gray-900" />}</span>
      ))}
    </span>
  );
}

/**
 * @param view     game view with the viewer as seat 0
 * @param names    [you, them]
 */
export function BackgammonTable({ view, names, onAction, onExit, error, subtitle, reactions = {}, overlay, gameOverActions }) {
  const [draft, setDraft] = useState({ key: null, steps: [] });
  const [picked, setPicked] = useState(null);       // { key, from }
  const [note, setNote] = useState(null);
  const key = `${view.gameNo}:${view.moveNo}`;
  const waiting = waitingFor(view);
  const myMove = view.phase === 'move' && view.turn === 0;
  const done = draft.key === key ? draft.steps : [];
  const from = picked?.key === key ? picked.from : null;

  // Where things stand part-way through your turn
  let side = sideOf(view, 0);
  for (const st of done) side = applyStep(side, st);
  const all = myMove ? diceFor(view.dice) : [];
  let left = [...all];
  for (const st of done) left.splice(left.indexOf(st.die), 1);
  const legal = myMove ? legalNext(view, 0, side, left) : [];
  const sources = new Set(legal.map(st => st.from));
  const targets = from != null ? legal.filter(st => st.from === from) : [];
  const finished = myMove && !legal.length;
  // Which of the dice you've used so far (to grey them out)
  const spent = done.map(st => st.die);
  const usedFlags = all.map(d => { const i = spent.indexOf(d); if (i < 0) return false; spent.splice(i, 1); return true; });
  const [myPips, theirPips] = pips(side);

  // The other player's last move, on your side of the board
  const lm = view.lastMove;
  const theirLanding = new Set(lm && lm.seat === 1 ? lm.moves.map(([, to]) => (to === OFF ? null : 25 - to)).filter(Boolean) : []);

  const say = text => setNote({ key, text });
  const shownNote = note?.key === key ? note.text : null;
  const step = st => { setDraft({ key, steps: [...done, st] }); setPicked(null); setNote(null); };
  const tap = p => {
    if (!myMove) return;
    const there = targets.filter(st => st.to === p).sort((a, b) => a.die - b.die);
    if (from != null && there.length) return step(there[0]);
    if (sources.has(p)) {
      // Only one place it can go: just move it
      const ways = legal.filter(st => st.from === p);
      if (new Set(ways.map(st => st.to)).size === 1) return step(ways.sort((a, b) => a.die - b.die)[0]);
      return setPicked({ key, from: p });
    }
    setPicked(null);
    if (side.own[BAR] && p !== BAR) say('Bring your checker in from the bar first.');
  };
  const undo = () => { setDraft({ key, steps: done.slice(0, -1) }); setPicked(null); };
  const submit = () => { onAction({ type: 'move', seat: 0, moves: done.map(st => [st.from, st.to]) }); setDraft({ key: null, steps: [] }); };
  const hint = () => {
    const moves = bestMove(view, 0, 'hard');
    const t = checkTurn(sideOf(view, 0), view.dice, moves);
    if (t) { setDraft({ key, steps: t.steps }); setPicked(null); say('💡 Here\'s a good way to play it. Tap Done, or Undo to try your own.'); }
  };

  // What to say
  let status = '';
  if (view.phase === 'gameOver') status = '';
  else if (view.phase === 'doubled') status = waiting === 0 ? `${names[1]} doubles! Take or drop?` : `Waiting for ${names[1]} to take or drop your double…`;
  else if (view.phase === 'roll') status = view.turn === 0 ? 'Your turn — roll the dice.' : `${names[1]} is rolling…`;
  else if (!myMove) status = `${names[1]} is thinking…`;
  else if (finished) status = done.length ? 'Tap Done to finish your turn.' : 'No moves.';
  else if (from != null) status = 'Tap where it should go (lit up).';
  else if (side.own[BAR]) status = 'Bring your checker in from the bar: tap it.';
  else status = 'Tap a checker to move it.';

  const openingText = view.opening && !lm
    ? `Opening roll: you ${view.opening[0]}, ${names[1]} ${view.opening[1]} — ${view.turn === 0 ? 'you go' : `${names[1]} goes`} first.`
    : null;
  let lastText = null;
  if (lm) {
    const who = lm.seat === 0 ? 'You' : names[1];
    const mine = p => (lm.seat === 0 ? p : 25 - p);      // (their points, numbered as on your side of the board)
    lastText = lm.blocked
      ? `${who} rolled ${lm.dice.join('–')} but couldn't move.`
      : `${who} played ${lm.dice.join('–')}: ${lm.moves.map(([f, t]) => `${f === BAR ? 'bar' : mine(f)}/${t === OFF ? 'off' : mine(t)}`).join(' ')}${lm.hits ? ` — hit${lm.hits > 1 ? ` ×${lm.hits}` : ''}!` : ''}`;
  }

  const pointCell = (p, k, top) => {
    if (p == null) {
      // The bar: theirs at the top, yours at the bottom
      const n = top ? side.oppBar : side.own[BAR];
      return (
        <div key={`bar${top}`} role="button" onClick={() => !top && tap(BAR)} className="relative bg-amber-950/80"
          style={{ gridRow: top ? 1 : 3, gridColumn: k + 1 }}>
          {n > 0 && <Stack n={n} dark={top} up={!top} ring={!top && from === BAR} />}
          {!top && sources.has(BAR) && from !== BAR && <span className="absolute inset-0 ring-2 ring-game-gold/70 rounded pointer-events-none" />}
        </div>
      );
    }
    const mine = side.own[p], theirs = side.opp[p];
    const target = targets.some(st => st.to === p);
    const canPick = sources.has(p) && from == null;
    const shade = (p % 2 === 0) ? '#b45309' : '#e7d3a7';
    return (
      <div key={p} role="button" onClick={() => tap(p)} className="relative cursor-pointer"
        style={{ gridRow: top ? 1 : 3, gridColumn: k + 1 }}>
        <span className="absolute inset-x-[4%] pointer-events-none" style={{
          top: top ? 0 : undefined, bottom: top ? undefined : 0, height: '88%',
          background: target ? '#facc15' : shade, opacity: target ? 0.85 : 1,
          clipPath: top ? 'polygon(0 0, 100% 0, 50% 100%)' : 'polygon(50% 0, 100% 100%, 0 100%)',
        }} />
        {(mine > 0 || theirs > 0) && <Stack n={mine || theirs} dark={theirs > 0} up={!top} ring={from === p || (theirLanding.has(p) && theirs > 0)} />}
        {canPick && <span className={`absolute ${top ? 'top-0' : 'bottom-0'} inset-x-0 h-1 bg-game-gold rounded pointer-events-none`} />}
        <span className={`absolute ${top ? '-top-4' : '-bottom-4'} inset-x-0 text-center text-[9px] md:text-[10px] text-white/35 pointer-events-none`}>{p}</span>
      </div>
    );
  };

  const offTarget = targets.some(st => st.to === OFF);
  const r = view.result;
  const cubeText = cubeInPlay(view) ? `Cube ×${view.cube}${view.cubeOwner == null ? '' : view.cubeOwner === 0 ? ' (yours)' : ` (${names[1]}'s)`}` : view.matchTo > 1 && view.crawford ? 'No doubling this game (Crawford)' : null;

  return (
    <div className={`min-h-screen bg-gradient-to-br ${BG} p-2 md:p-3 flex flex-col gap-2 select-none`}>
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games">
            <ArrowLeft size={20} />
          </button>
          <RulesButton game="backgammon" title="Backgammon" />
        </div>
        <div className="text-white/80 text-sm font-semibold text-center">
          Backgammon{view.matchTo > 1 ? ` · match to ${view.matchTo}` : ''}{subtitle ? ` · ${subtitle}` : ''}
        </div>
        <div className="text-white/60 text-xs text-right min-w-[44px]">{cubeText && <span className="hidden md:inline">{cubeText}</span>}</div>
      </header>

      <div className="flex justify-center gap-2 text-xs flex-wrap">
        {[1, 0].map(seat => (
          <div key={seat} className={`flex items-center gap-1.5 px-3 py-1 rounded-full ${waiting === seat ? 'bg-game-gold text-game-bg font-bold' : 'bg-white/10 text-white/70'}`}>
            <span className="w-3 h-3 rounded-full" style={seat ? DARK : LIGHT} />
            {names[seat]} · {seat ? theirPips : myPips} pips{view.matchTo > 1 ? ` · ${view.score[seat]} pt${view.score[seat] === 1 ? '' : 's'}` : ''}
            {reactions[seat] && ` ${reactions[seat]}`}
          </div>
        ))}
        {cubeText && <div className="md:hidden px-3 py-1 rounded-full bg-white/10 text-white/70">{cubeText}</div>}
      </div>

      {/* The board */}
      {/* (as big as fits: the width of the screen, or its height less the room for the buttons) */}
      <div className="w-full mx-auto rounded-xl p-2 md:p-3 pt-5 pb-5 md:pt-6 md:pb-6"
        style={{ maxWidth: 'min(56rem, calc((100vh - 15rem) * 1.3 + 2rem))', background: 'linear-gradient(#5b3413, #3f230c)', boxShadow: 'inset 0 2px 8px rgba(0,0,0,.6)' }}>
        <div className="grid w-full aspect-[1.3]" style={{ gridTemplateColumns: 'repeat(6, 1fr) 0.9fr repeat(6, 1fr) 1fr', gridTemplateRows: '1fr 0.16fr 1fr', background: '#1f5130', borderRadius: 8 }}>
          {TOP.map((p, k) => pointCell(p, k, true))}
          {BOTTOM.map((p, k) => pointCell(p, k, false))}
          {/* The middle: dice */}
          <div className="flex items-center justify-center gap-1.5" style={{ gridRow: 2, gridColumn: '8 / 14' }}>
            {view.dice && (view.phase === 'move' || view.lastMove?.blocked)
              ? (myMove ? all.map((d, k) => <Die key={k} n={d} used={usedFlags[k]} />) : view.dice.map((d, k) => <Die key={k} n={d} />))
              : null}
          </div>
          <div className="flex items-center justify-center" style={{ gridRow: 2, gridColumn: '1 / 7' }}>
            {cubeInPlay(view) && (
              <span className="rounded-md bg-white text-stone-900 font-black text-xs md:text-base px-1.5 md:px-2 shadow">{view.cube === 1 ? 64 : view.cube}</span>
            )}
          </div>
          {/* The trays: theirs borne off at the top, yours at the bottom */}
          {[true, false].map(top => {
            const n = top ? view.off[1] : side.off;
            return (
              <div key={`off${top}`} role="button" onClick={() => !top && offTarget && tap(OFF)}
                className={`relative m-0.5 rounded flex ${top ? 'flex-col' : 'flex-col-reverse'} items-center gap-[1px] p-0.5 ${!top && offTarget ? 'bg-game-gold/70 cursor-pointer' : 'bg-black/30'}`}
                style={{ gridRow: top ? 1 : 3, gridColumn: 14 }}>
                {Array.from({ length: n }, (_, k) => <span key={k} className="w-[85%] h-[5%] rounded-sm" style={top ? DARK : LIGHT} />)}
                {n > 0 && <span className="text-[9px] text-white/60">{n}</span>}
              </div>
            );
          })}
        </div>
      </div>

      <div className="text-center min-h-[2.5rem]">
        <p className={`text-sm font-semibold ${error || shownNote ? 'text-amber-200' : 'text-white/85'}`}>{error || shownNote || status}</p>
        <p className="text-white/50 text-xs">{openingText ?? lastText}</p>
      </div>

      {view.phase !== 'gameOver' && (
        <div className="flex gap-2 flex-wrap justify-center">
          {view.phase === 'roll' && view.turn === 0 && <>
            {canDouble(view, 0) && <Button variant="ghost" onClick={() => onAction({ type: 'double', seat: 0 })}>Double to {view.cube * 2}</Button>}
            <Button variant="gold" onClick={() => onAction({ type: 'roll', seat: 0 })}>🎲 Roll</Button>
          </>}
          {myMove && <>
            <Button variant="ghost" disabled={!done.length} onClick={undo}><Undo2 size={16} className="inline -mt-0.5" /> Undo</Button>
            <Button variant="ghost" onClick={hint}><Lightbulb size={16} className="inline -mt-0.5" /> Hint</Button>
            <Button variant="gold" disabled={!finished} onClick={submit}><Check size={16} className="inline -mt-0.5" /> Done</Button>
          </>}
        </div>
      )}
      {overlay}

      {view.phase === 'doubled' && waiting === 0 && (
        <ResultPanel>
          <div className="text-5xl mb-2">🎲</div>
          <h2 className="text-xl font-bold text-game-gold mb-2">{names[1]} doubles!</h2>
          <p className="text-white/70 text-sm mb-4">
            Take, and play on for {view.cube * 2} point{view.cube * 2 === 1 ? '' : 's'} (the cube is yours: only you can double next).
            Drop, and lose this game now for {view.cube}.
          </p>
          <div className="flex gap-3">
            <Button variant="ghost" className="flex-1" onClick={() => onAction({ type: 'drop', seat: 0 })}>Drop</Button>
            <Button variant="gold" className="flex-1" onClick={() => onAction({ type: 'take', seat: 0 })}>Take</Button>
          </div>
        </ResultPanel>
      )}

      {view.phase === 'gameOver' && r && (
        <ResultPanel>
          <div className="text-5xl mb-2">{(view.matchWinner ?? r.winner) === 0 ? '🏆' : '🎲'}</div>
          <h2 className="text-2xl font-bold text-game-gold mb-1">
            {r.winner === 0 ? `You win ${KIND[r.kind]}!` : `${names[1]} wins ${KIND[r.kind]}`}
          </h2>
          <p className="text-white/70 text-sm mb-3">
            {view.matchTo > 1
              ? `${r.points} point${r.points === 1 ? '' : 's'} · match: you ${view.score[0]}, ${names[1]} ${view.score[1]} (to ${view.matchTo})`
              : r.kind === 'gammon' || r.kind === 'backgammon' ? 'They hadn\'t borne off a single checker!' : `${CHECKERS} checkers home and off.`}
          </p>
          {view.matchWinner != null
            ? <>
              {view.matchTo > 1 && <p className="text-white font-bold mb-3">{view.matchWinner === 0 ? 'You win the match! 🎉' : `${names[1]} wins the match.`}</p>}
              {gameOverActions}
            </>
            : <Button variant="gold" className="w-full" onClick={() => onAction({ type: 'newGame' })}>Next game</Button>}
        </ResultPanel>
      )}
    </div>
  );
}
