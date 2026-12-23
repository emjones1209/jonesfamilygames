/**
 * Everyone's drawings, to look back on at the end of a game. Tap one to see it
 * big. They're kept by the server only until the next game starts.
 */
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { getSocket } from '../../utils/socket';
import { SHAPE, paint } from './ink';

function Picture({ strokes, width, label }) {
  const canvas = useRef(null);
  useEffect(() => {
    const el = canvas.current, ctx = el.getContext('2d'), size = { w: el.width, h: el.height };
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size.w, size.h);
    for (const s of strokes) paint(ctx, s, size);
  }, [strokes, width]);
  // (Drawn at twice the size, to be sharp on any screen)
  return <canvas ref={canvas} role="img" aria-label={label} width={width * 2} height={Math.round((width * 2) / SHAPE)} className="block w-full rounded-xl bg-white" />;
}

/** @param history the finished drawings, as in the game's view: [{ key, word, drawer, by }] */
export function PictureRecap({ history, names }) {
  const [drawings, setDrawings] = useState({});
  const [open, setOpen] = useState(null);

  useEffect(() => {
    const socket = getSocket();
    let live = true, timer;
    const ask = () => socket.emit('mp:inkRecap', null, res => { if (live && res?.drawings) setDrawings(res.drawings); });
    // (Reconnecting: TablePage joins the table again first, so wait a moment)
    const onConnect = () => { timer = setTimeout(ask, 400); };
    ask();
    socket.on('connect', onConnect);
    return () => { live = false; clearTimeout(timer); socket.off('connect', onConnect); };
  }, []);

  const pictures = history.filter(h => drawings[h.key]);
  if (!pictures.length) return null;
  const shown = open != null ? pictures[open] : null;
  const artist = p => `by ${p.drawer === 0 ? 'you' : names[p.drawer]}`;
  const guessers = p => (p.by.length ? `✅ ${p.by.map(i => names[i]).join(', ')}` : 'Nobody got it');
  const label = p => `${p.word}, drawn ${artist(p)}`;
  const step = by => setOpen((open + by + pictures.length) % pictures.length);

  return (
    <section className="w-full">
      <h3 className="text-white font-bold text-lg text-center mb-2">🖼️ The gallery</h3>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {pictures.map((p, i) => (
          <button key={p.key} type="button" onClick={() => setOpen(i)} className="rounded-2xl bg-white/10 p-1.5 text-center active:scale-95">
            <Picture strokes={drawings[p.key]} width={240} label={label(p)} />
            <span className="block text-game-gold font-bold capitalize leading-tight mt-1">{p.word} {p.by.length > 0 && '✅'}</span>
            <span className="block text-white/60 text-xs">{artist(p)}</span>
          </button>
        ))}
      </div>
      <Modal isOpen={!!shown} onClose={() => setOpen(null)} title={shown && <span className="capitalize">{shown.word}</span>} size="full">
        {shown && (
          <>
            {/* (No taller than the screen has room for, on a phone held sideways) */}
            <div className="mx-auto" style={{ maxWidth: `calc((var(--screen-h) - 13rem) * ${SHAPE})` }}>
              <Picture key={shown.key} strokes={drawings[shown.key]} width={700} label={label(shown)} />
            </div>
            <div className="flex items-center justify-between gap-2 mt-3">
              <button type="button" onClick={() => step(-1)} aria-label="Previous picture" className="min-w-[48px] min-h-[48px] rounded-xl bg-white/10 text-white flex items-center justify-center"><ChevronLeft /></button>
              <p className="text-white/80 text-sm text-center">Drawn {artist(shown)}<br />{guessers(shown)}</p>
              <button type="button" onClick={() => step(1)} aria-label="Next picture" className="min-w-[48px] min-h-[48px] rounded-xl bg-white/10 text-white flex items-center justify-center"><ChevronRight /></button>
            </div>
          </>
        )}
      </Modal>
    </section>
  );
}
