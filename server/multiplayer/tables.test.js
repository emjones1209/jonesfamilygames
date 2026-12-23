// Play-together tables, end to end: a real Socket.io server and three family
// members' devices (plus a robot) playing Rook against each other.
// Run with: npm test (in server/)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const { io: connect } = require('socket.io-client');

process.env.JWT_SECRET = 'test-secret';
const { socketAuth } = require('../middleware/auth');
const { createTables, REACTIONS } = require('./tables');
const engine = require('../../client/src/games/rook/rookEngine.js');
const { COMPUTER_NAMES, robotNamed } = require('../../client/src/games/players.js');
const { moments, reactionsFor } = require('../../client/src/games/chatter.js');

/** The robots' names at a table: each a different one of the computer players (picked at random). */
function robotNames(seats) {
  const names = seats.filter(s => s?.type === 'robot').map(s => s.name);
  assert.ok(names.every(n => COMPUTER_NAMES.includes(n)), `unexpected robot names ${names}`);
  assert.equal(new Set(names).size, names.length, 'two robots with the same name');
  assert.ok(seats.filter(s => s?.type === 'robot').every(s => s.tagline), 'a robot without a tagline');
  return names;
}

let server, io, tables, url;
const clients = [];
const teamScores = [];    // …and the team scores that would have been saved
const notices = [];       // the notifications that would have gone to people's phones

before(async () => {
  server = http.createServer();
  io = new Server(server);
  io.use(socketAuth);
  tables = createTables(io, { robotMs: 2, collectMs: 2, awayMs: 60, sayAfterMs: 1, turnNotifyMs: 40, clockRate: 0.02, chatterRng: () => 0, saveTeamScore: async s => { teamScores.push(s); }, notify: (userIds, message) => notices.push({ userIds, message }) });
  await new Promise(resolve => server.listen(0, resolve));
  url = `http://localhost:${server.address().port}`;
});

after(() => {
  for (const c of clients) c.disconnect();
  tables.stop();
  io.close();
  server.close();
});

/** A family member's device: connects, remembers the latest table it was sent. */
function player(id, name) {
  const token = jwt.sign({ id, displayName: name }, process.env.JWT_SECRET, { expiresIn: '15m' });
  const socket = connect(url, { auth: { token }, transports: ['websocket'], forceNew: true });
  clients.push(socket);
  const p = { id, name, socket, table: null, reactions: [], errors: [], sawOthersCards: false };
  socket.on('mp:table', t => {
    p.table = t;
    // Privacy: another player's hand must never arrive
    if (t.view && t.game === 'rook') {
      const hands = t.view.table ? t.view.table.hands : t.view.hands;
      hands.forEach((h, seat) => { if (seat !== t.you && h.some(c => c !== null)) p.sawOthersCards = true; });
      if (t.view.nest.some(c => c !== null)) p.sawOthersCards = true;
    }
  });
  socket.on('mp:reaction', r => p.reactions.push(r));
  socket.on('mp:error', e => p.errors.push(e.message));
  p.emit = (event, data) => new Promise(resolve => socket.emit(event, data, resolve));
  return p;
}

const until = async (check, ms = 5000) => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('timed out');
    await new Promise(r => setTimeout(r, 5));
  }
};

/** Each person plays their own turns as soon as it's their move (simple choices). */
function autoplay(p) {
  const move = () => {
    const t = p.table;
    if (!t?.view || t.you == null) return;
    const v = t.view;
    if (v.phase === 'handOver' && t.you === 0) return p.socket.emit('mp:action', { action: { type: 'nextHand' } });
    if (engine.waitingFor(v) !== t.you) return;
    let action;
    if (v.phase === 'bidding') action = { type: 'bid', bid: engine.mustBid(v) ? 70 : 'pass' };
    else if (v.phase === 'nest') action = { type: 'nest', discard: v.hands[t.you].slice(0, 5).map(c => c.id), trump: 'red' };
    else action = { type: 'play', cardId: engine.legalFor(v, t.you)[0].id };
    p.socket.emit('mp:action', { action });
  };
  p.socket.on('mp:table', () => setTimeout(move, 1));
}

test('three people and a robot play Rook together', async () => {
  const mom = player(1, 'Mom'), dad = player(2, 'Dad'), me = player(3, 'Emily');
  await until(() => mom.socket.connected && dad.socket.connected && me.socket.connected);

  const { code } = await mom.emit('mp:create', { game: 'rook' });
  assert.match(code, /^[A-Z]{4}$/);
  assert.deepEqual(await dad.emit('mp:join', { code: code.toLowerCase() }), { ok: true, code });
  await me.emit('mp:join', { code });
  await until(() => mom.table?.seats.filter(Boolean).length === 3);
  assert.deepEqual(mom.table.seats.map(s => s?.name ?? null), ['Mom', 'Dad', 'Emily', null]);
  assert.equal(dad.table.you, 1);

  // Only the host can start, and every seat needs filling
  dad.socket.emit('mp:start');
  mom.socket.emit('mp:start');
  await until(() => mom.errors.length === 1);
  assert.match(mom.errors[0], /Fill every seat/);
  mom.socket.emit('mp:robot', { seat: 3, on: true });
  await until(() => mom.table.seats[3]?.type === 'robot');

  // Quick reactions reach everyone, but not too fast
  me.socket.emit('mp:react', { emoji: '👍' });
  me.socket.emit('mp:react', { emoji: '🎉' });           // too soon after the first: dropped
  me.socket.emit('mp:react', { emoji: 'rude word' });    // not on the list: dropped
  await until(() => dad.reactions.length >= 1);
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual(dad.reactions, [{ seat: 2, emoji: '👍' }]);

  [mom, dad, me].forEach(autoplay);
  mom.socket.emit('mp:start');
  await until(() => mom.table.status === 'playing');

  // Somebody's iPad goes to sleep mid-hand: after a while the others may have a robot play for them…
  await until(() => mom.table.view.phase === 'playing' && mom.table.view.table.history.length >= 2);
  me.socket.emit('mp:standIn', { seat: 2 });              // (not for yourself)
  me.socket.disconnect();
  dad.socket.emit('mp:standIn', { seat: 2 });             // too soon: they've only just gone
  await until(() => mom.table.seats[2].gone === true);
  await new Promise(r => setTimeout(r, 50));
  assert.equal(mom.table.seats[2].away, false);           // nobody plays for them until someone chooses to
  dad.socket.emit('mp:standIn', { seat: 2 });
  await until(() => mom.table.seats[2].away === true);
  assert.equal(mom.table.seats[2].gone, false);
  const handsBefore = mom.table.view.handNo;
  await until(() => mom.table.view.handNo > handsBefore || mom.table.view.phase === 'gameOver', 10000);

  // …and when they come back they're in their seat again with their own cards
  const back = player(3, 'Emily');
  autoplay(back);
  await until(() => back.socket.connected);
  await back.emit('mp:join', { code });
  await until(() => back.table?.you === 2 && back.table.seats[2].away === false);
  assert.ok(back.table.view.hands[2].every(c => c !== null) || back.table.view.phase !== 'bidding');

  // Play on to the end of the game
  await until(() => mom.table.view.phase === 'gameOver', 20000);
  assert.ok(Math.max(...mom.table.view.scores) >= 300);
  assert.deepEqual(dad.table.view.scores, mom.table.view.scores);

  for (const p of [mom, dad, me, back]) assert.equal(p.sawOthersCards, false, `${p.name} saw someone else's cards`);
});

test('moves are checked: only on your turn, only legal cards', async () => {
  const a = player(10, 'A'), b = player(11, 'B');
  await until(() => a.socket.connected && b.socket.connected);
  const { code } = await a.emit('mp:create', { game: 'rook' });
  await b.emit('mp:join', { code });
  for (const seat of [2, 3]) a.socket.emit('mp:robot', { seat, on: true });
  await until(() => a.table?.seats.every(Boolean));
  a.socket.emit('mp:start');
  await until(() => a.table.status === 'playing');
  // Dealer is seat 3, so seat 0 (A) bids first; B trying to bid now is refused
  b.socket.emit('mp:action', { action: { type: 'bid', bid: 80 } });
  await until(() => b.errors.length === 1);
  assert.match(b.errors[0], /not your turn/);
  // A bid that isn't allowed explains why
  a.socket.emit('mp:action', { action: { type: 'bid', bid: 73 } });
  await until(() => a.errors.length === 1);
  assert.match(a.errors[0], /steps of 5/);
  // An unknown table code
  const res = await b.emit('mp:join', { code: 'ZZZZ' });
  assert.match(res.error, /No table/);
});

const golf = require('../../client/src/games/golf6/golfEngine.js');

test('two people and a robot play 6-Card Golf (empty seats are left out)', async () => {
  const gran = player(20, 'Gran'), kid = player(21, 'Kid');
  await until(() => gran.socket.connected && kid.socket.connected);
  const { code } = await gran.emit('mp:create', { game: 'golf' });
  await kid.emit('mp:join', { code });
  await until(() => gran.table?.seats.filter(Boolean).length === 2);
  assert.equal(gran.table.options.holes, 9);
  gran.socket.emit('mp:option', { key: 'holes', value: 2 });       // not one of the choices: ignored
  kid.socket.emit('mp:option', { key: 'holes', value: 1 });        // not the host: ignored
  gran.socket.emit('mp:option', { key: 'holes', value: 3 });
  await until(() => gran.table.options.holes === 3);
  gran.socket.emit('mp:robot', { seat: 3, on: true });
  await until(() => gran.table.seats[3]?.type === 'robot');

  // Each person plays simply: turn over the first face-down cards, then take the discard and swap it in
  const faceDown = g => [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]].find(([r, c]) => !g[r][c].faceUp);
  let peeked = null;
  for (const p of [gran, kid]) {
    p.socket.on('mp:table', t => setTimeout(() => {
      const v = t.view;
      if (!v || t.you == null) return;
      // Privacy: face-down cards and the deck never arrive
      if (v.grids.flat(2).some(c => !c.faceUp && c.id) || v.stock.some(Boolean)) p.sawOthersCards = true;
      if (v.phase === 'holeOver' && t.you === 0) return p.socket.emit('mp:action', { action: { type: 'nextHole' } });
      if (!golf.waitingOn(v).includes(t.you)) return;
      const grid = v.grids[t.you];
      let action;
      if (v.phase === 'peek') { const [row, col] = faceDown(grid); action = { type: 'peek', row, col }; peeked = t.you; }
      else if (!v.drawn) action = { type: 'draw', from: 'discard' };
      else { const [row, col] = faceDown(grid) ?? [0, 0]; action = { type: 'place', row, col }; }
      p.socket.emit('mp:action', { action });
    }, 1));
  }
  gran.socket.emit('mp:start');
  await until(() => gran.table.status === 'playing');
  assert.deepEqual(gran.table.seats.map(s => s.name).slice(0, 2), ['Gran', 'Kid']);
  assert.equal(robotNames(gran.table.seats).length, 1);
  assert.equal(gran.table.view.players, 3);
  await until(() => peeked != null);

  await until(() => gran.table.view.phase === 'gameOver', 20000);
  const v = gran.table.view;
  assert.equal(v.history.length, 3);
  assert.deepEqual(kid.table.view.totals, v.totals);
  assert.ok(v.winners.length >= 1);
  for (const p of [gran, kid]) assert.equal(p.sawOthersCards, false, `${p.name} saw a face-down card`);
});

const train = require('../../client/src/games/train/trainEngine.js');
const trainRules = require('../../client/src/games/train/trainRules.js');

test('a person and two robots play Mexican Train', async () => {
  const grandpa = player(30, 'Grandpa');
  await until(() => grandpa.socket.connected);
  const { code } = await grandpa.emit('mp:create', { game: 'train' });
  await until(() => grandpa.table);
  assert.equal(grandpa.table.options.rounds, 4);
  grandpa.socket.emit('mp:option', { key: 'rounds', value: 3 });          // not one of the choices: ignored
  grandpa.socket.emit('mp:option', { key: 'rounds', value: 7 });
  await until(() => grandpa.table.options.rounds === 7);
  grandpa.socket.emit('mp:option', { key: 'rounds', value: 4 });
  await until(() => grandpa.table.options.rounds === 4);
  for (const seat of [2, 3]) grandpa.socket.emit('mp:robot', { seat, on: true });
  await until(() => grandpa.table.seats.filter(Boolean).length === 3);

  // Grandpa plays the first tile that fits, else draws, else passes
  grandpa.socket.on('mp:table', t => setTimeout(() => {
    const v = t.view;
    if (!v) return;
    if (v.hands.some((h, seat) => seat !== t.you && h.some(Boolean)) || v.boneyard.some(Boolean)) grandpa.sawOthersCards = true;
    if (v.phase === 'roundOver') return grandpa.socket.emit('mp:action', { action: { type: 'nextRound' } });
    if (train.waitingFor(v) !== t.you) return;
    const move = trainRules.legalMoves(v, t.you)[0];
    const action = move ? { type: 'play', ...move } : v.drew || !v.boneyard.length ? { type: 'pass' } : { type: 'draw' };
    grandpa.socket.emit('mp:action', { action });
  }, 1));
  grandpa.socket.emit('mp:start');
  await until(() => grandpa.table.status === 'playing');
  assert.equal(grandpa.table.seats[0].name, 'Grandpa');
  assert.equal(robotNames(grandpa.table.seats).length, 2);
  assert.equal(grandpa.table.view.players, 3);

  await until(() => grandpa.table.view.phase === 'gameOver', 30000);
  assert.equal(grandpa.table.view.history.length, 4);
  assert.equal(grandpa.sawOthersCards, false, 'Grandpa saw someone else\'s tiles');
  assert.deepEqual(code.length, 4);
});

test('the host picks Spades partners and a shorter game', async () => {
  const host = player(30, 'Emily'), friend = player(31, 'Sam');
  await until(() => host.socket.connected && friend.socket.connected);
  const { code } = await host.emit('mp:create', { game: 'spades' });
  await friend.emit('mp:join', { code });
  for (const seat of [2, 3]) host.socket.emit('mp:robot', { seat, on: true });
  await until(() => host.table?.seats.filter(Boolean).length === 4);
  const [r2, r3] = robotNames(host.table.seats);
  assert.deepEqual(host.table.seats.map(s => s.name), ['Emily', 'Sam', r2, r3]);

  // Sam sits opposite Emily (her partner): only the host can move people
  friend.socket.emit('mp:swap', { from: 1, to: 2 });
  host.socket.emit('mp:swap', { from: 1, to: 9 });                     // no such seat: ignored
  host.socket.emit('mp:swap', { from: 1, to: 2 });
  await until(() => host.table.seats[2].name === 'Sam');
  assert.deepEqual(host.table.seats.map(s => s.name), ['Emily', r2, 'Sam', r3]);
  assert.equal(friend.table.you, 2);

  assert.equal(host.table.options.target, 500);
  host.socket.emit('mp:option', { key: 'target', value: 250 });        // not one of the choices: ignored
  host.socket.emit('mp:option', { key: 'target', value: 200 });
  await until(() => host.table.options.target === 200);
  host.socket.emit('mp:start');
  await until(() => host.table.status === 'playing');
  assert.equal(host.table.view.target, 200);

  host.socket.emit('mp:swap', { from: 0, to: 1 });                     // too late once the game's on: ignored
  await new Promise(r => setTimeout(r, 30));
  assert.equal(host.table.seats[0].name, 'Emily');

  // Sam taps Leave: a robot plays for them, and the others are told they've left (not just disconnected)
  friend.socket.emit('mp:leave');
  await until(() => host.table.seats[2].left === true);
  assert.equal(host.table.seats[2].away, true);
  assert.equal(host.table.seats[2].gone, false);
  // …and if they come back, they have their seat again
  await friend.emit('mp:join', { code });
  await until(() => host.table.seats[2].left === false && host.table.seats[2].away === false);
  host.socket.emit('mp:leave');
  friend.socket.emit('mp:leave');
});

// ── The other games: one person and robots play through a hand (Yacht Rock: a whole game) ──
const engines = {
  hearts: require('../../client/src/games/hearts/heartsEngine.js'),
  spades: require('../../client/src/games/spades/spadesEngine.js'),
  bridge: require('../../client/src/games/bridge/bridgeEngine.js'),
  canasta: require('../../client/src/games/canasta/canastaEngine.js'),
  handfoot: require('../../client/src/games/handfoot/handFootEngine.js'),
  dice: require('../../client/src/games/dice/diceEngine.js'),
  euchre: require('../../client/src/games/euchre/euchreEngine.js'),
  gin: require('../../client/src/games/gin/ginEngine.js'),
  checkers: require('../../client/src/games/checkers/checkersEngine.js'),
  backgammon: require('../../client/src/games/backgammon/backgammonEngine.js'),
  chess: require('../../client/src/games/chess/chessEngine.js'),
  fiverow: require('../../client/src/games/fiverow/fiveRowEngine.js'),
  tilerummy: require('../../client/src/games/tilerummy/tileEngine.js'),
  crazy8: require('../../client/src/games/crazy8/crazyEngine.js'),
  fourrow: require('../../client/src/games/fourrow/fourRowEngine.js'),
  seabattle: require('../../client/src/games/seabattle/seaEngine.js'),
  liarsdice: require('../../client/src/games/liarsdice/liarEngine.js'),
  rails: require('../../client/src/games/rails/railsEngine.js'),
  wordtiles: require('../../client/src/games/wordtiles/tilesEngine.js'),
  trivianight: require('../../client/src/games/trivianight/triviaNightEngine.js'),
  tycoon: require('../../client/src/games/tycoon/tycoonEngine.js'),
  cribbage: require('../../client/src/games/cribbage/cribbageEngine.js'),
  pinochle: require('../../client/src/games/pinochle/pinochleEngine.js'),
};

/** Cards this view shows from hands other than `you`'s (Bridge's dummy is allowed once it's on the table). */
function peeked(game, v, you) {
  if (game === 'euchre' && (v.kitty.some(Boolean) || (you !== v.dealer && v.discarded))) return true;
  // Gin shows both hands once someone knocks
  if (game === 'gin') return !['handOver', 'gameOver'].includes(v.phase) && (v.hands[1 - you].some(Boolean) || v.stock.some(Boolean));
  if (['dice', 'checkers', 'chess', 'fourrow'].includes(game)) return false;   // nothing is hidden
  // Sea Battle: the other fleet's ships stay hidden until they're sunk
  if (game === 'seabattle') return v.phase !== 'gameOver' && (v.fleets[1 - you] ?? []).some(ship => ship.cells && !ship.sunk);
  // Liar's Dice: the others' dice stay hidden until someone calls
  if (game === 'liarsdice') return v.phase === 'playing' && v.dice.some((d, seat) => seat !== you && d.some(Boolean));
  // Scenic Rails: cards and trips stay hidden (the trips until the end), and the deck always
  if (game === 'rails') return [...v.deck, ...v.pile].some(x => x != null) || (v.phase !== 'gameOver' && [v.hands, v.trips, v.offers].some(all => all.some((x, seat) => seat !== you && x?.some(y => y != null))));
  if (game === 'backgammon') return 'nextDice' in v;                              // (only the dice to come)
  // Tile Rummy: the other racks and the pool stay hidden until the round is over
  if (game === 'tilerummy') return v.phase === 'playing' && (v.hands.some((h, seat) => seat !== you && h.some(Boolean)) || v.pool.some(Boolean));
  // Crazy Eights: hands are shown when the hand's over; the pile only shows its top card
  if (game === 'crazy8') return v.phase === 'playing' && (v.hands.some((h, seat) => seat !== you && h.some(Boolean)) || v.stock.some(Boolean) || v.pile.slice(0, -1).some(Boolean) || (v.turn !== you && v.drawn != null));
  // Word Tiles: racks are shown at the end; the bag only as how many are in it
  if (game === 'wordtiles') return v.bag.some(Boolean) || (v.phase === 'playing' && v.racks.some((r, seat) => seat !== you && r.some(Boolean)));
  // Trivia Night: the answer, and what the others chose, stay secret until the reveal
  if (game === 'trivianight') return 'questions' in v || (v.phase === 'question' && ('right' in v.question || v.answers.some((x, seat) => seat !== you && x != null)));
  // Tycoon Town: everything's out in the open but the order of the cards
  if (game === 'tycoon') return v.decks.lucky.some(x => x != null) || v.decks.fund.some(x => x != null) || 'nextDice' in v;
  if (game === 'fiverow') return v.hands.some((h, seat) => seat !== you && h.some(Boolean)) || v.deck.some(Boolean);
  // Cribbage: the other hand, the crib and the deck stay hidden until the show
  if (game === 'cribbage') return !['show', 'gameOver'].includes(v.phase) && (v.hands[1 - you].some(Boolean) || v.crib.some(Boolean) || v.deck.some(Boolean));
  if (v.robotPlan) return true;
  const hands = v.table ? v.table.hands : v.hands;
  const dummy = game === 'bridge' && engines.bridge.dummyShown(v) ? v.contract.dummy : -1;
  if (hands.some((h, seat) => seat !== you && seat !== dummy && h.some(Boolean))) return true;
  if (game === 'handfoot' && (v.feet.flat().some(Boolean) || v.turnStart)) return true;   // feet stay face down
  return (game === 'canasta' || game === 'handfoot') && v.stock.some(Boolean);
}

let nextId = 40;          // (ids from 40 up; the tests below use 100+ so they never clash)
const tablesToPlay = [...Object.keys(engines).map(game => [game, ['dice', 'gin', 'checkers', 'chess', 'cribbage', 'backgammon', 'fourrow', 'seabattle'].includes(game) ? [1] : [1, 2, 3]]), ['handfoot', [1, 2]], ['fiverow', [1]], ['fiverow', [1, 2]]];
for (const [game, robots] of tablesToPlay) {
  test(`a person and ${robots.length} robot${robots.length > 1 ? 's' : ''} play ${game}`, async () => {
    const me = player(nextId++, 'Aunt Jo');
    await until(() => me.socket.connected);
    await me.emit('mp:create', { game });
    await until(() => me.table);
    for (const seat of robots) me.socket.emit('mp:robot', { seat, on: true });
    await until(() => me.table.seats.filter(Boolean).length === robots.length + 1);
    assert.equal(robotNames(me.table.seats).length, robots.length);

    const engine = engines[game];
    const done = v => (game === 'dice' ? v.phase === 'gameOver' : ['handOver', 'gameOver', 'show'].includes(v.phase));
    let sawSomething = false, passedHand = -1;
    const views = [];                       // (every picture of the game we're sent, to see what the robots had to react to)
    me.socket.on('mp:table', t => { if (t.view && t.view !== views.at(-1)) views.push(t.view); });
    me.socket.on('mp:table', t => setTimeout(() => {
      const v = t.view;
      if (!v) return;
      if (peeked(game, v, t.you)) sawSomething = true;
      const mine = engine.waitingOn ? engine.waitingOn(v).includes(t.you) : engine.waitingFor(v) === t.you;
      if (!mine || done(v)) return;
      // Canasta, Hand and Foot: just draw and throw a card away; the rest: play as a robot would, from what we can see
      // (Hand and Foot: a partner asking "may I go out?" gets a yes)
      const action = game === 'handfoot' && v.outAsk === 'asking' ? { type: 'answerOut', yes: true }
        : game === 'canasta' || game === 'handfoot'
          ? (v.phase === 'draw' ? { type: 'draw' } : { type: 'discard', id: v.hands[t.you][0].id })
        : engine.robotAction(v, t.you, 'medium');
      // Hearts, Cribbage, Sea Battle: the others' passes (or crib cards, or fleets) arrive before ours is counted, so only
      // pass or throw to the crib once a hand (In Euchre, "pass" is a bid, and you may pass in both rounds)
      if ((game === 'hearts' && action.type === 'pass') || (game === 'cribbage' && action.type === 'discard') || (game === 'seabattle' && action.type === 'place') || (game === 'rails' && v.phase === 'choosing')) {
        if (passedHand === v.handNo) return;
        passedHand = v.handNo;
      }
      me.socket.emit('mp:action', { action });
    }, 1));
    me.socket.emit('mp:start');
    await until(() => me.table.status === 'playing');
    await until(() => done(me.table.view), 60000);
    assert.equal(sawSomething, false, `saw cards that should be hidden in ${game}`);
    assert.deepEqual(me.errors, []);
    // The robots react to how it went (in these tests they always do; really, now and then) —
    // whenever something happened worth reacting to: some hands have nothing (a tie, say, or
    // a score that hardly moved), and then they rightly say nothing
    const seats = me.table.seats;
    const lastSaid = new Map();
    const due = views.slice(1).some((v, i) => reactionsFor(moments(game, views[i], v), {
      robots: seat => (seats[seat]?.type === 'robot' ? robotNamed(seats[seat].name) : null),
      isPerson: seat => seats[seat]?.type === 'human', lastSaid, rng: () => 0,
    }).length > 0);
    if (due) await until(() => me.reactions.some(r => r.seat !== 0));
    assert.ok(me.reactions.every(r => REACTIONS.includes(r.emoji)));
  });
}

test('someone who asked to be told is notified when a guest arrives while they are away', async () => {
  const host = player(21, 'Mom');
  await until(() => host.socket.connected);
  const { code } = await host.emit('mp:create', { game: 'spades' });
  await until(() => host.table);
  host.socket.emit('mp:watch', { on: true });
  await until(() => host.table.seats[0].watching === true);
  const sent = () => notices.filter(n => n.message.url === `/together/${code}`);

  // While Mom is still at the table, she sees her guest arrive for herself
  const aunt = player(22, 'Aunt Jo');
  await until(() => aunt.socket.connected);
  await aunt.emit('mp:join', { code });
  await until(() => host.table.seats[1]?.name === 'Aunt Jo');
  assert.equal(sent().length, 0);
  aunt.socket.disconnect();

  // Mom sends an invitation and closes the app: her seat is kept for her
  host.socket.disconnect();
  await new Promise(r => setTimeout(r, 30));
  assert.ok(tables.tables.has(code));

  // Grandpa follows the link later: Mom gets one notification…
  const grandpa = player(23, 'Grandpa');
  await until(() => grandpa.socket.connected);
  await grandpa.emit('mp:join', { code });
  await until(() => sent().length === 1);
  assert.deepEqual(sent()[0].userIds, [21]);
  assert.equal(sent()[0].message.title, 'Grandpa is ready to play Spades!');
  assert.equal(grandpa.table.seats[0].watching, true);       // so he can see Mom's been told

  // …and not another each time his iPad wakes up and reconnects
  grandpa.socket.disconnect();
  const again = player(23, 'Grandpa');
  await until(() => again.socket.connected);
  await again.emit('mp:join', { code });
  await until(() => again.table?.you === 2);
  await new Promise(r => setTimeout(r, 30));
  assert.equal(sent().length, 1);

  // Mom taps the notification and is back in her seat
  const back = player(21, 'Mom');
  await until(() => back.socket.connected);
  await back.emit('mp:join', { code });
  await until(() => back.table?.you === 0);

  // She can switch it off again
  back.socket.emit('mp:watch', { on: false });
  await until(() => back.table.seats[0].watching === false);
});

test('an app put into the background counts as away, so the host is told a guest has arrived', async () => {
  const host = player(41, 'Mom');
  await until(() => host.socket.connected);
  const { code } = await host.emit('mp:create', { game: 'spades' });
  await until(() => host.table);
  host.socket.emit('mp:watch', { on: true });
  await until(() => host.table.seats[0].watching === true);
  const sent = () => notices.filter(n => n.message.url === `/together/${code}`);

  // Mom puts her iPad down: still connected (iOS freezes the app), but the app said it was going
  host.socket.emit('mp:visible', { visible: false });
  await new Promise(r => setTimeout(r, 20));
  const guest = player(42, 'Grandpa');
  await until(() => guest.socket.connected);
  await guest.emit('mp:join', { code });
  await until(() => sent().length === 1);
  assert.deepEqual(sent()[0].userIds, [41]);
  // Each notification has its own tag (an iPad shows one replacing another silently)
  assert.match(sent()[0].message.tag, new RegExp(`^table-${code}-\\d+$`));
  host.socket.disconnect();
  guest.socket.disconnect();
});

test('someone who asked for notifications is told it\'s their turn when they\'re away — once a turn', async () => {
  const mom = player(51, 'Mom');
  await until(() => mom.socket.connected);
  const { code } = await mom.emit('mp:create', { game: 'rook' });
  for (const seat of [1, 2, 3]) mom.socket.emit('mp:robot', { seat, on: true });
  await until(() => mom.table?.seats.every(Boolean));
  mom.socket.emit('mp:watch', { on: true });
  await until(() => mom.table.seats[0].watching === true);
  mom.socket.emit('mp:start');
  await until(() => mom.table.status === 'playing');
  const turns = () => notices.filter(n => n.message.url === `/together/${code}` && n.message.title === 'Your turn in Rook!');

  // The dealer is seat 3, so Mom bids first. While she's looking at the game, no notification
  assert.equal(engine.waitingFor(mom.table.view), 0);
  await new Promise(r => setTimeout(r, 120));
  assert.equal(turns().length, 0);

  // She puts the iPad down: told once, however long she's away
  mom.socket.emit('mp:visible', { visible: false });
  await until(() => turns().length === 1);
  assert.deepEqual(turns()[0].userIds, [51]);
  assert.match(turns()[0].message.tag, new RegExp(`^turn-${code}-\\d+$`));
  await new Promise(r => setTimeout(r, 120));
  assert.equal(turns().length, 1);

  // She comes back and bids; the next time it's her turn and she's away, she's told again
  mom.socket.emit('mp:visible', { visible: true });
  const v = mom.table.view;
  mom.socket.emit('mp:action', { action: { type: 'bid', bid: engine.mustBid(v) ? 70 : 'pass' } });
  await until(() => engine.waitingFor(mom.table.view) !== 0 || mom.table.view.phase !== 'bidding');
  mom.socket.emit('mp:visible', { visible: false });
  await until(() => turns().length === 2, 10000);

  // Someone who didn't ask isn't told
  assert.ok(notices.every(n => !n.userIds.includes(52)));
  mom.socket.disconnect();
});

test('the host going back to play something else keeps the table open; closing it ends it for everyone', async () => {
  const host = player(31, 'Emily');
  await until(() => host.socket.connected);
  const { code } = await host.emit('mp:create', { game: 'golf' });
  await until(() => host.table);

  // Emily sends the code and goes off to play something else
  host.socket.emit('mp:leave');
  await new Promise(r => setTimeout(r, 30));
  assert.ok(tables.tables.has(code));

  // 45 minutes later her friend types the code in: the table's still there, and Emily's seat
  const friend = player(32, 'Sam');
  await until(() => friend.socket.connected);
  assert.deepEqual(await friend.emit('mp:join', { code }), { ok: true, code });
  await until(() => friend.table?.seats[1]?.name === 'Sam');
  assert.equal(friend.table.seats[0].name, 'Emily');
  assert.equal(friend.table.seats[0].connected, false);       // shown as away

  // A guest who leaves gives up their seat (the table stays)
  friend.socket.emit('mp:leave');
  await new Promise(r => setTimeout(r, 30));
  assert.equal(tables.tables.get(code).seats[1], null);

  // Emily comes back, her friend rejoins — and then she closes the table: he's told
  const back = player(31, 'Emily');
  await until(() => back.socket.connected);
  await back.emit('mp:join', { code });
  await until(() => back.table?.you === 0 && back.table.seats[0].connected);
  const sam = player(32, 'Sam');
  const closed = [];
  sam.socket.on('mp:closed', c => closed.push(c.code));
  await until(() => sam.socket.connected);
  await sam.emit('mp:join', { code });
  await until(() => back.table.seats.filter(Boolean).length === 2);
  back.socket.emit('mp:leave', { close: true });
  await until(() => closed.length === 1);
  assert.deepEqual(closed, [code]);
  assert.equal(tables.tables.has(code), false);
  assert.match((await sam.emit('mp:join', { code })).error, /No table with that code/);
});

test('a bad message never brings the server down', async () => {
  const p = player(141, 'Prankster');
  await until(() => p.socket.connected);
  const { code } = await p.emit('mp:create', { game: 'hearts' });
  await until(() => p.table);
  // Every event, with nothing (a browser sends null), and with nonsense
  const events = ['mp:join', 'mp:sit', 'mp:stand', 'mp:robot', 'mp:level', 'mp:option', 'mp:swap', 'mp:watch',
    'mp:start', 'mp:action', 'mp:react', 'mp:leave'];
  for (const e of events) {
    p.socket.emit(e, null);
    p.socket.emit(e, 42);
    p.socket.emit(e, { seat: 'x', action: { type: 'play', cardId: {} } });
  }
  await new Promise(r => setTimeout(r, 50));
  // Still answering: a newcomer can open and join tables
  const q = player(142, 'Newcomer');
  await until(() => q.socket.connected);
  const res = await q.emit('mp:create', { game: 'gin' });
  assert.match(res.code, /^[A-Z]{4}$/);
  assert.ok(tables.tables.has(code));                 // (and leaving with nothing said kept the host's table open)
});

test('"Rejoin your table" comes from the server, so it works on any device you sign in on', async () => {
  const dad = player(151, 'Dad');
  await until(() => dad.socket.connected);
  assert.deepEqual(await dad.emit('mp:mine', null), { tables: [] });
  const mom = player(152, 'Mom');
  await until(() => mom.socket.connected);
  const { code } = await mom.emit('mp:create', { game: 'handfoot' });
  await dad.emit('mp:join', { code });
  for (const seat of [2, 3]) mom.socket.emit('mp:robot', { seat, on: true });
  await until(() => mom.table?.seats.filter(Boolean).length === 4);
  mom.socket.emit('mp:start');
  await until(() => dad.table?.status === 'playing');

  // Dad takes a break and plays Solitaire on his iPad's home-screen app (a different device, as far as the app knows)
  dad.socket.disconnect();
  const ipad = player(151, 'Dad');
  await until(() => ipad.socket.connected);
  assert.deepEqual(await ipad.emit('mp:mine', null), { tables: [{ code, game: 'handfoot', name: 'Hand and Foot', status: 'playing' }] });

  // Someone who isn't at the table isn't offered it
  const aunt = player(153, 'Aunt Jo');
  await until(() => aunt.socket.connected);
  assert.deepEqual(await aunt.emit('mp:mine', null), { tables: [] });
});

test('Trivia Night: the clock moves the game on when nobody answers, and everyone is told how long is left', async () => {
  const [mom, dad] = [player(211, 'Mom'), player(212, 'Dad')];
  await until(() => mom.socket.connected && dad.socket.connected);
  const { code } = await mom.emit('mp:create', { game: 'trivianight' });
  await dad.emit('mp:join', { code });
  mom.socket.emit('mp:option', { key: 'seconds', value: 20 });
  await until(() => dad.table?.options.seconds === 20);
  assert.equal(dad.table.clock, null);                         // (nothing to time in the lobby)
  mom.socket.emit('mp:start');
  await until(() => dad.table.view);
  assert.ok(dad.table.clock.left > 0 && dad.table.clock.left <= dad.table.clock.total);
  mom.socket.emit('mp:action', { action: { type: 'timeUp' } });   // only the table's own clock can do this
  await new Promise(r => setTimeout(r, 30));
  assert.equal(dad.table.view.phase, 'question');
  mom.socket.emit('mp:action', { action: { type: 'answer', choice: 1 } });
  await until(() => dad.table.view.answered[0]);
  assert.equal(dad.table.view.answers[0], null);
  await until(() => dad.table.view.phase === 'reveal');
  assert.deepEqual(dad.table.view.answers, [1, null]);
  await until(() => dad.table.view.n === 1);                    // …and on to the next by itself
  mom.socket.emit('mp:leave');
  dad.socket.emit('mp:leave');
});

test('Draw and Guess: the drawing goes to everyone, only from the artist, and the word stays secret', async () => {
  const [mom, dad, kid] = [player(221, 'Mom'), player(222, 'Dad'), player(223, 'Kid')];
  await until(() => [mom, dad, kid].every(p => p.socket.connected));
  const { code } = await mom.emit('mp:create', { game: 'drawguess' });
  await dad.emit('mp:join', { code });
  await kid.emit('mp:join', { code });
  mom.socket.emit('mp:option', { key: 'seconds', value: 120 });
  await until(() => dad.table?.options.seconds === 120);
  mom.socket.emit('mp:start');
  await until(() => dad.table.view && mom.table.view);
  assert.equal(dad.table.view.options, null);
  const word = mom.table.view.options[1];
  mom.socket.emit('mp:action', { action: { type: 'choose', choice: 1 } });
  await until(() => dad.table.view.phase === 'draw');
  assert.equal(mom.table.view.word, word);
  assert.ok(!JSON.stringify(dad.table.view).includes(word));

  const got = [];
  dad.socket.on('mp:ink', m => got.push(m));
  const key = dad.table.view.ink;
  dad.socket.emit('mp:ink', { op: { t: 's', id: 9, c: 0, w: 0, p: [1, 1] } });        // not the artist
  mom.socket.emit('mp:ink', { op: { t: 's', id: 1, c: 0, w: 0, p: ['x', 1] } });      // nonsense
  mom.socket.emit('mp:ink');
  mom.socket.emit('mp:ink', { op: { t: 's', id: 1, c: 3, w: 1, p: [10, 20] } });
  mom.socket.emit('mp:ink', { op: { t: 'm', id: 1, p: [30, 40] } });
  await until(() => got.length === 2);
  assert.deepEqual(got[0], { key, op: { t: 's', id: 1, c: 3, w: 1, p: [10, 20] } });
  // Someone who comes back gets the whole drawing
  assert.deepEqual(await dad.emit('mp:inkAll', null), { key, strokes: [{ id: 1, c: 3, w: 1, p: [10, 20, 30, 40] }] });

  // Only the artist can skip, while they're here
  dad.socket.emit('mp:action', { action: { type: 'skip' } });
  await until(() => dad.errors.length > 0);
  assert.match(dad.errors.at(-1), /Mom is still drawing/);
  dad.socket.emit('mp:action', { action: { type: 'guess', text: word.toUpperCase() } });
  kid.socket.emit('mp:action', { action: { type: 'guess', text: word } });
  await until(() => mom.table.view.phase === 'reveal');
  assert.equal(dad.table.view.word, word);
  mom.socket.emit('mp:ink', { op: { t: 'c' } });                                     // too late to change it
  await until(() => dad.table.view.n === 1);                                          // (the clock moves on)
  assert.deepEqual((await dad.emit('mp:inkAll', null)).strokes, []);                  // a clean sheet
  assert.equal(got.length, 2);
  for (const p of [mom, dad, kid]) p.socket.emit('mp:leave');
});

test('Draw and Guess for two: a team against one clock, with a score to save and pictures to look back on', async () => {
  const [mom, dad] = [player(231, 'Mom'), player(232, 'Dad')];
  await until(() => [mom, dad].every(p => p.socket.connected));
  const { code } = await mom.emit('mp:create', { game: 'drawguess' });
  await dad.emit('mp:join', { code });
  const scored = [];
  dad.socket.on('mp:scored', m => scored.push(m));
  mom.socket.emit('mp:start');
  await until(() => dad.table?.view?.phase === 'ready' && mom.table.view);
  assert.equal(dad.table.clock, null);
  dad.socket.emit('mp:action', { action: { type: 'go' } });
  await until(() => mom.table.view.phase === 'choose');
  assert.ok(mom.table.clock);
  const word = mom.table.view.options[0];
  mom.socket.emit('mp:action', { action: { type: 'choose', choice: 0 } });
  await until(() => dad.table.view.phase === 'draw');
  mom.socket.emit('mp:ink', { op: { t: 's', id: 1, c: 3, w: 1, p: [10, 20] } });
  await dad.emit('mp:inkAll', null);
  assert.deepEqual((await dad.emit('mp:inkRecap', null)).drawings, {});       // not until the end
  dad.socket.emit('mp:action', { action: { type: 'guess', text: word } });
  await until(() => dad.table.view.phase === 'choose' && dad.table.view.drawer === 1);
  dad.socket.emit('mp:action', { action: { type: 'choose', choice: 0 } });
  await until(() => mom.table.view.phase === 'draw');
  dad.socket.emit('mp:ink', { op: { t: 's', id: 2, c: 0, w: 0, p: [5, 5] } });
  await until(() => mom.table.view.phase === 'gameOver');                      // (the clock ran out)
  await until(() => scored.length === 1);
  assert.deepEqual(teamScores, [{ game: 'drawguess', userIds: [231, 232], names: ['Mom', 'Dad'], score: 1, durationS: 180, difficulty: 'easy-3' }]);
  const { drawings } = await mom.emit('mp:inkRecap', null);
  assert.deepEqual(mom.table.view.history.map(h => drawings[h.key]), [[{ id: 1, c: 3, w: 1, p: [10, 20] }], [{ id: 2, c: 0, w: 0, p: [5, 5] }]]);
  // Playing again starts with nothing in the gallery
  mom.socket.emit('mp:action', { action: { type: 'newGame' } });
  await until(() => mom.table.view.phase === 'ready');
  assert.deepEqual((await mom.emit('mp:inkRecap', null)).drawings, {});
  mom.socket.emit('mp:leave');
  dad.socket.emit('mp:leave');
});

test('Word Spies: people only, teams from the seats, and the key stays secret', async () => {
  const [mom, dad, kid, gran] = [player(201, 'Mom'), player(202, 'Dad'), player(203, 'Kid'), player(204, 'Gran')];
  await until(() => [mom, dad, kid, gran].every(p => p.socket.connected));
  const { code } = await mom.emit('mp:create', { game: 'wordspies' });
  for (const p of [dad, kid]) await p.emit('mp:join', { code });
  assert.equal(mom.table.options.mode, 'together');
  assert.equal(mom.table.options.clues, 'word');
  mom.socket.emit('mp:option', { key: 'clues', value: 'emoji' });
  await until(() => mom.table.options.clues === 'emoji');
  mom.socket.emit('mp:option', { key: 'clues', value: 'word' });
  await until(() => mom.table.options.clues === 'word');

  // No robots, not even when asked
  mom.socket.emit('mp:robot', { seat: 3, on: true });
  await new Promise(r => setTimeout(r, 30));
  assert.equal(mom.table.seats.filter(Boolean).length, 3);

  // Teams need two each: three people aren't enough
  mom.socket.emit('mp:option', { key: 'mode', value: 'teams' });
  await until(() => mom.table.options.mode === 'teams');
  mom.socket.emit('mp:start');
  await until(() => mom.errors.length > 0);
  assert.match(mom.errors.at(-1), /at least 2 players each/);
  assert.equal(mom.table.status, 'lobby');

  await gran.emit('mp:join', { code });
  mom.socket.emit('mp:start');
  await until(() => [mom, dad, kid, gran].every(p => p.table?.status === 'playing' && p.table.view));
  const v = mom.table.view;
  assert.deepEqual(v.side, [0, 1, 0, 1]);
  assert.deepEqual(v.cluers, [0, 1]);
  // The clue givers (Mom and Dad) see the key; the guessers don't — and nobody is sent the whole state
  assert.equal(mom.table.view.mine.length, 25);
  assert.equal(dad.table.view.mine.length, 25);
  assert.equal(kid.table.view.mine, null);
  assert.equal(gran.table.view.mine, null);
  for (const p of [mom, dad, kid, gran]) assert.equal(p.table.view.key, undefined);

  // Kid can't take over the clues while Mom's here…
  kid.socket.emit('mp:action', { action: { type: 'takeClues' } });
  await until(() => kid.errors.length > 0);
  assert.match(kid.errors.at(-1), /Mom is still here/);

  // A clue, and a guess by the right team
  const t = v.turn;
  const cluer = [mom, dad][t], guesser = [kid, gran][t];
  cluer.socket.emit('mp:action', { action: { type: 'clue', word: 'xylophone', count: 2 } });
  await until(() => guesser.table.view.phase === 'guess');
  assert.equal(guesser.table.view.clue.word, 'xylophone');
  // (One of their own words, from the clue giver's key: a random card could be the trap,
  // which would end the game before the rest of this test)
  const card = cluer.table.view.mine.indexOf(t === 0 ? 'a' : 'b');
  guesser.socket.emit('mp:action', { action: { type: 'guess', card } });
  await until(() => guesser.table.view.shown[card] !== null);
  assert.equal(guesser.table.view.phase, 'guess');           // right, so still guessing

  // …but once Mom has gone, Kid can
  mom.socket.disconnect();
  await until(() => kid.table.seats[0].connected === false);
  kid.socket.emit('mp:action', { action: { type: 'takeClues' } });
  await until(() => kid.table.view.cluers[0] === 2);
  assert.equal(kid.table.view.mine.length, 25);
  // …and no robot is offered to stand in for her
  await new Promise(r => setTimeout(r, 120));
  dad.socket.emit('mp:standIn', { seat: 0 });
  await new Promise(r => setTimeout(r, 30));
  assert.equal(dad.table.seats[0].away, false);
});
