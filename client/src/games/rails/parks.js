/**
 * The Scenic Rails map: American national parks and landmarks, the routes
 * between them, and the trips to be made. All our own.
 */
// where: longitude and latitude · label: which side of its dot the name goes
export const PLACES = {
  OLY: { name: 'Olympic', where: [-123.4, 47.8], label: 'e' }, CRA: { name: 'Crater Lake', where: [-122.1, 42.9], label: 'e' },
  YOS: { name: 'Yosemite', where: [-119.5, 37.8], label: 'n' }, JOS: { name: 'Joshua Tree', where: [-116, 33.9], label: 's' },
  GBA: { name: 'Great Basin', where: [-114.4, 39.2], label: 'n' }, GRA: { name: 'Grand Canyon', where: [-112.1, 36.1], label: 'e' },
  ARC: { name: 'Arches', where: [-109.4, 38.9], label: 'n' }, YEL: { name: 'Yellowstone', where: [-110.5, 44.6], label: 's' },
  GLA: { name: 'Glacier', where: [-113.8, 48.6], label: 'e' }, ROC: { name: 'Rocky Mountain', where: [-105.7, 40.5], label: 'e' },
  SAG: { name: 'Saguaro', where: [-110.9, 32.2], label: 's' }, CAR: { name: 'Carlsbad Caverns', where: [-104.4, 32.4], label: 'n' },
  BIG: { name: 'Big Bend', where: [-103, 29.2], label: 's' }, BAD: { name: 'Badlands', where: [-101.8, 43.6], label: 'e' },
  THE: { name: 'Theodore Roosevelt', where: [-103.4, 47.3], label: 'n' }, VOY: { name: 'Voyageurs', where: [-93, 48.3], label: 'n' },
  DUN: { name: 'Indiana Dunes', where: [-87, 41.7], label: 'n' }, STL: { name: 'Gateway Arch', where: [-90.4, 38.6], label: 'w' },
  HOT: { name: 'Hot Springs', where: [-93.2, 34.4], label: 's' }, NOL: { name: 'New Orleans', where: [-90, 30], label: 's' },
  MAM: { name: 'Mammoth Cave', where: [-86, 37.2], label: 'n' }, SMO: { name: 'Smoky Mountains', where: [-83.3, 35.4], label: 's' },
  CON: { name: 'Congaree', where: [-80.6, 33.4], label: 'e' }, EVE: { name: 'Everglades', where: [-80.9, 25.8], label: 'w' },
  SHE: { name: 'Shenandoah', where: [-78.6, 38.4], label: 'e' }, NIA: { name: 'Niagara Falls', where: [-79, 43.1], label: 'n' },
  ACA: { name: 'Acadia', where: [-68.3, 44.6], label: 'n' }, LIB: { name: 'Statue of Liberty', where: [-74, 40.6], label: 's' },
};

/** The card colours. */
export const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'pink', 'black', 'white'];

// from, to, length, colour ("any": any one colour). Two colours: two tracks side by side
const TEXT = `OLY CRA 3 green yellow, OLY GLA 3 blue, OLY YEL 5 any, CRA YOS 3 pink any, CRA YEL 4 red, CRA GBA 3 orange, YOS GBA 2 white,
  YOS JOS 2 black any, GBA ARC 2 black any, GBA GRA 2 any, GBA YEL 3 yellow, JOS GRA 2 any, JOS SAG 2 any, GRA SAG 2 white, GRA ARC 2 orange,
  ARC ROC 2 green blue, GRA CAR 3 blue, SAG CAR 2 any, CAR BIG 2 red, SAG BIG 3 any, GLA YEL 2 any, GLA THE 4 any, YEL BAD 3 pink, YEL ROC 3 any,
  ROC BAD 2 any black, ROC STL 5 white, ROC CAR 4 orange, ROC HOT 5 yellow, THE BAD 2 green, THE VOY 4 any, BAD VOY 4 red, BAD DUN 5 any,
  BAD STL 5 blue, VOY DUN 4 any, VOY NIA 6 black, DUN NIA 3 any pink, DUN STL 2 any any, DUN MAM 2 green, STL MAM 2 any, STL HOT 2 any any,
  CAR HOT 4 pink, BIG HOT 4 any, BIG NOL 5 green, HOT NOL 3 white, HOT SMO 4 orange, MAM SMO 1 any any, MAM SHE 3 red, MAM NIA 4 yellow,
  NOL SMO 4 black, NOL EVE 4 orange, NOL CON 4 blue, SMO CON 1 any, SMO SHE 2 white, CON SHE 3 pink, CON EVE 4 any, SHE NIA 2 green,
  SHE LIB 2 yellow any, NIA LIB 2 any any, NIA ACA 4 red, LIB ACA 3 any white`;

/** Every track: { id, a, b, n (length), color (null: any), twin (the id of the track beside it, or null) }. */
export const ROUTES = [];
for (const item of TEXT.split(',')) {
  const [a, b, n, ...colors] = item.trim().split(/\s+/);
  const id = ROUTES.length;
  colors.forEach((color, k) => ROUTES.push({ id: id + k, a, b, n: Number(n), color: color === 'any' ? null : color, twin: colors.length > 1 ? id + 1 - k : null }));
}

/** The least track needed to get from one place to all the others: `cost(route)` says how much each takes (Infinity: no way through). */
export function distancesFrom(start, cost = r => r.n) {
  const dist = { [start]: 0 }, via = {}, open = new Set([start]);
  while (open.size) {
    let at = null;
    for (const p of open) if (at === null || dist[p] < dist[at]) at = p;
    open.delete(at);
    for (const r of NEAR[at]) {
      const to = r.a === at ? r.b : r.a, d = dist[at] + cost(r);
      if (d < (dist[to] ?? Infinity)) { dist[to] = d; via[to] = r; open.add(to); }
    }
  }
  return { dist, via };
}
export const NEAR = Object.fromEntries(Object.keys(PLACES).map(p => [p, ROUTES.filter(r => r.a === p || r.b === p)]));

/** The trips: { id, a, b, points }, worth the shortest way there. */
export const TRIPS = `OLY-EVE OLY-LIB YOS-ACA JOS-NIA GLA-NOL GLA-BIG CRA-SMO YEL-LIB THE-EVE VOY-BIG JOS-DUN YOS-HOT OLY-SAG GBA-MAM CRA-CAR ACA-NOL ACA-EVE GRA-VOY
  BAD-SMO ROC-SHE SAG-STL CAR-DUN YEL-HOT OLY-ROC GLA-GRA THE-GBA VOY-SMO NIA-CON DUN-CON STL-LIB BIG-SMO HOT-SHE JOS-YEL ARC-NOL YOS-THE CRA-JOS`
  .split(/\s+/).map((t, id) => { const [a, b] = t.split('-'); return { id, a, b, points: distancesFrom(a).dist[b] }; });
