/**
 * A drawing as a list of strokes, and the small changes ("ops") that are sent
 * round the table as it's drawn. Used by the screen and by the server, which
 * checks each op with `readOp` before passing it on.
 *
 * A stroke is { id, c, w, p }: a colour and a width (places in COLORS and
 * WIDTHS) and its points [x, y, x, y, …], from 0 to 1000 across and down.
 *   { t: 's', id, c, w, p }   start a stroke
 *   { t: 'm', id, p }         more of the same stroke
 *   { t: 'u' }                undo the last stroke
 *   { t: 'c' }                clear everything
 */
export const COLORS = ['#111827', '#6b7280', '#ffffff', '#dc2626', '#f97316', '#facc15', '#16a34a', '#38bdf8', '#1d4ed8', '#9333ea', '#ec4899', '#92400e', '#fcd9b6'];
export const COLOR_NAMES = ['black', 'gray', 'white (eraser)', 'red', 'orange', 'yellow', 'green', 'light blue', 'blue', 'purple', 'pink', 'brown', 'peach'];
export const ERASER = 2;
export const WIDTHS = [6, 14, 30, 70];                 // in the same 1000ths
export const SHAPE = 4 / 3;                            // the paper is always 4 wide by 3 tall
const MAX_OP = 600, MAX_NUMBERS = 60000, MAX_STROKES = 2000;

const whole = (x, max) => Number.isInteger(x) && x >= 0 && x <= max;
const points = p => Array.isArray(p) && p.length >= 2 && p.length <= MAX_OP && p.length % 2 === 0 && p.every(x => whole(x, 1000));

/** An op from someone's device, with nothing extra in it — or null if there's anything wrong with it. */
export function readOp(op) {
  if (op?.t === 'u' || op?.t === 'c') return { t: op.t };
  if (!points(op?.p) || !whole(op.id, 1e9)) return null;
  if (op.t === 'm') return { t: 'm', id: op.id, p: op.p };
  if (op.t === 's' && whole(op.c, COLORS.length - 1) && whole(op.w, WIDTHS.length - 1)) return { t: 's', id: op.id, c: op.c, w: op.w, p: op.p };
  return null;
}

/** Makes the change (to the list itself: drawings are big). Returns false if it didn't apply. */
export function applyOp(strokes, op) {
  if (op.t === 'u') return strokes.pop() !== undefined;
  if (op.t === 'c') { strokes.length = 0; return true; }
  if (op.t === 's') {
    if (strokes.length >= MAX_STROKES) return false;
    strokes.push({ id: op.id, c: op.c, w: op.w, p: [...op.p] });
    return true;
  }
  const last = strokes.at(-1);
  // (If the start of this stroke got lost, leave it out, rather than joining it to the one before)
  if (last?.id !== op.id || strokes.reduce((n, s) => n + s.p.length, 0) > MAX_NUMBERS) return false;
  last.p.push(...op.p);
  return true;
}

/** Draws a stroke on a canvas `size` { w, h } big, from the given place in its points on. */
export function paint(ctx, stroke, size, from = 0) {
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
