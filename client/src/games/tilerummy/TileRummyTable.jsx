/**
 * TileRummyTable — the Tile Rummy screen, drawn from a game view (see
 * tileEngine.js) in which the player looking at it is seat 0. Used by the
 * single-player game and by play-together tables.
 *
 * On your turn you arrange the table as you like before you're done: tap tiles
 * to pick them up (from your rack or from the table, as many as you like), then
 * tap a set to add them to it, or "New set". Sets that aren't finished yet are
 * outlined in red. Done plays it all; Reset puts everything back. Tiles that
 * were on the table have to stay there, but yours can go back to your rack.
 */
import { useMemo, useState } from 'react';
import { ArrowLeft, Lightbulb, RotateCcw, Check, Plus, Undo2 } from 'lucide-react';
import { Button } from '../../components/Button';
import { RulesButton } from '../../components/RulesButton';
import { TurnUpright } from '../../components/TurnUpright';
import { Wide } from '../../components/Wide';
import { ResultPanel } from '../cards/GameSetup';
import { TILE, OPENING, arrange, whyNotMeld, sortTiles } from './tileRules';
import { waitingFor, playProblem, openingPoints, planFor, describeMove } from './tileEngine';

const BG = 'from-game-bg to-cyan-950';
const INK = { red: '#dc2626', blue: '#1d4ed8', orange: '#ea580c', black: '#111827' };

/** One tile. size: 'rack' (your tiles) or 'table'. */
export function Tile({ tile, size = 'table', selected = false, mine = false, fresh = false, onClick }) {
  const big = size === 'rack';
  return (
    <button type="button" onClick={onClick} aria-label={tile.joker ? 'joker' : `${tile.color} ${tile.n}`}
      className={`relative shrink-0 rounded-md flex flex-col items-center justify-center font-black leading-none transition-transform
        ${big ? 'w-9 h-12 md:w-11 md:h-[3.75rem] text-lg md:text-2xl' : 'w-7 h-9 md:w-9 md:h-12 text-sm md:text-xl'}
        ${selected ? '-translate-y-1.5' : ''}`}
      style={{
        background: 'linear-gradient(#fffdf6, #f1e9d2)',
        boxShadow: selected ? '0 6px 10px rgba(0,0,0,.45)' : '0 2px 0 #c9bb94, 0 3px 4px rgba(0,0,0,.35)',
      }}>
      {tile.joker
        ? <span className={big ? 'text-xl md:text-3xl' : 'text-base md:text-2xl'}>😊</span>
        : <>
          <span style={{ color: INK[tile.color] }}>{tile.n}</span>
          {/* A little shape under the number, so the colours can be told apart without colour */}
          <span className={`${big ? 'text-[9px] md:text-[11px]' : 'text-[7px] md:text-[9px]'} mt-0.5`} style={{ color: INK[tile.color] }}>
            {{ red: '●', blue: '■', orange: '▲', black: '◆' }[tile.color]}
          </span>
        </>}
      {/* Picked up (gold), yours put down this turn (amber), or just played by someone else (blue) */}
      {(selected || mine || fresh) && (
        <span className="absolute -inset-[3px] rounded-lg pointer-events-none"
          style={{ boxShadow: selected ? '0 0 0 3px #facc15' : mine ? '0 0 0 2px #fbbf24' : '0 0 0 2px #7dd3fc' }} />
      )}
    </button>
  );
}

const sameTable = (a, b) => a.length === b.length && a.every((m, i) => m.length === b[i].length && m.every((id, k) => id === b[i][k]));

/**
 * @param view     game view with the viewer as seat 0
 * @param names    [you, then the others in turn order]
 */
export function TileRummyTable({ view, names, onAction, onExit, error, subtitle, reactions = {}, overlay, gameOverActions }) {
  const myTurn = waitingFor(view) === 0;
  const playing = view.phase === 'playing';
  const start = useMemo(() => view.table.map(m => m.map(t => t.id)), [view.table]);
  // Your arrangement of the table this turn (it starts again whenever the game moves on)
  const turnKey = `${view.round}:${view.moveNo}`;
  const [draft, setDraft] = useState({ key: null, melds: [] });
  const [selected, setSelected] = useState([]);           // tile ids, in the order picked up
  const [note, setNote] = useState(null);                 // { key, text } a message about your arranging
  const [sortBy, setSortBy] = useState('color');
  const fresh = draft.key === turnKey && myTurn;
  const melds = fresh ? draft.melds : start;
  const sel = fresh ? selected : [];
  const changed = !sameTable(melds, start);

  const mine = useMemo(() => new Set(view.hands[0].map(t => t.id)), [view.hands]);
  const placed = new Set(melds.flat().filter(id => mine.has(id)));
  const rack = sortTiles(view.hands[0].filter(t => !placed.has(t.id)), sortBy);
  const lastPlaced = new Set(view.lastMove?.kind === 'play' && view.lastMove.seat !== 0 ? view.lastMove.placed : []);
  const problem = myTurn && changed ? playProblem(view, 0, melds) : null;
  const opening = !view.opened[0];
  const openingSoFar = opening ? openingPoints(melds.filter(m => m.some(id => mine.has(id)))) : 0;

  const say = text => setNote({ key: turnKey, text });
  const update = (next, keepNote = false) => {
    setDraft({ key: turnKey, melds: next.filter(m => m.length) });
    setSelected([]);
    if (!keepNote) setNote(null);
  };

  const tapTile = id => {
    if (!myTurn) return;
    if (!fresh) { setDraft({ key: turnKey, melds: start }); setSelected([id]); setNote(null); return; }
    setSelected(list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]));
  };

  const without = ids => melds.map(m => m.filter(id => !ids.includes(id)));
  const toSet = i => {
    if (!sel.length) return;
    const next = without(sel);
    next[i] = [...next[i], ...sel];
    update(next);
  };
  const toNewSet = () => { if (sel.length) update([...without(sel), [...sel]]); };
  const toRack = () => {
    const back = sel.filter(id => mine.has(id));
    if (back.length < sel.length) {
      say('Tiles that were on the table have to stay on the table.');
      setSelected(back);
      return;
    }
    update(without(back));
  };

  const reset = () => { setDraft({ key: null, melds: [] }); setSelected([]); setNote(null); };
  const done = () => {
    if (problem) { say(problem); return; }
    onAction({ type: 'play', seat: 0, melds });
    reset();
  };
  const draw = () => { reset(); onAction({ type: 'draw', seat: 0 }); };
  const suggest = () => {
    const plan = planFor(view, 0, 'hard');
    if (!plan) {
      reset();
      say(opening ? `No sets worth ${OPENING} points yet — draw a tile.` : 'No tiles to play this turn — draw a tile.');
      return;
    }
    // Keep the table's sets where they were, and put changed and new ones after them
    const kept = start.filter(s => plan.melds.some(m => sameTable([s], [m])));
    const rest = plan.melds.filter(m => !kept.some(s => sameTable([s], [m])));
    update([...kept, ...rest], true);
    const many = plan.played > 1;
    say(`💡 Here's a way to play ${plan.played} tile${many ? 's' : ''} (outlined in gold). Tap Done to play ${many ? 'them' : 'it'}, or Reset.`);
  };

  // What to say
  const shownNote = note?.key === turnKey && myTurn ? note.text : null;
  let status;
  if (!playing) status = '';
  else if (!myTurn) status = `${names[view.turn]} is thinking…`;
  else if (sel.length) status = `Tap a set to put ${sel.length > 1 ? 'them' : 'it'} there, or ➕ New set.`;
  else if (changed) status = problem ?? 'All good — tap Done to play.';
  else if (opening) status = `Your first play: sets of your own tiles worth ${OPENING} or more. Or draw a tile.`;
  else status = 'Tap tiles to pick them up and arrange the table — or draw a tile.';

  const last = view.lastRound;

  return (
    <div className={`min-h-screen bg-gradient-to-br ${BG} p-2 md:p-3 flex flex-col gap-2 select-none`}>
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games">
            <ArrowLeft size={20} />
          </button>
          <RulesButton game="tilerummy" title="Tile Rummy" />
        </div>
        <div className="text-white/80 text-sm font-semibold text-center">
          Tile Rummy{view.rounds > 1 ? ` · round ${view.round + 1} of ${view.rounds}` : ''}{subtitle ? ` · ${subtitle}` : ''}
        </div>
        <div className="text-white/60 text-xs text-right">Pool: {view.pool.length}</div>
      </header>

      {/* Everyone */}
      <div className="flex justify-center gap-1.5 flex-wrap text-xs">
        {names.map((name, seat) => (
          <div key={seat} className={`px-3 py-1 rounded-full ${view.turn === seat && playing ? 'bg-game-gold text-game-bg font-bold' : 'bg-white/10 text-white/70'}`}>
            {name} · {view.hands[seat].length} tile{view.hands[seat].length === 1 ? '' : 's'}
            {!view.opened[seat] && <Wide><span className="opacity-70"> · not open yet</span></Wide>}
            {view.rounds > 1 && ` · ${view.totals[seat]}`}
            {reactions[seat] && ` ${reactions[seat]}`}
          </div>
        ))}
      </div>

      {/* The table */}
      <div className="flex-1 card-panel p-2 md:p-3 overflow-y-auto min-h-[10rem]">
        <div className="flex flex-wrap gap-2 md:gap-3 content-start">
          {!melds.length && !sel.length && (
            <p className="text-white/40 text-sm m-auto py-6">The table is empty — the first sets go here.</p>
          )}
          {melds.map((ids, i) => {
            const tiles = arrange(ids.map(id => TILE[id]));
            const why = whyNotMeld(tiles);
            const target = sel.length > 0;
            return (
              <div key={ids.join()} role="button" onClick={() => toSet(i)}
                className={`flex flex-col items-start gap-0.5 rounded-xl p-1 md:p-1.5 transition-colors
                  ${why && fresh ? 'bg-red-500/20 ring-2 ring-red-400' : target ? 'bg-game-gold/15 ring-2 ring-game-gold/60 cursor-pointer' : 'bg-black/15'}`}>
                <div className="flex gap-0.5 md:gap-1">
                  {tiles.map(t => (
                    <Tile key={t.id} tile={t} selected={sel.includes(t.id)} mine={fresh && mine.has(t.id)} fresh={lastPlaced.has(t.id)}
                      onClick={myTurn ? e => { e.stopPropagation(); if (sel.length && !sel.includes(t.id)) toSet(i); else tapTile(t.id); } : undefined} />
                  ))}
                </div>
                {why && fresh && <span className="text-[10px] md:text-xs text-red-200 px-0.5">{why}</span>}
              </div>
            );
          })}
          {myTurn && sel.length > 0 && (
            <button type="button" onClick={toNewSet}
              className="rounded-xl border-2 border-dashed border-game-gold text-game-gold px-3 md:px-4 min-h-[2.75rem] md:min-h-[3.5rem] flex items-center gap-1 text-sm font-semibold">
              <Plus size={16} /> New set
            </button>
          )}
        </div>
      </div>

      <div className="text-center min-h-[2.5rem]">
        <p className={`text-sm font-semibold ${error || (!shownNote && status === problem) ? 'text-red-300' : 'text-white/85'}`}>
          {error || shownNote || status}
        </p>
        <p className="text-white/50 text-xs">
          {opening && myTurn && changed ? `Your new sets: ${openingSoFar} of ${OPENING} points` : describeMove(view.lastMove, names)}
        </p>
      </div>

      {/* Your rack */}
      <div data-rack className="rounded-2xl p-2 md:p-3" style={{ background: 'linear-gradient(#7c4a1e, #5b3413)', boxShadow: 'inset 0 2px 6px rgba(0,0,0,.5)' }}>
        <div className="flex flex-wrap justify-center gap-1 md:gap-1.5 min-h-[3rem] md:min-h-[3.75rem]">
          {rack.map(t => (
            <Tile key={t.id} tile={t} size="rack" selected={sel.includes(t.id)} onClick={myTurn ? () => tapTile(t.id) : undefined} />
          ))}
          {!rack.length && <span className="text-white/60 text-sm self-center">All your tiles are on the table!</span>}
        </div>
      </div>

      {playing && (
        <div className="flex gap-2 flex-wrap justify-center">
          <div className="flex rounded-xl overflow-hidden border border-white/15 text-xs">
            {[['color', 'Colour'], ['number', 'Number']].map(([k, label]) => (
              <button key={k} onClick={() => setSortBy(k)}
                className={`px-3 min-h-[40px] ${sortBy === k ? 'bg-white/20 text-white font-semibold' : 'text-white/50'}`}>{label}</button>
            ))}
          </div>
          {myTurn && sel.some(id => mine.has(id)) && melds.flat().some(id => sel.includes(id)) && (
            <Button variant="ghost" onClick={toRack}><Undo2 size={16} className="inline -mt-0.5" /> To rack</Button>
          )}
          <Button variant="ghost" disabled={!myTurn} onClick={suggest}><Lightbulb size={16} className="inline -mt-0.5" /> Suggest</Button>
          {myTurn && changed
            ? <>
              <Button variant="ghost" onClick={reset}><RotateCcw size={16} className="inline -mt-0.5" /> Reset</Button>
              <Button variant="gold" disabled={!!problem} onClick={done}><Check size={16} className="inline -mt-0.5" /> Done</Button>
            </>
            : <Button variant="primary" disabled={!myTurn} onClick={draw}>{view.pool.length ? 'Draw a tile' : 'Pass'}</Button>}
        </div>
      )}
      {overlay}
      <TurnUpright game="Tile Rummy" />

      {!playing && last && (
        <ResultPanel>
          {view.phase === 'gameOver' ? (
            <>
              <div className="text-5xl mb-2">{view.winners.includes(0) ? '🏆' : '😊'}</div>
              <h2 className="text-2xl font-bold text-game-gold mb-1">
                {view.winners.length > 1 ? `${view.winners.map(w => names[w]).join(' & ')} win!`
                  : view.winners[0] === 0 ? 'You win!' : `${names[view.winners[0]]} wins!`}
              </h2>
            </>
          ) : null}
          <p className={`${view.phase === 'gameOver' ? 'text-white/60 text-sm' : 'text-xl font-bold text-white'} mb-3`}>
            {last.outBy == null
              ? 'The pool ran out and nobody could play: the lowest tiles left win.'
              : `${names[last.outBy]} ${last.outBy === 0 ? 'put' : 'puts'} down the last tile!`}
          </p>
          <table className="w-full text-sm text-white/80 mb-4">
            <thead><tr className="text-white/40 text-xs"><th /><th>Left in hand</th><th>Score</th>{view.rounds > 1 && <th>Total</th>}</tr></thead>
            <tbody>
              {names.map((name, i) => (
                <tr key={i} className={i === 0 ? 'font-semibold' : ''}>
                  <td className="text-left truncate max-w-[9rem]">{name}</td>
                  <td>{last.left[i]}</td>
                  <td>{last.scores[i] > 0 ? `+${last.scores[i]}` : last.scores[i]}</td>
                  {view.rounds > 1 && <td>{view.totals[i]}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          {view.phase === 'roundOver' ? (
            <Button variant="gold" className="w-full" onClick={() => onAction({ type: 'nextRound' })}>Next round</Button>
          ) : gameOverActions}
        </ResultPanel>
      )}
    </div>
  );
}
