/**
 * The Scenic Rails map: the country, its parks, and the tracks between them,
 * drawn as one picture that scales to fit. Tap a track to see about laying it.
 */
import { PLACES, ROUTES } from './parks';
import { PAINT, TRAINS } from './paint';

const W = 1000, H = 640;
const at = ([lon, lat]) => [((lon + 125.5) / 59) * W, ((49.8 - lat) / 25.3) * (H - 20)];
const POINT = Object.fromEntries(Object.entries(PLACES).map(([id, p]) => [id, at(p.where)]));

// Roughly the lower 48 states: longitude, latitude
const LAND = `-124.7,48.4 -123,48.3 -122.8,49 -95.2,49 -94.6,48.7 -91.5,48.1 -89.6,48 -92,46.7 -90.4,46.6 -88,47.4 -87.4,46.5 -84.6,46.5 -84.7,45.8 -87,45.7 -88,44.5 -87.5,43 -87.8,42.2 -87,41.7
  -86.3,42.2 -86.4,43.6 -85.5,45 -84.7,45.7 -83.4,45 -83.3,44 -82.5,43.8 -82.4,43 -83.2,42 -81.5,41.6 -79,42.7 -79,43.3 -76.4,43.5 -76.2,44.1 -74.8,45 -71.5,45 -70.3,46.2 -69.2,47.4 -68.2,47.3 -67.8,45.7
  -67,44.8 -68.5,44.2 -70.2,43.6 -70.7,42.6 -70,41.8 -71.4,41.4 -73.6,40.9 -74,40.4 -74.2,39.5 -75.4,38.6 -76,37 -75.6,35.3 -77.8,34 -79.2,33.2 -81.2,31.8 -81.4,30.4 -80.2,27.2 -80.3,25.3 -81.2,25.2 -82.6,27.4
  -82.8,29 -84.2,30 -85.4,29.7 -87.5,30.3 -89.4,30.3 -89.3,29.2 -91,29.2 -93.8,29.7 -95.2,29 -97.2,27.6 -97.3,25.9 -99.2,26.5 -100.6,28.9 -101.6,29.7 -102.8,29.6 -103.2,28.9 -104.6,29.7 -106.5,31.8
  -108.2,31.8 -108.2,31.3 -111,31.3 -114.8,32.5 -117.1,32.5 -118.4,33.8 -120.6,34.6 -122.5,37.6 -123.8,39.4 -124.3,40.4 -124.1,42 -124.5,42.9 -124,45.5`
  .trim().split(/\s+/).map(p => at(p.split(',').map(Number)).map(n => n.toFixed(1)).join(',')).join(' ');

/** Where each space of each track goes: [{ x, y, turn }], with pairs side by side. */
const SPACES = ROUTES.map(r => {
  const [x1, y1] = POINT[r.a], [x2, y2] = POINT[r.b], far = Math.hypot(x2 - x1, y2 - y1);
  const ux = (x2 - x1) / far, uy = (y2 - y1) / far, gap = 13, step = (far - gap * 2) / r.n;
  const side = r.twin === null ? 0 : r.twin > r.id ? -7 : 7;
  return { turn: (Math.atan2(uy, ux) * 180) / Math.PI, length: step, spots: Array.from({ length: r.n }, (_, i) => {
    const d = gap + step * (i + 0.5);
    return { x: x1 + ux * d - uy * side, y: y1 + uy * d + ux * side };
  }) };
});

const NAME_AT = { n: [0, -13, 'middle'], s: [0, 23, 'middle'], e: [12, 5, 'start'], w: [-12, 5, 'end'] };

/**
 * @param owner   who has laid each track (0 is you)
 * @param can     ids of the tracks you could lay now (they glow)
 * @param chosen  the track being looked at · latest: the one just laid
 * @param shown   places to ring: the ends of a trip · line: tracks to light up (the longest line)
 */
export function MapBoard({ owner, can = new Set(), chosen, latest, shown = [], line, onPick }) {
  return (
    <svg viewBox={`-14 -14 ${W + 28} ${H + 14}`} className="w-full block select-none" role="group" aria-label="The map" style={{ fontFamily: 'system-ui, sans-serif' }}>
      <polygon points={LAND} fill="#d9e8c5" stroke="#9db888" strokeWidth="3" strokeLinejoin="round" />
      {ROUTES.map((r, i) => {
        const { spots, turn, length } = SPACES[i], who = owner[i], w = length - 3;
        const glow = can.has(i), dim = line && !line.includes(i);
        return (
          <g key={i} opacity={dim && who !== null ? 0.35 : 1}>
            {spots.map((p, k) => (
              <g key={k} transform={`translate(${p.x} ${p.y}) rotate(${turn})`}>
                {who === null ? (
                  <rect x={-w / 2} y="-5" width={w} height="10" rx="2.5" fill={r.color ? PAINT[r.color] : '#b6bcc6'} fillOpacity={glow || chosen === i ? 1 : 0.72}
                    stroke={chosen === i ? '#7c3aed' : glow ? '#111827' : r.color === 'white' ? '#64748b' : '#475569'} strokeWidth={chosen === i ? 4 : glow ? 2.6 : 1} />
                ) : (
                  <>
                    <rect x={-w / 2} y="-7.5" width={w} height="15" rx="4" fill={TRAINS[who].color} stroke={latest === i ? '#7c3aed' : '#0f172a'} strokeWidth={latest === i ? 4 : 2} />
                    <text y="4" textAnchor="middle" fontSize="11" fill="#0f172a">{TRAINS[who].mark}</text>
                  </>
                )}
              </g>
            ))}
          </g>
        );
      })}
      {Object.entries(PLACES).map(([id, p]) => {
        const [x, y] = POINT[id], [dx, dy, anchor] = NAME_AT[p.label], ring = shown.includes(id);
        return (
          <g key={id}>
            {ring && <circle cx={x} cy={y} r="17" fill="none" stroke="#7c3aed" strokeWidth="6" />}
            <circle cx={x} cy={y} r="8" fill={ring ? '#7c3aed' : '#fff'} stroke="#0f172a" strokeWidth="3" />
            <text x={x + dx} y={y + dy} textAnchor={anchor} fontSize={ring ? 19 : 16} fontWeight="700" fill={ring ? '#5b21b6' : '#0f172a'} stroke="#f8fafc" strokeWidth="4" paintOrder="stroke" strokeLinejoin="round">{p.name}</text>
          </g>
        );
      })}
      {/* Fat, see-through lines on top, so tracks are easy to tap */}
      {onPick && ROUTES.map((r, i) => {
        const { spots } = SPACES[i], [p, q] = [spots[0], spots.at(-1)], { length, turn } = SPACES[i];
        const [cx, cy] = [(p.x + q.x) / 2, (p.y + q.y) / 2], long = length * r.n, tall = r.twin === null ? 30 : 14;
        return (
          <rect key={i} x={cx - long / 2} y={cy - tall / 2} width={long} height={tall} transform={`rotate(${turn} ${cx} ${cy})`} fill="transparent" style={{ cursor: 'pointer' }} onClick={() => onPick(i)}
            role="button" aria-label={`${PLACES[r.a].name} to ${PLACES[r.b].name}, ${r.n} ${r.color ?? 'any color'}${owner[i] !== null ? ', laid' : can.has(i) ? ', you can lay this' : ''}`} />
        );
      })}
    </svg>
  );
}
