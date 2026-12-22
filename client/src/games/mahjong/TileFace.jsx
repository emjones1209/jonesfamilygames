/**
 * The picture on a mahjong tile, drawn in a 60 × 80 space (inside an SVG). Our
 * own artwork: the suits have a small number in the corner, so nobody needs to
 * know the Chinese characters to play.
 */
const INK = '#1e293b', RED = '#c2272d', GREEN = '#15803d', BLUE = '#1d4ed8';
const CHINESE = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WINDS = { E: '東', S: '南', W: '西', N: '北' };
const FLOWERS = ['🌸', '🌻', '🌹', '🌷'], SEASONS = ['🌱', '☀️', '🍂', '❄️'];

// Where the circles go: [x, y, colour]
const G = GREEN, R = RED, B = BLUE;
const CIRCLES = {
  2: [[30, 26, G], [30, 56, B]],
  3: [[17, 22, B], [30, 41, R], [43, 60, G]],
  4: [[19, 27, B], [41, 27, G], [19, 55, G], [41, 55, B]],
  5: [[18, 24, B], [42, 24, G], [30, 41, R], [18, 58, G], [42, 58, B]],
  6: [[19, 22, G], [41, 22, G], [19, 42, R], [41, 42, R], [19, 61, R], [41, 61, R]],
  7: [[15, 18, G], [30, 24, G], [45, 30, G], [20, 46, R], [40, 46, R], [20, 63, R], [40, 63, R]],
  8: [[20, 17, B], [40, 17, B], [20, 33, B], [40, 33, B], [20, 49, B], [40, 49, B], [20, 65, B], [40, 65, B]],
  9: [[14, 20, B], [30, 20, B], [46, 20, B], [14, 41, R], [30, 41, R], [46, 41, R], [14, 62, G], [30, 62, G], [46, 62, G]],
};
// Bamboo sticks: rows of so many, and the ones that are red
const BAMBOO = { 2: [1, 1], 3: [1, 2], 4: [2, 2], 5: [2, 1, 2], 6: [3, 3], 7: [1, 3, 3], 8: [4, 4], 9: [3, 3, 3] };
const RED_STICKS = { 5: [2], 7: [0], 9: [1, 4, 7] };

function Circle({ x, y, color, r }) {
  return <g><circle cx={x} cy={y} r={r} fill={color} /><circle cx={x} cy={y} r={r * 0.62} fill="none" stroke="#fff" strokeWidth={r * 0.18} /><circle cx={x} cy={y} r={r * 0.25} fill="#fff" /></g>;
}
function Stick({ x, y, h, color, w = 6 }) {
  return (
    <g fill={color}>
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h / 2 - 1} rx={w / 2.6} />
      <rect x={x - w / 2} y={y + 1} width={w} height={h / 2 - 1} rx={w / 2.6} />
      <rect x={x - 0.7} y={y - h / 2 + 3} width="1.4" height={h - 6} fill="#fff" opacity="0.55" />
    </g>
  );
}
const Text = ({ x = 30, y, size, fill = INK, children, weight = 700 }) => (
  <text x={x} y={y} fontSize={size} fill={fill} fontWeight={weight} textAnchor="middle" fontFamily="'Songti SC','Hiragino Mincho ProN','SimSun','Noto Serif CJK SC',serif">{children}</text>
);
const Corner = ({ children, fill = '#64748b' }) => <text x="4.5" y="14" fontSize="13" fontWeight="800" fill={fill} fontFamily="system-ui, sans-serif">{children}</text>;

export function TileFace({ face }) {
  const suit = face[0], n = Number(face[1]);
  if (suit === 'c') {
    return (
      <g>
        {n === 1
          ? <g><circle cx="30" cy="42" r="21" fill={GREEN} /><circle cx="30" cy="42" r="16" fill="#fff" /><circle cx="30" cy="42" r="12.5" fill={RED} /><circle cx="30" cy="42" r="6" fill="#fff" /><circle cx="30" cy="42" r="3" fill={BLUE} /></g>
          : CIRCLES[n].map(([x, y, color], i) => <Circle key={i} x={x} y={y} color={color} r={n === 2 ? 12 : n <= 5 ? 9.5 : n === 9 ? 7.4 : 7.6} />)}
        {n !== 7 && n !== 9 && <Corner>{n}</Corner>}
      </g>
    );
  }
  if (suit === 'b') {
    if (n === 1) {
      return (
        <g>
          <Stick x={30} y={44} h={56} w={11} color={GREEN} />
          <path d="M36 34 q15 -14 19 -3 q-9 9 -19 3 M24 50 q-15 -14 -19 -3 q9 9 19 3" fill="#22c55e" />
          <Corner>1</Corner>
        </g>
      );
    }
    const rows = BAMBOO[n], h = rows.length === 3 ? 20 : 28;
    let k = 0;
    return (
      <g>
        {rows.map((count, r) => Array.from({ length: count }, (_, c) => {
          const i = k++;
          const gap = count === 4 ? 12 : 15;
          return <Stick key={i} x={30 + (c - (count - 1) / 2) * gap} y={42 + (r - (rows.length - 1) / 2) * (h + 3)} h={h} color={RED_STICKS[n]?.includes(i) ? RED : GREEN} />;
        }))}
        {![6, 8, 9].includes(n) && <Corner>{n}</Corner>}
      </g>
    );
  }
  if (suit === 'k') return <g><Text y={38} size={29}>{CHINESE[n - 1]}</Text><Text y={71} size={29} fill={RED}>萬</Text><Corner>{n}</Corner></g>;
  if (suit === 'w') return <g><Text y={59} size={42}>{WINDS[face[1]]}</Text><Corner>{face[1]}</Corner></g>;
  if (face === 'dR') return <Text y={57} size={46} fill={RED}>中</Text>;
  if (face === 'dG') return <Text y={57} size={44} fill={GREEN}>發</Text>;
  if (face === 'dW') return <g fill="none" stroke={BLUE}><rect x="12" y="15" width="36" height="50" rx="4" strokeWidth="5" /><rect x="19" y="22" width="22" height="36" rx="2" strokeWidth="1.5" /></g>;
  // Flowers match any flower, seasons any season: a tint shows which are which
  return (
    <g>
      <rect x="3" y="3" width="54" height="74" rx="6" fill={suit === 'f' ? '#fbcfe8' : '#bae6fd'} />
      <text x="30" y="54" fontSize="34" textAnchor="middle">{(suit === 'f' ? FLOWERS : SEASONS)[n - 1]}</text>
      <text x="30" y="72" fontSize="10" fontWeight="700" textAnchor="middle" fill={suit === 'f' ? '#9d174d' : '#075985'} fontFamily="system-ui, sans-serif">{suit === 'f' ? 'flower' : 'season'}</text>
    </g>
  );
}

const NAMES = { c: 'circles', b: 'bamboo', k: 'characters' };
const OTHERS = { wE: 'East wind', wS: 'South wind', wW: 'West wind', wN: 'North wind', dR: 'Red dragon', dG: 'Green dragon', dW: 'White dragon' };
/** A tile's name, for screen readers. */
// eslint-disable-next-line react-refresh/only-export-components
export const nameOf = face => OTHERS[face] ?? (NAMES[face[0]] ? `${face[1]} of ${NAMES[face[0]]}` : face[0] === 'f' ? 'Flower' : 'Season');
