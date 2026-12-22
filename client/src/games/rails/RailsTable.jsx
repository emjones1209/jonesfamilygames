/**
 * RailsTable — the Scenic Rails screen, drawn from a game view (see
 * railsEngine.js) in which the player looking at it is seat 0. Used by the
 * single-player game and by play-together tables.
 */
import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { motion } from 'framer-motion';
import { Button } from '../../components/Button';
import { RulesButton } from '../../components/RulesButton';
import { PLACES, ROUTES, TRIPS } from './parks';
import { CARDS, POINTS, WILD, LONGEST_BONUS, waitingOn, waysToPay, blocked, countCards, cardsLeft, tripMade, mustKeep, mustPass } from './railsEngine';
import { MapBoard } from './MapBoard';
import { PAINT, TRAINS } from './paint';

// (A letter on each card too, for anyone who finds some of the colours hard to tell apart)
const LETTER = { red: 'R', orange: 'O', yellow: 'Y', green: 'G', blue: 'B', pink: 'P', black: 'K', white: 'W', wild: '★' };
const nameOf = c => (c === WILD ? 'wild' : c);
const ink = c => (['black', 'blue', 'red'].includes(c) ? '#fff' : '#0f172a');
const paint = c => (c === WILD ? { background: 'linear-gradient(115deg,#ef4444,#fb923c 22%,#fde047 40%,#22c55e 60%,#3b82f6 80%,#a855f7)', color: '#fff', textShadow: '0 1px 3px #000' } : { background: PAINT[c], color: ink(c) });
const tripName = id => `${PLACES[TRIPS[id].a].name} – ${PLACES[TRIPS[id].b].name}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function TrainCard({ card, count, onClick, disabled, label, fresh }) {
  return (
    <motion.button type="button" onClick={onClick} disabled={disabled} aria-label={label} initial={fresh ? { y: -14, scale: 1.12 } : false} animate={{ y: 0, scale: 1 }}
      className={`relative rounded-lg border-2 h-12 md:h-14 flex-1 min-w-0 max-w-[72px] font-black text-lg shadow ${fresh ? 'border-game-gold' : 'border-white/40'} ${onClick ? 'active:scale-95 disabled:opacity-40' : ''}`} style={paint(card)}>
      {LETTER[card]}
      {count !== undefined && <span className="absolute -top-2 -right-1.5 min-w-[22px] h-[22px] px-1 rounded-full bg-slate-900 text-white text-xs flex items-center justify-center border border-white/50" style={{ textShadow: 'none' }}>{count}</span>}
    </motion.button>
  );
}

/** A trip: its places and points. mark: ✅ made, or a tick box when choosing. */
function TripRow({ id, on, onClick, mark }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm min-h-[44px] ${on ? 'bg-violet-300 text-slate-900' : 'bg-white/10 text-white'}`}>
      <span className="w-5 text-center font-bold">{mark}</span>
      <span className="flex-1 leading-tight">{tripName(id)}</span><b>{TRIPS[id].points}</b>
    </button>
  );
}

/** What just happened, in words. */
function lastWords({ last }, names) {
  if (!last) return '';
  const you = last.seat === 0, who = names[last.seat], verb = (a, b) => (you ? a : b);
  switch (last.type) {
    case 'draw': return `${who} took ${last.card ? `a ${nameOf(last.card)} card` : 'a card from the deck'}.`;
    case 'lay': return `${who} laid ${PLACES[ROUTES[last.route].a].name} – ${PLACES[ROUTES[last.route].b].name} for ${plural(last.points, 'point')}.`;
    case 'trips': return `${who} ${verb('are', 'is')} choosing more trips.`;
    case 'keep': return `${who} kept ${plural(last.n, 'trip')}.`;
    default: return `${who} passed.`;
  }
}

export function RailsTable({ view, names, onAction, onExit, error, subtitle, reactions = {}, overlay, gameOverActions }) {
  const v = view;
  const [route, setRoute] = useState(null);           // the track you've tapped
  const [trip, setTrip] = useState(null);             // the trip you've tapped, to see it on the map
  const [keep, setKeep] = useState({ key: '', ids: [] });
  const [lookAt, setLookAt] = useState(null);         // at the end: whose longest line to show
  const over = v.phase === 'gameOver';
  const myTurn = v.phase === 'playing' && v.turn === 0;
  const offer = v.offers[0];
  const have = countCards(v.hands[0]);
  const free = myTurn && !offer;                      // your turn, with everything still to choose from
  const can = new Set(free && !v.drawn ? ROUTES.filter(r => waysToPay(v, 0, r.id).length).map(r => r.id) : []);
  const seats = v.hands.map((_, i) => i);
  const send = action => { setRoute(null); onAction({ ...action, seat: 0 }); };

  const offerKey = offer?.join() ?? '', kept = keep.key === offerKey ? keep.ids : [];
  const least = Math.min(mustKeep(v), offer?.length ?? 0);
  const toggleKeep = id => { setTrip(id); setKeep({ key: offerKey, ids: kept.includes(id) ? kept.filter(x => x !== id) : [...kept, id] }); };

  const waiting = waitingOn(v).filter(i => i !== 0);
  const status = over ? '' : offer ? `Keep at least ${least === 2 ? 'two' : 'one'} of these trips.`
    : v.phase === 'choosing' ? `Waiting for ${waiting.map(i => names[i]).join(' and ')} to choose their trips…`
      : !myTurn ? `${names[v.turn]} is thinking…`
        : v.drawn ? 'Take your second card.'
          : 'Your turn: take cards, lay a track, or get more trips.';
  const news = [v.turnsLeft !== null && !over ? `Last turns! ${plural(v.turnsLeft, 'turn')} to go.` : '', v.got ? `You drew ${v.got === WILD ? 'a wild card' : nameOf(v.got)}.` : lastWords(v, names)].filter(Boolean).join(' ');

  const picked = route !== null ? ROUTES[route] : null;
  const ways = picked && free && !v.drawn ? waysToPay(v, 0, route) : [];
  const whyNot = picked && v.owner[route] === null && (blocked(v, 0, route) ?? (!ways.length && free && !v.drawn ? (picked.color ? `You have ${have[picked.color]} ${picked.color} and ${have[WILD]} wild.` : 'You don\'t have enough of one color yet.') : null));
  const looking = trip !== null ? [TRIPS[trip].a, TRIPS[trip].b] : [];

  const panel = 'rounded-2xl bg-white/5 border border-white/10 p-3';
  return (
    <div className="min-h-screen bg-gradient-to-br from-game-bg to-sky-950 p-2 md:p-3 flex flex-col gap-2 select-none">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games"><ArrowLeft size={20} /></button>
          <RulesButton game="rails" title="Scenic Rails" />
        </div>
        <div className="text-white/80 text-sm font-semibold">Scenic Rails{subtitle ? ` · ${subtitle}` : ''}</div>
        <div className="text-white/60 text-xs text-right">{cardsLeft(v)} cards<br />{v.pile.length} trips left</div>
      </header>

      <div className="flex-1 flex flex-col landscape:flex-row gap-2 md:gap-3">
        <div className="landscape:flex-1 min-w-0 flex flex-col gap-2">
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${v.players}, minmax(0, 1fr))` }}>
            {seats.map(i => (
              <div key={i} className={`rounded-xl px-2 py-1 border-2 text-white text-xs ${waitingOn(v).includes(i) ? 'border-game-gold bg-white/10' : 'border-transparent bg-white/5'}`}>
                <div className="flex items-center gap-1 text-sm font-semibold">
                  <span className="rounded px-1 text-[11px] text-slate-900" style={{ background: TRAINS[i].color }}>{TRAINS[i].mark}</span>
                  <span className="truncate">{names[i]}</span>{reactions[i] && <span>{reactions[i]}</span>}{v.wins[i] > 0 && <span className="text-game-gold">🏆{v.wins[i]}</span>}
                  <b className="ml-auto text-base">{v.scores[i]}</b>
                </div>
                <div className="flex gap-2 text-white/70"><span title="Trains left">🚃{v.trains[i]}</span><span title="Cards">🎴{v.hands[i].length}</span><span title="Trips">🎫{v.trips[i].length}</span></div>
              </div>
            ))}
          </div>
          {/* On a phone the map is wider than the screen: slide it along */}
          <div className="rounded-2xl bg-sky-200 overflow-x-auto border-2 border-white/20">
            <div className="min-w-[700px]">
              <MapBoard owner={v.owner} can={can} chosen={route} latest={v.last?.type === 'lay' ? v.last.route : null} shown={looking} line={over && lookAt !== null ? v.result.lines[lookAt] : null}
                onPick={over ? undefined : id => setRoute(id === route ? null : id)} />
            </div>
          </div>
          <div className="text-center min-h-[2.75rem]">
            <p className={`font-semibold ${error ? 'text-red-300' : myTurn || offer ? 'text-game-gold' : 'text-white/80'}`} role="status">{error || status}</p>
            <p className={`text-xs ${v.turnsLeft !== null && !over ? 'text-amber-300' : 'text-white/50'}`}>{news}</p>
          </div>
        </div>

        <div className="landscape:w-[320px] shrink-0 grid gap-2 content-start md:portrait:grid-cols-2">
          {over ? <Results v={v} names={names} lookAt={lookAt} setLookAt={setLookAt} actions={gameOverActions} />
            : offer ? (
              <div className={`${panel} flex flex-col gap-2 md:portrait:col-span-2 md:portrait:max-w-md md:portrait:w-full md:portrait:justify-self-center`}>
                <h2 className="text-white font-semibold text-sm">🎫 Which trips will you keep?</h2>
                {offer.map(id => <TripRow key={id} id={id} on={trip === id} mark={kept.includes(id) ? '☑' : '☐'} onClick={() => toggleKeep(id)} />)}
                <p className="text-white/50 text-xs">Each scores its points if you join both places by the end, but costs you as many if you don&apos;t.</p>
                <Button variant="gold" disabled={kept.length < least} onClick={() => { setTrip(null); send({ type: 'keep', trips: kept }); }}>Keep {kept.length || 'these'}</Button>
              </div>
            ) : picked ? (
              <div className={`${panel} flex flex-col gap-2`}>
                <div className="flex justify-between gap-2 text-white">
                  <div><b>{PLACES[picked.a].name} – {PLACES[picked.b].name}</b><p className="text-white/60 text-sm">{picked.n} {picked.color ?? 'of any one color'} · {plural(POINTS[picked.n], 'point')}</p></div>
                  <button type="button" onClick={() => setRoute(null)} className="text-white/50 min-w-[44px] min-h-[44px]" aria-label="Close">✕</button>
                </div>
                {v.owner[route] !== null ? <p className="text-white/70 text-sm">Laid by {v.owner[route] === 0 ? 'you' : names[v.owner[route]]}.</p>
                  : ways.length ? ways.map(w => (
                    <Button key={w.color} variant="gold" className="!min-h-[44px]" onClick={() => send({ type: 'lay', route, color: w.color })}>
                      Lay it: {[w.color !== WILD && `${picked.n - w.wild} ${w.color}`, w.wild && `${w.wild} wild`].filter(Boolean).join(' + ')}
                    </Button>
                  )) : <p className="text-white/70 text-sm">{whyNot ?? (v.drawn ? 'Take your second card first.' : 'Wait for your turn.')}</p>}
              </div>
            ) : (
              <div className={`${panel} flex flex-col gap-2`}>
                <h2 className="text-white font-semibold text-sm">Take cards</h2>
                <div className="flex gap-1.5">
                  {v.open.map((c, i) => (c ? (
                    <TrainCard key={`${i}-${c}-${v.moveNo}`} card={c} onClick={() => send({ type: 'draw', from: i })} disabled={!free || (c === WILD && v.drawn > 0)} label={`Take the ${nameOf(c)} card`} />
                  ) : <div key={i} className="flex-1 max-w-[72px] h-12 md:h-14 rounded-lg border-2 border-dashed border-white/15" />))}
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" className="flex-1 !px-2 !min-h-[48px]" onClick={() => send({ type: 'draw', from: 'deck' })} disabled={!free || !cardsLeft(v)}>From the deck</Button>
                  <Button variant="ghost" className="flex-1 !px-2 !min-h-[48px]" onClick={() => send({ type: 'trips' })} disabled={!free || v.drawn > 0 || !v.pile.length}>More trips</Button>
                </div>
                {free && mustPass(v, 0) && <Button variant="gold" onClick={() => send({ type: 'pass' })}>Pass</Button>}
                <p className="text-white/40 text-xs">Tap a track on the map to lay it.{can.size > 0 && ` You have the cards for ${can.size === 1 ? 'one: it has' : `${can.size}: they have`} a dark edge.`}</p>
              </div>
            )}
          {!over && (
            <>
              <div className={panel}>
                <h2 className="text-white font-semibold text-sm mb-2">Your cards ({v.hands[0].length})</h2>
                <div className="flex flex-wrap gap-x-2 gap-y-2.5 pr-1 pt-1">
                  {CARDS.filter(c => have[c]).map(c => <div key={c} className="w-[52px] flex"><TrainCard card={c} count={have[c]} fresh={v.got === c} label={`${have[c]} ${nameOf(c)}`} /></div>)}
                </div>
              </div>
              {v.trips[0].length > 0 && (
                <div className={`${panel} flex flex-col gap-1.5 md:portrait:col-span-2`}>
                  <h2 className="text-white font-semibold text-sm">Your trips <span className="text-white/40 font-normal">(tap to see on the map)</span></h2>
                  <div className="grid gap-1.5 md:portrait:grid-cols-2">{v.trips[0].map(id => <TripRow key={id} id={id} on={trip === id} mark={v.phase !== 'choosing' && tripMade(v, 0, id) ? '✅' : '·'} onClick={() => setTrip(trip === id ? null : id)} />)}</div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {overlay}
    </div>
  );
}

/** How it all added up. It sits beside the map, so you can still look at what everyone built. */
function Results({ v, names, lookAt, setLookAt, actions }) {
  const { rows, order } = v.result;
  const signed = n => (n > 0 ? `+${n}` : n);
  return (
    <div className="card-panel !p-4 flex flex-col gap-3 md:portrait:col-span-2">
      <div className="text-center">
        <div className="text-4xl">{v.winner === 0 ? '🏆' : '🚂'}</div>
        <h2 className="text-2xl font-bold text-game-gold">{v.winner === 0 ? 'You win!' : `${names[v.winner]} wins!`}</h2>
      </div>
      <table className="w-full text-white text-sm text-right">
        <thead><tr className="text-white/50 text-xs"><th /><th>Track</th><th>Trips</th><th>Line</th><th>Total</th></tr></thead>
        <tbody>
          {order.map(i => (
            <tr key={i} className={i === 0 ? 'bg-white/10' : ''}>
              <td className="text-left py-1 pl-1 font-semibold"><span className="rounded px-1 mr-1 text-[11px] text-slate-900" style={{ background: TRAINS[i].color }}>{TRAINS[i].mark}</span>{names[i]}</td>
              <td>{rows[i].tracks}</td><td>{signed(rows[i].trips)}</td><td>{rows[i].longest ? `+${LONGEST_BONUS}` : '·'}</td><td className="font-black pr-1">{rows[i].total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap gap-1.5">
        {order.map(i => (
          <button key={i} type="button" onClick={() => setLookAt(lookAt === i ? null : i)} aria-pressed={lookAt === i}
            className={`rounded-lg px-2 min-h-[40px] text-xs ${lookAt === i ? 'bg-game-gold text-game-bg font-bold' : 'bg-white/10 text-white'}`}>{i === 0 ? 'Your' : `${names[i]}'s`} longest line: {rows[i].line}</button>
        ))}
      </div>
      <ul className="text-xs text-white/70 grid gap-0.5">
        {order.map(i => <li key={i}><b className="text-white">{names[i]}:</b> {v.trips[i].map(id => `${tripMade(v, i, id) ? '✅' : '❌'} ${tripName(id)} (${TRIPS[id].points})`).join(', ')}</li>)}
      </ul>
      {actions}
    </div>
  );
}
