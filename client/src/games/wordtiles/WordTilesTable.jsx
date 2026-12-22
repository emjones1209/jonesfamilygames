/**
 * WordTilesTable — the Word Tiles screen, drawn from a game view (see
 * tilesEngine.js) in which the player looking at it is seat 0. Used by the
 * single-player game and by play-together tables.
 *
 * Put a tile down by dragging it, or by tapping it and then a square. You can
 * try words out while the others are thinking.
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Shuffle, Undo2 } from 'lucide-react';
import { Button } from '../../components/Button';
import { RulesButton } from '../../components/RulesButton';
import { ResultPanel } from '../cards/GameSetup';
import { shuffle } from '../../utils/cardEngine';
import { SIZE, CENTER, SQUARES, judge, tileValue } from './tilesRules';
import { waitingFor } from './tilesEngine';

const SQUARE_LOOK = {
  d: ['bg-sky-800', '2L', 'double letter'], t: ['bg-blue-600', '3L', 'triple letter'],
  D: ['bg-rose-800', '2W', 'double word'], T: ['bg-orange-600', '3W', 'triple word'],
};
const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];
const LIFT = 44;                      // a dragged tile sits this far above your finger, so you can see it

function useRoom() {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [room, setRoom] = useState(read);
  useEffect(() => {
    const update = () => setRoom(read());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return room;
}

function describe(m, names) {
  if (!m) return '';
  const you = m.seat === 0, who = names[m.seat], s = you ? '' : 's';
  if (m.kind === 'pass') return `${who} pass${you ? '' : 'es'}.`;
  if (m.kind === 'swap') return `${who} swap${s} ${m.n === 1 ? 'a tile' : `${m.n} tiles`}.`;
  return `${who} play${s} ${m.words.map(w => w.word.toUpperCase()).join(', ')} for ${m.score}${m.all ? ': all seven tiles! 🎉' : '.'}`;
}

/**
 * @param names [you, then the others in turn order]
 * @param onSuggest () → [{ id, at, letter }] | null: shows a Suggest button
 */
export function WordTilesTable(props) {
  // (Each game starts afresh: the same tiles come round again)
  return <OneGame key={props.view.game} {...props} />;
}

function OneGame({ view: v, names, onAction, onExit, error, subtitle, reactions = {}, overlay, gameOverActions, onSuggest }) {
  const [draft, setDraft] = useState([]);              // tiles put down but not played: [{ id, at, letter }]
  const [order, setOrder] = useState([]);              // how you've arranged your rack
  const [picked, setPicked] = useState(null);          // the tile you've tapped
  const [blank, setBlank] = useState(null);            // a blank waiting for its letter: { id, at }
  const [swapping, setSwapping] = useState(null);      // ids to swap, or null
  const [passing, setPassing] = useState(false);
  const [note, setNote] = useState('');
  const [looking, setLooking] = useState(false);       // at the board, once the game's over
  const [drag, setDrag] = useState(null);              // { id, over }
  const held = useRef(null);
  const ghost = useRef(null);
  const room = useRoom();

  const wide = room.w >= 900 && room.w > room.h;
  const cell = Math.max(20, Math.floor(Math.min(room.w - (wide ? 350 : 12), room.h - (wide ? 80 : 385), 900) / SIZE - 1));
  const tileSize = Math.min(wide ? 44 : 56, Math.floor((Math.min(room.w, wide ? 330 : 700) - 40) / 7));
  const myTurn = waitingFor(v) === 0;
  const over = v.phase === 'gameOver';
  const mine = v.racks[0];
  // Someone may have taken a square you were trying: that tile goes back to your rack
  const down = draft.filter(t => mine.some(x => x.id === t.id) && !v.board[t.at]);
  const place = i => { const at = order.indexOf(i); return at < 0 ? 99 : at; };
  const rack = [...mine].sort((a, b) => place(a.id) - place(b.id)).filter(t => !down.some(d => d.id === t.id));
  const tileOf = id => mine.find(t => t.id === id);

  let worth = null, why = '';
  if (down.length) {
    try { worth = judge(v.board, down.map(t => ({ ...t, letter: tileOf(t.id).letter ?? t.letter, blank: !tileOf(t.id).letter }))).score; } catch (e) { why = e.message; }
  }

  const put = (id, at) => {
    setPicked(null);
    setNote('');
    if (v.board[at] || down.some(t => t.at === at && t.id !== id)) return;
    const before = down.find(t => t.id === id);
    if (!tileOf(id).letter && !before) { setBlank({ id, at }); return; }
    setDraft([...down.filter(t => t.id !== id), { id, at, letter: before?.letter ?? null }]);
  };
  const takeBack = id => { setDraft(down.filter(t => t.id !== id)); setPicked(null); };
  const tidy = () => { setDraft([]); setPicked(null); setNote(''); };
  const send = action => { setPicked(null); setSwapping(null); setPassing(false); setNote(''); onAction({ ...action, seat: 0 }); };
  const suggest = () => {
    const tiles = onSuggest();
    setPicked(null);
    setDraft(tiles ?? []);
    setNote(tiles ? '' : 'I can\'t find a word either: try swapping some tiles.');
  };

  // ── Dragging ──
  // Let go, even if the tile being dragged has gone from under your finger
  const dragging = !!drag;
  useEffect(() => {
    if (!dragging) return undefined;
    const drop = () => { held.current = null; setDrag(null); };
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', drop);
    return () => { window.removeEventListener('pointerup', drop); window.removeEventListener('pointercancel', drop); };
  }, [dragging]);
  const spot = e => {
    const y = e.clientY - (e.pointerType === 'mouse' ? 0 : LIFT);
    const el = document.elementFromPoint(e.clientX, y), under = document.elementFromPoint(e.clientX, e.clientY);
    const at = el?.closest('[data-at]')?.dataset.at;
    return { y, at: at == null ? null : Number(at), rackId: under?.closest('[data-rack]')?.dataset.rack ?? null };
  };
  const grab = id => ({
    onPointerDown: e => {
      if (swapping || over || e.button > 0 || drag) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      held.current = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    },
    onPointerMove: e => {
      const h = held.current;
      if (h?.pointer !== e.pointerId) return;
      if (!h.moved && Math.hypot(e.clientX - h.x, e.clientY - h.y) < 7) return;
      h.moved = true;
      const { y, at } = spot(e);
      if (drag?.id !== id || drag.over !== at) setDrag({ id, over: at, x: e.clientX, y });
      if (ghost.current) ghost.current.style.transform = `translate(${e.clientX}px, ${y}px) translate(-50%, -50%)`;
    },
    onPointerUp: e => {
      const h = held.current;
      if (h?.pointer !== e.pointerId) return;
      held.current = null;
      setDrag(null);
      const onBoard = down.some(t => t.id === id);
      if (!h.moved) {
        if (onBoard) takeBack(id); else setPicked(p => (p === id ? null : id));
        return;
      }
      const { at, rackId } = spot(e);
      if (at != null) { put(id, at); return; }
      if (onBoard) takeBack(id);
      if (rackId != null && Number(rackId) !== id) {
        const ids = rack.map(t => t.id).filter(x => x !== id), to = rack.findIndex(t => t.id === Number(rackId));
        ids.splice(to, 0, id);
        setOrder(ids);
      }
    },
    onPointerCancel: () => { held.current = null; setDrag(null); },
    style: { touchAction: 'none' },
  });

  const status = over ? 'The game is over.' : !myTurn ? `${names[waitingFor(v)]} is thinking…`
    : swapping ? 'Tap the tiles you want to swap. It takes your turn.'
      : why || (worth != null ? '' : picked != null ? 'Now tap a square.' : 'Your turn: make a word.');

  const board = (
    <div className="grid rounded-lg overflow-hidden bg-black/60 gap-px p-px shrink-0" style={{ gridTemplateColumns: `repeat(${SIZE}, ${cell}px)` }}>
      {v.board.map((t, at) => {
        const mineHere = down.find(d => d.at === at);
        const [look, label, says] = SQUARE_LOOK[SQUARES[at]] ?? ['bg-emerald-950', '', 'empty'];
        const fresh = v.last?.cells?.includes(at);
        return (
          <div key={at} data-at={at} role="button" tabIndex={-1} style={{ width: cell, height: cell }}
            aria-label={`Row ${Math.floor(at / SIZE) + 1}, column ${(at % SIZE) + 1}: ${t ? t.letter : mineHere ? 'your tile' : says}`}
            onClick={() => { if (picked != null && !t && !mineHere) put(picked, at); }}
            className={`flex items-center justify-center font-bold ${look} ${drag?.over === at && !t ? 'ring-2 ring-inset ring-white' : ''} ${picked != null && !t ? 'cursor-pointer' : ''}`}>
            {t ? <Tile tile={t} size={cell} fresh={fresh} />
              : mineHere ? <Tile tile={{ ...tileOf(mineHere.id), letter: tileOf(mineHere.id).letter ?? mineHere.letter, blank: !tileOf(mineHere.id).letter }} size={cell} trying faded={drag?.id === mineHere.id} {...grab(mineHere.id)} />
                : <span className="text-white/60 pointer-events-none" style={{ fontSize: cell * 0.36 }}>{at === CENTER ? '★' : label}</span>}
          </div>
        );
      })}
    </div>
  );

  const players = (
    <div className={wide ? 'flex flex-col gap-1.5' : 'flex flex-wrap justify-center gap-1.5'}>
      {names.slice(0, v.players).map((n, seat) => (
        <div key={seat} className={`flex items-center gap-2 text-sm px-3 py-1.5 rounded-full ${waitingFor(v) === seat ? 'bg-game-gold text-game-bg font-bold' : 'bg-white/10 text-white/80'}`}>
          <span className={wide ? 'flex-1 truncate' : ''}>{n}</span>
          {reactions[seat] && <span>{reactions[seat]}</span>}
          {!v.bag.length && !over && <span className="opacity-70 text-xs">{v.racks[seat].length} left</span>}
          <b className="tabular-nums">{v.scores[seat]}</b>
        </div>
      ))}
    </div>
  );

  const controls = (
    <div className="flex flex-col items-center gap-2 w-full">
      <div className="text-center min-h-[2.75rem]">
        <p className={`font-semibold leading-tight ${error ? 'text-red-300' : myTurn ? 'text-game-gold' : 'text-white/85'}`}>{error || note || status}</p>
        <p className="text-white/60 text-sm leading-tight">{describe(v.last, names)}</p>
      </div>
      <div className="flex justify-center gap-1 rounded-xl bg-amber-950/70 p-1.5" style={{ minHeight: tileSize + 12, minWidth: tileSize * 7 + 36 }}>
        {rack.map(t => (
          <Tile key={t.id} tile={t} size={tileSize} data-rack={t.id} picked={picked === t.id || !!swapping?.includes(t.id)} faded={drag?.id === t.id} button {...grab(t.id)}
            onClick={swapping ? () => setSwapping(swapping.includes(t.id) ? swapping.filter(x => x !== t.id) : [...swapping, t.id]) : undefined}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!swapping) setPicked(p => (p === t.id ? null : t.id)); } }} />
        ))}
      </div>
      {over ? looking && <Button variant="gold" onClick={() => setLooking(false)}>See the scores</Button> : swapping ? (
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => setSwapping(null)}>Cancel</Button>
          <Button variant="gold" disabled={!myTurn || !swapping.length} onClick={() => send({ type: 'swap', ids: swapping })}>Swap {swapping.length || ''}</Button>
        </div>
      ) : (
        <>
          <div className="flex gap-2 justify-center">
            <Button variant="ghost" className="!px-4" onClick={() => setOrder(shuffle(mine.map(t => t.id)))} aria-label="Shuffle your tiles"><Shuffle size={20} /></Button>
            <Button variant="ghost" className="!px-4" disabled={!down.length} onClick={tidy} aria-label="Take your tiles back"><Undo2 size={20} /></Button>
            <Button variant="gold" disabled={!myTurn || worth == null} onClick={() => send({ type: 'place', tiles: down })}>{worth == null ? 'Play' : `Play for ${worth}`}</Button>
          </div>
          <div className="flex gap-2 justify-center">
            {onSuggest && <Small disabled={!myTurn} onClick={suggest}>💡 Suggest</Small>}
            <Small disabled={!myTurn || !v.bag.length} onClick={() => { tidy(); setPassing(false); setSwapping([]); }}>Swap tiles</Small>
            <Small disabled={!myTurn} onClick={() => { if (passing) { tidy(); send({ type: 'pass' }); } else { setPassing(true); setTimeout(() => setPassing(false), 2500); } }}>{passing && myTurn ? 'Sure? Pass' : 'Pass'}</Small>
          </div>
        </>
      )}
    </div>
  );

  const dragged = drag && tileOf(drag.id);
  return (
    <div className="min-h-screen bg-gradient-to-br from-game-bg to-emerald-950 p-1.5 flex flex-col items-center gap-2 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games"><ArrowLeft size={20} /></button>
          <RulesButton game="wordtiles" title="Word Tiles" />
        </div>
        <div className="text-white/80 text-sm font-semibold">Word Tiles{subtitle ? ` · ${subtitle}` : ''}</div>
        <div className="text-white/60 text-xs pr-1">{v.bag.length} in the bag</div>
      </header>

      {wide ? (
        <div className="flex gap-4 items-start justify-center w-full">
          {board}
          <div className="w-[320px] flex flex-col gap-3">
            {players}
            {controls}
            <Moves log={v.log} names={names} />
          </div>
        </div>
      ) : <>{players}{board}{controls}<div className="h-14" /></>}

      {dragged && (
        <div ref={ghost} className="fixed left-0 top-0 z-50 pointer-events-none" style={{ transform: `translate(${drag.x}px, ${drag.y}px) translate(-50%, -50%)` }}>
          <Tile tile={{ ...dragged, letter: dragged.letter ?? down.find(t => t.id === drag.id)?.letter ?? null, blank: !dragged.letter }} size={Math.max(cell, 36)} trying />
        </div>
      )}

      {blank && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setBlank(null)}>
          <div className="card-panel max-w-md" onClick={e => e.stopPropagation()}>
            <p className="text-white font-bold text-center mb-3">What letter is your blank?</p>
            <div className="grid grid-cols-6 gap-2">
              {LETTERS.map(letter => (
                <button key={letter} type="button" onClick={() => { setDraft([...down, { ...blank, letter }]); setBlank(null); }}
                  className="w-12 h-12 rounded-lg bg-amber-100 text-slate-900 text-xl font-bold uppercase active:scale-95">{letter}</button>
              ))}
            </div>
          </div>
        </div>
      )}
      {overlay}

      {over && !looking && (
        <ResultPanel>
          <div className="text-5xl mb-2">{v.winners.includes(0) ? '🏆' : '🔤'}</div>
          <h2 className="text-2xl font-bold text-game-gold mb-3">
            {v.winners.length > 1 ? `It's a tie: ${v.winners.map(i => names[i]).join(' & ')}!` : `${names[v.winners[0]]} ${v.winners[0] === 0 ? 'win' : 'wins'}!`}
          </h2>
          <div className="flex flex-col gap-1 mb-3 text-sm">
            {names.slice(0, v.players).map((n, seat) => (
              <div key={seat} className={`flex justify-between rounded-lg px-3 py-1.5 ${v.winners.includes(seat) ? 'bg-game-gold/20 text-white' : 'bg-white/5 text-white/80'}`}>
                <span>{n}{v.leftover[seat] ? <span className="text-white/50"> · {v.leftover[seat] > 0 ? `+${v.leftover[seat]} from the others' tiles` : `${v.leftover[seat]} for tiles left`}</span> : ''}</span>
                <b>{v.scores[seat]}</b>
              </div>
            ))}
          </div>
          <Button variant="ghost" className="w-full mb-3" onClick={() => setLooking(true)}>Look at the board</Button>
          {gameOverActions}
        </ResultPanel>
      )}
    </div>
  );
}

function Tile({ tile, size, fresh, trying, picked, faded, button, className = '', style, ...rest }) {
  const value = tileValue(tile);
  return (
    <div role={button ? 'button' : undefined} tabIndex={button ? 0 : undefined} aria-label={button ? (tile.letter ?? 'blank') : undefined} aria-pressed={button ? !!picked : undefined} {...rest}
      className={`relative flex items-center justify-center rounded-[14%] font-bold uppercase leading-none shadow ${trying ? 'bg-yellow-300' : fresh ? 'bg-amber-200' : 'bg-amber-100'}
        ${tile.blank ? 'text-rose-700' : 'text-slate-900'} ${picked ? 'ring-4 ring-game-gold -translate-y-1' : ''} ${faded ? 'opacity-30' : ''} ${button || trying ? 'cursor-grab' : ''} ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.56, ...style }}>
      {tile.letter ?? ''}
      {value > 0 && size >= 24 && <span className="absolute bottom-[4%] right-[7%] font-semibold" style={{ fontSize: Math.max(7, size * 0.24) }}>{value}</span>}
    </div>
  );
}

function Small({ children, ...rest }) {
  return <button type="button" className="px-3 min-h-[44px] rounded-xl bg-white/10 text-white/85 text-sm font-semibold active:scale-95 disabled:opacity-40" {...rest}>{children}</button>;
}

function Moves({ log, names }) {
  if (!log.length) return null;
  return (
    <div className="rounded-xl bg-black/25 p-3 text-sm max-h-48 overflow-y-auto flex flex-col gap-0.5">
      {[...log].reverse().map((e, i) => (
        <div key={log.length - i} className="flex justify-between gap-2 text-white/75">
          <span className="truncate">{names[e.seat]}: {e.kind === 'place' ? <b className="uppercase text-white">{e.word}</b> : e.kind === 'swap' ? 'swapped tiles' : 'passed'}</span>
          {e.score > 0 && <span className="tabular-nums">{e.score}</span>}
        </div>
      ))}
    </div>
  );
}
