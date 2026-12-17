/**
 * TycoonTable — the Tycoon Town screen, drawn from a game view (see
 * tycoonEngine.js) in which the player looking at it is seat 0. Used by the
 * single-player game and by play-together tables.
 *
 * The board fills the screen (the left side on a sideways iPad); what to do
 * next is in its middle: roll, buy or pass, pay, end your turn. Tap any space
 * to see it — your own streets have buttons to build, sell, mortgage or pay
 * off. Trade opens a deal with another player.
 */
import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Handshake, X } from 'lucide-react';
import { Button } from '../../components/Button';
import { RulesButton } from '../../components/RulesButton';
import { ResultPanel } from '../cards/GameSetup';
import {
  SPACES, CARDS, DECK_NAME, BAIL, MAX_HOUSES, houseCost, mortgageValue, unmortgageCost, spaceColor, isBuyable,
} from './tycoonBoard';
import {
  waitingFor, manageProblem, tradeProblem, describeEvent, ownedBy, rentFor, netWorth, maxRaise, setHasHouses,
} from './tycoonEngine';

const BG = 'from-game-bg to-emerald-950';
const TOKENS = ['🐶', '🐱', '🐰', '🦊'];
const SEAT_COLORS = ['#f59e0b', '#38bdf8', '#f472b6', '#a3e635'];
const ICONS = { payday: '💰', card: null, tax: '🧾', timeout: '⏰', park: '🧺', gotimeout: '🚨', bus: '🚌' };

/** Where space `i` goes on an 11×11 grid: Payday at the bottom right, then clockwise. */
function cellOf(i) {
  if (i <= 10) return { row: 11, col: 11 - i };
  if (i <= 20) return { row: 11 - (i - 10), col: 1 };
  if (i <= 30) return { row: 1, col: 1 + (i - 20) };
  return { row: 1 + (i - 30), col: 11 };
}
/** Which side of the board a space is on (its colour band goes on the inner edge). */
const sideOf = i => (i % 10 === 0 ? 'corner' : i < 10 ? 'bottom' : i < 20 ? 'left' : i < 30 ? 'top' : 'right');
const shortName = sp => (sp.kind === 'bus' ? sp.name.split(' ')[0] : sp.kind === 'street' ? sp.name.split(' ')[0] : sp.name);
const cash = n => `$${n}`;

function Space({ i, view, selected, onTap }) {
  const sp = SPACES[i];
  const side = sideOf(i);
  const band = spaceColor(i);
  const owner = view.owner[i];
  const h = view.houses[i];
  const here = view.pos.map((p, seat) => (p === i && !view.out[seat] ? seat : -1)).filter(x => x >= 0);
  const icon = sp.kind === 'card' ? (sp.deck === 'lucky' ? '🍀' : '💌') : sp.kind === 'utility' ? sp.emoji : ICONS[sp.kind];
  const bandStyle = {
    bottom: { top: 0, left: 0, right: 0, height: '22%' },
    top: { bottom: 0, left: 0, right: 0, height: '22%' },
    left: { top: 0, bottom: 0, right: 0, width: '22%' },
    right: { top: 0, bottom: 0, left: 0, width: '22%' },
  }[side];
  const { row, col } = cellOf(i);
  return (
    <button type="button" onClick={() => onTap(i)} aria-label={sp.name}
      className="relative overflow-hidden flex flex-col items-center justify-center text-center leading-tight"
      style={{
        gridRow: row, gridColumn: col,
        background: view.mortgaged[i] ? '#cbd5e1' : '#f8f5ea',
        color: '#1f2937',
        outline: selected ? '3px solid #facc15' : 'none', outlineOffset: -2, zIndex: selected ? 2 : 1,
        boxShadow: owner != null ? `inset 0 0 0 0.45vmin ${SEAT_COLORS[owner]}` : 'inset 0 0 0 1px #9ca3af',
      }}>
      {band && <span className="absolute" style={{ ...bandStyle, background: band }}>
        {/* Houses (or a tower) on the colour band */}
        {h > 0 && (
          <span className={`absolute inset-0 flex ${side === 'left' || side === 'right' ? 'flex-col' : ''} items-center justify-center text-[1.4vmin] leading-none`}>
            {h === MAX_HOUSES ? '🏢' : '🏠'.repeat(h)}
          </span>
        )}
      </span>}
      <span className={`flex flex-col items-center ${side === 'bottom' ? 'mt-[22%]' : side === 'top' ? 'mb-[22%]' : side === 'left' ? 'mr-[22%]' : side === 'right' ? 'ml-[22%]' : ''}`}>
        {icon && <span className={side === 'corner' ? 'text-[3.2vmin]' : 'text-[2vmin]'}>{icon}</span>}
        <span className={`font-semibold ${side === 'corner' ? 'text-[1.4vmin]' : 'text-[1.05vmin]'} px-[0.2vmin]`}>{shortName(sp)}</span>
        {sp.price && <span className="text-[1vmin] opacity-70">{view.mortgaged[i] ? 'mortgaged' : cash(sp.price)}</span>}
        {sp.kind === 'tax' && <span className="text-[1vmin] opacity-70">{cash(sp.amount)}</span>}
      </span>
      {here.length > 0 && (
        <span className="absolute inset-0 flex flex-wrap items-center justify-center content-center gap-[0.2vmin] pointer-events-none">
          {here.map(seat => (
            <motion.span key={seat} layoutId={`token${seat}`} transition={{ type: 'spring', stiffness: 260, damping: 26 }}
              className="rounded-full flex items-center justify-center text-[2.1vmin] w-[3.3vmin] h-[3.3vmin]"
              style={{ background: SEAT_COLORS[seat], boxShadow: '0 1px 3px rgba(0,0,0,.6)', border: view.turn === seat ? '2px solid white' : 'none' }}>
              {TOKENS[seat]}
            </motion.span>
          ))}
        </span>
      )}
    </button>
  );
}

function Die({ n }) {
  const dots = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }[n] ?? [];
  return (
    <span className="grid grid-cols-3 grid-rows-3 w-9 h-9 md:w-11 md:h-11 rounded-lg bg-white p-1 shadow-md">
      {Array.from({ length: 9 }, (_, k) => (
        <span key={k} className="flex items-center justify-center">{dots.includes(k) && <span className="w-1.5 h-1.5 md:w-2 md:h-2 rounded-full bg-gray-900" />}</span>
      ))}
    </span>
  );
}

/** The details of one space, with your own street's buttons. */
function SpaceInfo({ i, view, names, myTurn, onAction, say, onClose }) {
  const sp = SPACES[i];
  const owner = view.owner[i];
  const mine = owner === 0;
  const btn = (type, label) => {
    const why = manageProblem(view, 0, type, i);
    return (
      <button key={type} type="button" onClick={() => (why ? say(why) : onAction({ type, seat: 0, space: i }))}
        className={`rounded-xl px-3 min-h-[40px] text-sm font-semibold ${why ? 'bg-white/5 text-white/35' : 'bg-white/15 text-white hover:bg-white/25'}`}>{label}</button>
    );
  };
  return (
    <div className="card-panel p-3 relative">
      <button onClick={onClose} className="absolute top-2 right-2 text-white/40 hover:text-white p-1" aria-label="Close"><X size={16} /></button>
      <div className="flex items-center gap-2 mb-1 pr-6">
        {spaceColor(i) && <span className="w-4 h-4 rounded" style={{ background: spaceColor(i) }} />}
        <span className="text-white font-bold">{sp.name}</span>
      </div>
      {!isBuyable(i) ? (
        <p className="text-white/60 text-sm">{{
          payday: 'Collect $200 every time you pass or land here.',
          card: `Draw a ${DECK_NAME[sp.deck]} card.`,
          tax: `Pay $${sp.amount} to the bank.`,
          timeout: 'Just visiting — unless you were sent here.',
          park: 'A free rest. Nothing happens here.',
          gotimeout: 'Go straight to Time Out. You don\'t pass Payday.',
        }[sp.kind]}</p>
      ) : (
        <>
          <p className="text-white/60 text-xs mb-2">
            {owner == null ? `For sale: ${cash(sp.price)}` : `Owned by ${names[owner]}`}
            {view.mortgaged[i] && ' · mortgaged'}
            {owner != null && !view.mortgaged[i] && sp.kind !== 'utility' && ` · rent now ${cash(rentFor(view, i))}`}
          </p>
          {sp.kind === 'street' && (
            <table className="w-full text-xs text-white/70 mb-2">
              <tbody>
                {['Rent', 'Whole set', '1 house', '2 houses', '3 houses', '4 houses', 'Tower'].map((label, k) => {
                  const rent = k === 0 ? sp.rent[0] : k === 1 ? sp.rent[0] * 2 : sp.rent[k - 1];
                  const now = owner != null && (view.houses[i] ? view.houses[i] === k - 1 : k === 0);
                  return <tr key={label} className={now ? 'text-game-gold font-semibold' : ''}><td>{label}</td><td className="text-right">{cash(rent)}</td></tr>;
                })}
              </tbody>
            </table>
          )}
          {sp.kind === 'bus' && <p className="text-white/60 text-xs mb-2">Rent $25, $50, $100 or $200 for owning 1, 2, 3 or all 4 stations.</p>}
          {sp.kind === 'utility' && <p className="text-white/60 text-xs mb-2">Rent is 4× the dice — 10× if one player owns both utilities.</p>}
          <p className="text-white/40 text-xs mb-2">
            {sp.kind === 'street' && `Houses ${cash(houseCost(i))} each (sell back for half). `}Mortgage {cash(mortgageValue(i))}, pay off {cash(unmortgageCost(i))}.
          </p>
          {mine && myTurn && (
            <div className="flex flex-wrap gap-1.5">
              {sp.kind === 'street' && btn('build', view.houses[i] === MAX_HOUSES - 1 ? `🏢 Tower −${cash(houseCost(i))}` : `🏠 Build −${cash(houseCost(i))}`)}
              {sp.kind === 'street' && view.houses[i] > 0 && btn('sell', `Sell +${cash(houseCost(i) / 2)}`)}
              {view.mortgaged[i] ? btn('unmortgage', `Pay off −${cash(unmortgageCost(i))}`) : btn('mortgage', `Mortgage +${cash(mortgageValue(i))}`)}
            </div>
          )}
          {mine && !myTurn && <p className="text-white/40 text-xs">You can build or mortgage on your turn.</p>}
        </>
      )}
    </div>
  );
}

/** Choose what to swap with another player. */
function TradeMaker({ view, names, onAction, onClose }) {
  const others = names.map((_, seat) => seat).filter(seat => seat > 0 && !view.out[seat]);
  const [to, setTo] = useState(others[0]);
  const [give, setGive] = useState([]);
  const [get, setGet] = useState([]);
  const [giveCash, setGiveCash] = useState(0);
  const [getCash, setGetCash] = useState(0);
  const tradable = seat => ownedBy(view, seat).filter(i => !setHasHouses(view, i));
  const offer = { from: 0, to, give: { spaces: give, cash: giveCash }, get: { spaces: get, cash: getCash } };
  const why = tradeProblem(view, offer);
  const toggle = (list, set, i) => set(list.includes(i) ? list.filter(x => x !== i) : [...list, i]);
  const chips = (seat, list, set) => (
    <div className="flex flex-wrap gap-1">
      {tradable(seat).map(i => (
        <button key={i} type="button" onClick={() => toggle(list, set, i)}
          className={`rounded-lg px-2 py-1 text-xs border-2 ${list.includes(i) ? 'border-game-gold bg-game-gold/20 text-white' : 'border-white/10 bg-white/5 text-white/70'}`}>
          {spaceColor(i) ? <span className="inline-block w-2 h-2 rounded-sm mr-1" style={{ background: spaceColor(i) }} /> : SPACES[i].kind === 'bus' ? '🚌 ' : `${SPACES[i].emoji} `}
          {SPACES[i].name}{view.mortgaged[i] ? ' (M)' : ''}
        </button>
      ))}
      {!tradable(seat).length && <span className="text-white/35 text-xs">Nothing to trade</span>}
    </div>
  );
  const cashPicker = (value, set, max) => (
    <div className="flex items-center gap-1 mt-1.5">
      <span className="text-white/50 text-xs mr-1">Cash</span>
      {[-50, -10].map(d => <button key={d} type="button" onClick={() => set(Math.max(0, value + d))} className="rounded-lg bg-white/10 text-white text-xs px-2 min-h-[32px]">{d}</button>)}
      <span className="text-game-gold font-bold w-14 text-center">{cash(value)}</span>
      {[10, 50].map(d => <button key={d} type="button" onClick={() => set(Math.min(max, value + d))} className="rounded-lg bg-white/10 text-white text-xs px-2 min-h-[32px]">+{d}</button>)}
    </div>
  );
  return (
    <ResultPanel>
      <div className="text-left">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-lg font-bold text-game-gold">🤝 Make a trade</h2>
          <button onClick={onClose} className="text-white/50 hover:text-white p-1" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="flex gap-1 mb-3">
          {others.map(seat => (
            <button key={seat} type="button" onClick={() => { setTo(seat); setGet([]); setGetCash(0); }}
              className={`flex-1 rounded-lg px-2 min-h-[36px] text-sm ${to === seat ? 'bg-game-gold text-game-bg font-bold' : 'bg-white/10 text-white/70'}`}>
              {TOKENS[seat]} {names[seat]}
            </button>
          ))}
        </div>
        <p className="text-white/80 text-sm font-semibold mb-1">You give</p>
        {chips(0, give, setGive)}
        {cashPicker(giveCash, setGiveCash, view.money[0])}
        <p className="text-white/80 text-sm font-semibold mt-3 mb-1">{names[to]} gives</p>
        {chips(to, get, setGet)}
        {cashPicker(getCash, setGetCash, view.money[to] ?? 0)}
        <p className="text-white/40 text-xs mt-3">Sets with houses on can't be traded — sell the houses first.</p>
        {why && (give.length || get.length) ? <p className="text-red-300 text-xs mt-1">{why}</p> : null}
        <div className="flex gap-2 mt-3">
          <Button variant="ghost" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button variant="gold" className="flex-1" disabled={!!why} onClick={() => { onAction({ type: 'propose', seat: 0, ...offer }); onClose(); }}>Offer</Button>
        </div>
      </div>
    </ResultPanel>
  );
}

const listSpaces = (spaces, c) => [...spaces.map(i => SPACES[i].name), ...(c ? [cash(c)] : [])].join(', ') || 'nothing';

/**
 * @param view     game view with the viewer as seat 0
 * @param names    [you, then the others in turn order]
 */
export function TycoonTable({ view, names, onAction, onExit, error, subtitle, reactions = {}, overlay, gameOverActions }) {
  const [picked, setPicked] = useState(null);       // a space tapped to look at
  const [trading, setTrading] = useState(false);
  const [note, setNote] = useState(null);           // { n, text } something to tell you about your last tap
  const waiting = waitingFor(view);
  const myTurn = view.turn === 0 && view.phase !== 'gameOver';
  const mine = waiting === 0;
  const say = text => setNote({ n: view.moveNo, text });
  const shownNote = note?.n === view.moveNo ? note.text : null;
  const act = a => { setNote(null); onAction(a); };

  const recent = useMemo(() => view.log.slice(-5).reverse(), [view.log]);
  const pos = view.pos[0];
  const here = SPACES[pos];
  const card = view.card && view.card.moveNo >= view.moveNo - 2 ? view.card : null;

  // What to do next
  let prompt, buttons = null;
  if (view.phase === 'gameOver') prompt = '';
  else if (view.phase === 'trade' && mine) prompt = `${names[view.trade.from]} offers you a trade!`;
  else if (view.phase === 'trade') prompt = `Waiting for ${names[view.trade.to]} to answer your trade…`;
  else if (!myTurn) prompt = `${TOKENS[view.turn]} ${names[view.turn]}'s turn…`;
  else if (view.phase === 'roll') {
    const jailed = view.jail[0] != null;
    prompt = jailed ? `You're in Time Out (try ${view.jail[0] + 1} of 3). Roll doubles to get out, or pay ${cash(BAIL)}.` : view.doubles ? 'Doubles — roll again!' : 'Your turn — roll the dice!';
    buttons = <>
      {jailed && view.freeCards[0].length > 0 && <Button variant="ghost" onClick={() => act({ type: 'useCard', seat: 0 })}>Use card</Button>}
      {jailed && <Button variant="ghost" disabled={view.money[0] < BAIL} onClick={() => act({ type: 'bail', seat: 0 })}>Pay {cash(BAIL)}</Button>}
      <Button variant="gold" onClick={() => act({ type: 'roll', seat: 0 })}>🎲 Roll</Button>
    </>;
  } else if (view.phase === 'buy') {
    const short = view.money[0] < here.price;
    prompt = short ? `${here.name} costs ${cash(here.price)} — you have ${cash(view.money[0])}. Mortgage something to buy it, or pass.` : `Buy ${here.name} for ${cash(here.price)}?`;
    buttons = <>
      <Button variant="ghost" onClick={() => act({ type: 'decline', seat: 0 })}>Pass</Button>
      <Button variant="gold" disabled={short} onClick={() => act({ type: 'buy', seat: 0 })}>Buy {cash(here.price)}</Button>
    </>;
  } else if (view.phase === 'debt') {
    const need = view.debt.total - view.money[0];
    const hopeless = need > maxRaise(view, 0);
    prompt = need > 0
      ? (hopeless ? `You owe ${cash(view.debt.total)} and can't raise enough. You're out of money!` : `You owe ${cash(view.debt.total)}: raise ${cash(need)} more — tap your streets to sell houses or mortgage them.`)
      : `Pay the ${cash(view.debt.total)} you owe.`;
    buttons = hopeless
      ? <Button variant="danger" onClick={() => act({ type: 'bankrupt', seat: 0 })}>💸 Give up</Button>
      : <Button variant="gold" disabled={need > 0} onClick={() => act({ type: 'pay', seat: 0 })}>Pay {cash(view.debt.total)}</Button>;
  } else if (view.phase === 'done') {
    prompt = 'Tap a street to build or mortgage — or end your turn.';
    buttons = <Button variant="gold" onClick={() => act({ type: 'endTurn', seat: 0 })}>End turn</Button>;
  }
  const canTrade = myTurn && (view.phase === 'roll' || view.phase === 'done') && names.some((_, s) => s > 0 && !view.out[s]);

  const roundText = view.roundLimit ? `round ${Math.min(view.round + 1, view.roundLimit)} of ${view.roundLimit}` : `round ${view.round + 1}`;
  const groupsOwned = seat => ownedBy(view, seat);

  return (
    <div className={`min-h-screen bg-gradient-to-br ${BG} p-1.5 md:p-3 flex flex-col gap-2 select-none`}>
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onExit} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back to games">
            <ArrowLeft size={20} />
          </button>
          <RulesButton game="tycoon" title="Tycoon Town" />
        </div>
        <div className="text-white/80 text-sm font-semibold text-center">
          Tycoon Town · {roundText}{subtitle ? ` · ${subtitle}` : ''}
        </div>
        <div className="w-[44px]" />
      </header>

      <div className="flex flex-col landscape:flex-row gap-2 items-center landscape:items-start justify-center">
        {/* The board */}
        <div className="grid w-full landscape:w-auto landscape:h-[calc(100vh-4.5rem)] aspect-square max-w-[52rem] rounded-lg overflow-hidden shrink-0"
          style={{ gridTemplateColumns: '1.6fr repeat(9, 1fr) 1.6fr', gridTemplateRows: '1.6fr repeat(9, 1fr) 1.6fr', background: '#14532d', gap: 1 }}>
          {SPACES.map((_, i) => <Space key={i} i={i} view={view} selected={picked === i} onTap={k => setPicked(p => (p === k ? null : k))} />)}

          {/* The middle: dice, what to do, what just happened */}
          <div className="flex flex-col items-center justify-center gap-1.5 md:gap-2 p-2 md:p-4 text-center overflow-hidden"
            style={{ gridRow: '2 / 11', gridColumn: '2 / 11', background: 'radial-gradient(circle, #166534, #14532d)' }}>
            <div className="font-display text-game-gold font-bold text-[3.4vmin] leading-none drop-shadow">🏘️ Tycoon Town</div>
            {view.dice && <div className="flex gap-2">{view.dice.map((n, k) => <Die key={k} n={n} />)}</div>}
            {card && (
              <div className="rounded-xl bg-white text-gray-900 px-3 py-2 max-w-[90%] shadow-lg">
                <div className="text-[10px] md:text-xs font-bold uppercase tracking-wide opacity-60">{DECK_NAME[card.deck]} · {names[card.seat]}</div>
                <div className="text-xs md:text-sm">{CARDS[card.deck][card.index].text}</div>
              </div>
            )}
            <p className={`text-xs md:text-base font-semibold ${error || shownNote ? 'text-red-200' : 'text-white'} max-w-[95%]`}>{error || shownNote || prompt}</p>
            {buttons && <div className="flex gap-2 flex-wrap justify-center [&>button]:min-h-[40px] [&>button]:px-4 md:[&>button]:min-h-[48px]">{buttons}</div>}
            {canTrade && (
              <button type="button" onClick={() => setTrading(true)} className="flex items-center gap-1 text-white/70 hover:text-white text-xs md:text-sm min-h-[36px]">
                <Handshake size={16} /> Trade
              </button>
            )}
            {/* What just happened (on phones, only the latest) */}
            <div className="text-white/60 text-[10px] md:text-xs leading-snug max-w-[95%]">
              {recent.map((e, k) => <div key={`${e.n}-${k}`} className={k === 0 ? 'text-white/85' : 'hidden md:block'}>{describeEvent(e, names)}</div>)}
            </div>
          </div>
        </div>

        {/* Everyone, and the space you're looking at */}
        <div className="w-full landscape:w-72 landscape:max-w-xs flex flex-col gap-2">
          <div className="card-panel p-2 flex flex-col gap-1">
            {names.map((name, seat) => (
              <div key={seat} className={`flex items-center gap-2 rounded-lg px-2 py-1 ${view.turn === seat && view.phase !== 'gameOver' ? 'bg-white/15' : ''} ${view.out[seat] ? 'opacity-40' : ''}`}>
                <span className="w-7 h-7 rounded-full flex items-center justify-center text-base shrink-0" style={{ background: SEAT_COLORS[seat] }}>{TOKENS[seat]}</span>
                <div className="flex-1 min-w-0">
                  <div className="text-white text-sm font-semibold truncate">
                    {name}{reactions[seat] ? ` ${reactions[seat]}` : ''}
                    {view.jail[seat] != null && <span className="text-xs text-white/60"> · ⏰ Time Out</span>}
                    {view.out[seat] && <span className="text-xs text-white/60"> · out</span>}
                  </div>
                  <div className="flex flex-wrap gap-0.5 mt-0.5">
                    {groupsOwned(seat).map(i => (
                      <button key={i} type="button" onClick={() => setPicked(i)} aria-label={SPACES[i].name}
                        className="w-2.5 h-3.5 rounded-sm" title={SPACES[i].name}
                        style={{ background: spaceColor(i) ?? '#9ca3af', opacity: view.mortgaged[i] ? 0.35 : 1, outline: picked === i ? '2px solid #facc15' : 'none' }} />
                    ))}
                    {view.freeCards[seat].length > 0 && <span className="text-[10px] text-white/60 ml-1">🎟️×{view.freeCards[seat].length}</span>}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-game-gold font-bold text-sm">{cash(view.money[seat])}</div>
                  <div className="text-white/40 text-[10px]">worth {cash(netWorth(view, seat))}</div>
                </div>
              </div>
            ))}
          </div>
          {picked != null && (
            <SpaceInfo i={picked} view={view} names={names} myTurn={myTurn && view.phase !== 'trade'} onAction={act} say={say} onClose={() => setPicked(null)} />
          )}
          {picked == null && myTurn && ownedBy(view, 0).length > 0 && (
            <p className="text-white/40 text-xs text-center px-2">Tap one of your streets (on the board or the coloured bars above) to build houses or mortgage it.</p>
          )}
        </div>
      </div>

      {trading && canTrade && <TradeMaker view={view} names={names} onAction={act} onClose={() => setTrading(false)} />}

      {/* A trade offered to you */}
      {view.phase === 'trade' && mine && (
        <ResultPanel>
          <div className="text-4xl mb-1">🤝</div>
          <h2 className="text-xl font-bold text-game-gold mb-2">{names[view.trade.from]} offers a trade</h2>
          <p className="text-white/80 text-sm mb-1"><b>You get:</b> {listSpaces(view.trade.give.spaces, view.trade.give.cash)}</p>
          <p className="text-white/80 text-sm mb-4"><b>You give:</b> {listSpaces(view.trade.get.spaces, view.trade.get.cash)}</p>
          <div className="flex gap-3">
            <Button variant="ghost" className="flex-1" onClick={() => act({ type: 'answer', seat: 0, yes: false })}>No thanks</Button>
            <Button variant="gold" className="flex-1" onClick={() => act({ type: 'answer', seat: 0, yes: true })}>Deal!</Button>
          </div>
        </ResultPanel>
      )}

      {overlay}

      {view.phase === 'gameOver' && (
        <ResultPanel>
          <div className="text-5xl mb-2">{view.winners.includes(0) ? '🏆' : '🏘️'}</div>
          <h2 className="text-2xl font-bold text-game-gold mb-1">
            {view.winners.length > 1 ? `${view.winners.map(w => names[w]).join(' & ')} win!`
              : view.winners[0] === 0 ? 'You win!' : `${names[view.winners[0]]} wins!`}
          </h2>
          <p className="text-white/60 text-sm mb-3">
            {view.out.filter(x => !x).length === 1 ? 'Everyone else ran out of money.' : `After ${view.roundLimit} rounds, the richest player wins.`}
          </p>
          <table className="w-full text-sm text-white/80 mb-4">
            <thead><tr className="text-white/40 text-xs"><th /><th>Cash</th><th>Worth</th></tr></thead>
            <tbody>
              {names.map((name, i) => (
                <tr key={i} className={i === 0 ? 'font-semibold' : ''}>
                  <td className="text-left truncate max-w-[9rem]">{TOKENS[i]} {name}</td>
                  <td>{view.out[i] ? 'out' : cash(view.money[i])}</td>
                  <td>{view.out[i] ? '—' : cash(view.worth[i])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {gameOverActions}
        </ResultPanel>
      )}
    </div>
  );
}

