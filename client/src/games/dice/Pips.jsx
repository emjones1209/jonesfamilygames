// Pip positions on a 3×3 grid for each face
const PIPS = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};

/** The dots on a die, for the inside of a 3×3 grid. `className` sets their size (and colour, if not black). */
export function Pips({ value, className, color = 'bg-gray-900' }) {
  return Array.from({ length: 9 }, (_, i) => (
    <span key={i} className={`rounded-full m-auto ${className} ${value && PIPS[value].includes(i) ? color : ''}`} />
  ));
}
