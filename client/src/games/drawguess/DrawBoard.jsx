/**
 * The sheet of paper: shows the drawing as it's drawn, and (for the artist)
 * takes the pen. Strokes go to the server a few points at a time and come back
 * to everyone else's DrawBoard; someone who arrives late asks for the lot.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, Trash2, Undo2 } from 'lucide-react';
import { getSocket } from '../../utils/socket';
import { COLORS, COLOR_NAMES, ERASER, WIDTHS, applyOp } from './ink';

const SEND_MS = 60;
const SHAPE = 4 / 3;            // the paper is always 4 wide by 3 tall

function paint(ctx, stroke, size, from = 0) {
  const { p, c, w } = stroke;
  const at = i => [(p[i] / 1000) * size.w, (p[i + 1] / 1000) * size.h];
  ctx.strokeStyle = COLORS[c];
  ctx.fillStyle = COLORS[c];
  ctx.lineWidth = (WIDTHS[w] / 1000) * size.w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (p.length === 2) {
    const [x, y] = at(0);
    ctx.arc(x, y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const start = Math.max(0, from - 2);
  ctx.moveTo(...at(start));
  for (let i = start + 2; i < p.length; i += 2) ctx.lineTo(...at(i));
  ctx.stroke();
}

/** @param inkKey which drawing this is: a new one starts with a clean sheet */
export function DrawBoard({ inkKey, drawing, width }) {
  const canvas = useRef(null);
  const strokes = useRef([]);
  const pen = useRef(null);               // { id, pointer, unsent, last } while it's down
  const [color, setColor] = useState(0);
  const [thick, setThick] = useState(1);
  const [clearing, setClearing] = useState(false);
  const height = Math.round(width / SHAPE);

  const redraw = useCallback(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext('2d'), size = { w: el.width, h: el.height };
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size.w, size.h);
    for (const s of strokes.current) paint(ctx, s, size);
  }, []);

  /** Makes a change and shows it, drawing only what's new where it can. */
  const change = useCallback(op => {
    const before = op.t === 'm' ? strokes.current.at(-1)?.p.length : 0;
    if (!applyOp(strokes.current, op)) return false;
    if (op.t === 'u' || op.t === 'c') redraw();
    else {
      const el = canvas.current;
      if (el) paint(el.getContext('2d'), strokes.current.at(-1), { w: el.width, h: el.height }, before);
    }
    return true;
  }, [redraw]);

  // Sharp on any screen, and drawn again whenever the paper changes size
  useEffect(() => {
    const el = canvas.current, scale = Math.min(window.devicePixelRatio || 1, 2);
    el.width = Math.round(width * scale);
    el.height = Math.round(height * scale);
    redraw();
  }, [width, height, redraw]);

  // Follow the drawing: all of it to begin with (and after losing touch), then each change
  useEffect(() => {
    const socket = getSocket();
    let live = true;
    strokes.current = [];
    pen.current = null;
    redraw();
    const askAll = () => socket.emit('mp:inkAll', null, res => {
      if (!live || res?.key !== inkKey) return;
      strokes.current = res.strokes;
      pen.current = null;
      redraw();
    });
    const onInk = ({ key, op }) => { if (key === inkKey) change(op); };
    // (Reconnecting: TablePage takes our seat again first, so wait a moment)
    let timer;
    const onConnect = () => { timer = setTimeout(askAll, 400); };
    askAll();
    socket.on('mp:ink', onInk);
    socket.on('connect', onConnect);
    return () => { live = false; clearTimeout(timer); socket.off('mp:ink', onInk); socket.off('connect', onConnect); };
  }, [inkKey, change, redraw]);

  const send = op => getSocket().emit('mp:ink', { op });
  const flush = useCallback(() => {
    const p = pen.current;
    if (!p?.unsent.length) return;
    getSocket().emit('mp:ink', { op: { t: 'm', id: p.id, p: p.unsent } });
    p.unsent = [];
  }, []);
  useEffect(() => {
    if (!drawing) return undefined;
    const timer = setInterval(flush, SEND_MS);
    return () => { clearInterval(timer); pen.current = null; };
  }, [drawing, flush]);

  const point = e => {
    const box = canvas.current.getBoundingClientRect();
    const part = (x, start, length) => Math.max(0, Math.min(1000, Math.round(((x - start) / length) * 1000)));
    return [part(e.clientX, box.left, box.width), part(e.clientY, box.top, box.height)];
  };
  const down = e => {
    if (!drawing || pen.current || e.button > 0) return;         // (one finger at a time: a resting palm is ignored)
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const p = point(e);
    const op = { t: 's', id: Math.floor(Math.random() * 1e9), c: color, w: thick, p };
    if (!change(op)) return;
    pen.current = { id: op.id, pointer: e.pointerId, unsent: [], last: p };
    send(op);
  };
  const move = e => {
    const p = pen.current;
    if (!p || p.pointer !== e.pointerId) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const [x, y] = point(ev);
      if (Math.hypot(x - p.last[0], y - p.last[1]) < 3) continue;
      if (!change({ t: 'm', id: p.id, p: [x, y] })) return;
      p.last = [x, y];
      p.unsent.push(x, y);
      if (p.unsent.length >= 400) flush();
    }
  };
  const up = e => {
    if (pen.current?.pointer !== e.pointerId) return;
    flush();
    pen.current = null;
  };
  const undo = () => { flush(); pen.current = null; if (change({ t: 'u' })) send({ t: 'u' }); };
  const clear = () => {
    if (!clearing) { setClearing(true); setTimeout(() => setClearing(false), 2500); return; }
    setClearing(false);
    pen.current = null;
    if (change({ t: 'c' })) send({ t: 'c' });
  };

  return (
    <div className="flex flex-col items-center gap-2" style={{ width }}>
      <canvas ref={canvas} aria-label="The drawing" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className={`rounded-2xl shadow-2xl bg-white ${drawing ? 'cursor-crosshair ring-4 ring-game-gold/60' : ''}`}
        style={{ width, height, touchAction: drawing ? 'none' : 'auto' }} />
      {drawing && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {COLORS.map((c, i) => i !== ERASER && (
            <button key={c} type="button" onClick={() => setColor(i)} aria-label={COLOR_NAMES[i]} aria-pressed={color === i}
              className={`w-10 h-10 rounded-full border-2 ${color === i ? 'border-white scale-110 ring-2 ring-game-gold' : 'border-white/30'}`} style={{ background: c }} />
          ))}
          <Tool on={color === ERASER} onClick={() => setColor(ERASER)} label="Eraser"><Eraser size={20} /></Tool>
          <span className="w-2" />
          {WIDTHS.map((w, i) => (
            <Tool key={w} on={thick === i} onClick={() => setThick(i)} label={`Pen size ${i + 1}`}>
              <span className="rounded-full bg-current" style={{ width: 4 + i * 6, height: 4 + i * 6 }} />
            </Tool>
          ))}
          <span className="w-2" />
          <Tool onClick={undo} label="Undo"><Undo2 size={20} /></Tool>
          <Tool on={clearing} onClick={clear} label={clearing ? 'Tap again to clear it all' : 'Clear'}><Trash2 size={20} />{clearing && <span className="text-xs ml-1">Sure?</span>}</Tool>
        </div>
      )}
    </div>
  );
}

function Tool({ on, label, onClick, children }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={!!on}
      className={`min-w-[40px] h-10 px-2 rounded-xl flex items-center justify-center active:scale-95 ${on ? 'bg-game-gold text-game-bg' : 'bg-white/10 text-white'}`}>{children}</button>
  );
}
