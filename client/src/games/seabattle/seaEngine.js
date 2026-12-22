/**
 * Sea Battle as a pure state machine, shared by the single-player game (run in
 * the browser) and play-together tables (run on the server).
 *
 * Two players each hide a fleet on their own sea, then take turns to fire at
 * the other's. You're told whether each shot hit, and when a ship goes down.
 * First to sink the whole fleet wins.
 *
 * `act(state, action)` returns the next state or throws an Error whose message
 * explains why the move isn't allowed:
 *   { type: 'place', seat, ships }   ships = [{ cell, down }], in the fleet's order: each one's
 *                                    top-left square, and whether it runs down (else across)
 *   { type: 'fire', seat, cell }
 *   { type: 'newGame' }              play again (the other player fires first)
 */
export const SEAS = {
  small: { label: 'Quick', size: 8, fleet: [['Ferry', 4], ['Sailboat', 3], ['Submarine', 3], ['Tugboat', 2]] },
  full: { label: 'Classic', size: 10, fleet: [['Cruise ship', 5], ['Ferry', 4], ['Sailboat', 3], ['Submarine', 3], ['Tugboat', 2]] },
};
export const SEA_CHOICES = Object.keys(SEAS);

export function newGame({ sea = 'full', first = 0, wins = [0, 0] } = {}) {
  const { size } = SEAS[sea];
  return {
    sea, size, first, turn: first, wins,
    phase: 'placing',               // placing | playing | gameOver
    fleets: [null, null],           // each seat's ships: [{ name, cells, sunk }] once placed
    shots: [0, 1].map(() => Array(size * size).fill(null)),   // what each seat has fired: null | 'miss' | 'hit'
    lastShot: null,                 // { seat, cell, hit, sunk: the ship's name, or null }
    shotNo: 0, winner: null,
  };
}

// ── Queries ──────────────────────────────────────────────────────────────────
/** Everyone still hiding their fleet, then whoever's turn it is to fire. */
export function waitingOn(s) {
  if (s.phase === 'placing') return [0, 1].filter(seat => !s.fleets[seat]);
  return s.phase === 'playing' ? [s.turn] : [];
}

/** The squares a ship covers from its top-left one, or null if it would stick out of the sea. */
export function cellsFor(size, length, { cell, down }) {
  if (!Number.isInteger(cell) || cell < 0 || cell >= size * size) return null;
  const r = Math.floor(cell / size), c = cell % size;
  if ((down ? r : c) + length > size) return null;
  return Array.from({ length }, (_, i) => cell + i * (down ? size : 1));
}

/** The fleet laid out this way, or why it can't be. */
export function layFleet(sea, ships) {
  const { size, fleet } = SEAS[sea];
  if (!Array.isArray(ships) || ships.length !== fleet.length) return { error: 'Place every ship first.' };
  const taken = new Set();
  const out = [];
  for (const [i, [name, length]] of fleet.entries()) {
    const cells = ships[i] && cellsFor(size, length, ships[i]);
    if (!cells) return { error: `The ${name} doesn't fit there.` };
    if (cells.some(c => taken.has(c))) return { error: 'Ships can\'t overlap.' };
    cells.forEach(c => taken.add(c));
    out.push({ name, cells, sunk: false });
  }
  return { ships: out };
}

/** A fleet hidden anywhere, as [{ cell, down }]. */
export function randomFleet(sea, rng = Math.random) {
  const { size, fleet } = SEAS[sea];
  for (;;) {
    const ships = fleet.map(() => ({ cell: Math.floor(rng() * size * size), down: rng() < 0.5 }));
    if (!layFleet(sea, ships).error) return ships;
  }
}

// ── Actions ──────────────────────────────────────────────────────────────────
export function act(s, a) {
  switch (a.type) {
    case 'place': {
      if (s.phase !== 'placing' || s.fleets[a.seat]) throw new Error('Your fleet has already set sail.');
      const { ships, error } = layFleet(s.sea, a.ships);
      if (error) throw new Error(error);
      const fleets = s.fleets.map((f, i) => (i === a.seat ? ships : f));
      return { ...s, fleets, phase: fleets.every(Boolean) ? 'playing' : 'placing' };
    }
    case 'fire': {
      if (s.phase !== 'playing') throw new Error(s.phase === 'placing' ? 'Wait until both fleets are hidden.' : 'The game is over.');
      if (a.seat !== s.turn) throw new Error('It\'s not your turn.');
      const mine = s.shots[a.seat], them = 1 - a.seat;
      if (!Number.isInteger(a.cell) || a.cell < 0 || a.cell >= mine.length) throw new Error('Pick a square to fire at.');
      if (mine[a.cell]) throw new Error('You\'ve fired there already.');
      const ship = s.fleets[them].find(x => x.cells.includes(a.cell));
      const shots = s.shots.map((x, i) => (i === a.seat ? x.map((v, c) => (c === a.cell ? (ship ? 'hit' : 'miss') : v)) : x));
      const sunk = !!ship && ship.cells.every(c => shots[a.seat][c] === 'hit');
      const fleets = s.fleets.map((f, i) => (i === them ? f.map(x => (x === ship ? { ...x, sunk } : x)) : f));
      const won = fleets[them].every(x => x.sunk);
      return {
        ...s, shots, fleets, turn: them, shotNo: s.shotNo + 1,
        lastShot: { seat: a.seat, cell: a.cell, hit: !!ship, sunk: sunk ? ship.name : null },
        ...(won ? { phase: 'gameOver', winner: a.seat, wins: s.wins.map((n, i) => (i === a.seat ? n + 1 : n)) } : {}),
      };
    }
    case 'newGame':
      if (s.phase !== 'gameOver') return s;
      return newGame({ sea: s.sea, first: 1 - s.first, wins: s.wins });
    default:
      throw new Error(`Unknown action ${a.type}`);
  }
}

// ── Computer players ─────────────────────────────────────────────────────────
const neighbours = (cell, size) => {
  const c = cell % size;
  return [cell - size, cell + size, c > 0 ? cell - 1 : -1, c < size - 1 ? cell + 1 : -1].filter(x => x >= 0 && x < size * size);
};

/**
 * How likely each square is to hold a ship: every way each ship still afloat
 * could lie, given the shots so far. Ways that go through a hit on a ship
 * that hasn't sunk yet count for far more.
 */
export function chances(v, seat) {
  const { size } = v, shots = v.shots[seat], theirs = v.fleets[1 - seat];
  const wrecks = new Set(theirs.filter(x => x.sunk).flatMap(x => x.cells));
  const open = i => shots[i] !== 'miss' && !wrecks.has(i);
  const score = Array(size * size).fill(0);
  for (const { length } of theirs.filter(x => !x.sunk)) {
    for (let cell = 0; cell < size * size; cell++) {
      for (const down of [false, true]) {
        const cells = cellsFor(size, length, { cell, down });
        if (!cells || !cells.every(open)) continue;
        const hits = cells.filter(c => shots[c] === 'hit').length;
        const worth = hits ? 40 ** hits : 1;
        for (const c of cells) if (!shots[c]) score[c] += worth;
      }
    }
  }
  return score;
}

export function robotAction(s, seat, level = 'medium', style, rng = Math.random) {
  if (s.phase === 'placing') return { type: 'place', seat, ships: randomFleet(s.sea, rng) };
  const v = viewFor(s, seat);                                     // (only what a player could see)
  const shots = v.shots[seat], { size } = v;
  const pick = list => list[Math.floor(rng() * list.length)];
  const fire = cell => ({ type: 'fire', seat, cell });
  const unfired = shots.map((x, i) => (x ? -1 : i)).filter(i => i >= 0);
  if (level === 'hard') {
    const score = chances(v, seat);
    const best = Math.max(...unfired.map(i => score[i]));
    return fire(pick(unfired.filter(i => score[i] === best)));
  }
  // Has it hit something that hasn't sunk? Then look next to it (Easy often forgets)
  const wrecks = new Set(v.fleets[1 - seat].filter(x => x.sunk).flatMap(x => x.cells));
  const burning = shots.map((x, i) => (x === 'hit' && !wrecks.has(i) ? i : -1)).filter(i => i >= 0);
  if (burning.length && (level !== 'easy' || rng() < 0.55)) {
    const inLine = level === 'easy' ? [] : burning.flatMap(i => neighbours(i, size).filter(n => !shots[n] && burning.includes(2 * i - n)
      && (Math.abs(n - i) === size || Math.floor((2 * i - n) / size) === Math.floor(i / size))));
    const near = burning.flatMap(i => neighbours(i, size).filter(n => !shots[n]));
    if (inLine.length) return fire(pick(inLine));
    if (near.length) return fire(pick(near));
  }
  // Every ship covers at least two squares, so every other square is enough to find them all
  const checks = level === 'easy' ? [] : unfired.filter(i => (Math.floor(i / size) + (i % size)) % 2 === 0);
  return fire(pick(checks.length ? checks : unfired));
}

// ── What each player may see ─────────────────────────────────────────────────
/** Your own fleet, and the other's ships once they've sunk (all of them when it's over). Every ship has its `length`. */
export function viewFor(s, seat) {
  return {
    ...s,
    fleets: s.fleets.map((f, i) => f && f.map(x => ({
      ...x, length: x.cells?.length ?? x.length, cells: i === seat || x.sunk || s.phase === 'gameOver' ? x.cells : null,
    }))),
  };
}

/** Swap the players round so that `seat` becomes seat 0. */
export function rotate(s, seat) {
  if (!seat) return s;
  const r = x => (x == null ? x : 1 - x);
  const swap = ([a, b]) => [b, a];
  return {
    ...s, first: r(s.first), turn: r(s.turn), winner: r(s.winner), wins: swap(s.wins), fleets: swap(s.fleets), shots: swap(s.shots),
    lastShot: s.lastShot && { ...s.lastShot, seat: r(s.lastShot.seat) },
  };
}
