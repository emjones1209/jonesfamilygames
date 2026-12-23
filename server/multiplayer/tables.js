/**
 * Play-together tables: a family member opens a table for a game and shares
 * its short code; the others join from their own devices. Empty seats can be
 * filled with robots. The server holds the game (using the same rules code as
 * the browser), checks every move, runs the robots, and sends each player only
 * what they're allowed to see.
 *
 * Tables live in memory: they're for playing together in one sitting, so a
 * server restart simply ends any game in progress.
 *
 * Socket events from a player (all authenticated by their login token):
 *   mp:create { game }        → ack { code }      open a table (you take seat 1)
 *   mp:join   { code }        → ack { ok|error }  join or rejoin a table
 *   mp:sit    { seat }                            take an empty seat (or a robot's, once playing)
 *   mp:stand                                      give up your seat (before the game starts)
 *   mp:robot  { seat, on }                        put a robot in an empty seat, or take it out
 *   mp:swap   { from, to }                        swap two seats, e.g. to choose partners (host only)
 *   mp:level  { level }                           robots' skill (host only)
 *   mp:option { key, value }                      a game setting, e.g. Golf's holes or Spades' winning score (host only)
 *   mp:start                                      deal (host only, every seat filled — or, for games
 *                                                 with a minimum, enough of them; empty seats are dropped)
 *   mp:action { action }                          a move in the game
 *   mp:standIn { seat }                           let a robot play for someone who's been gone a while
 *                                                 (anyone still at the table may choose to, or wait)
 *   mp:react  { emoji }                           a quick reaction everyone sees
 *   mp:leave  { close }                           leave the table. The host leaving the lobby keeps it open
 *                                                 (and their seat) for guests still to come, unless `close`
 *   (to everyone at a closed table: mp:closed)
 *   mp:watch  { on }                              notify me (on my phone) when someone arrives, or it's my
 *                                                 turn, while I'm away
 *   mp:visible { visible }                        the app has gone into the background (or come back): someone
 *                                                 whose app is in the background counts as away
 *   mp:ink    { op }                              a little more of the drawing, from whoever's drawing: passed on
 *                                                 to the others as mp:ink { key, op } (see games/drawguess/ink.js)
 *   mp:inkAll                  → ack { key, strokes }   the drawing so far (on arriving, or reconnecting)
 *   mp:inkRecap                → ack { drawings: { key: strokes } }   every drawing, once the game's over
 *   mp:mine                    → ack { tables }   the open tables I have a seat at, latest first (for "Rejoin your table")
 * To each player:
 *   mp:table  { code, game, status, hostId, level, options, clock, you, seats, view }
 *   mp:scored { code }                            the team's result is on the leaderboard now
 *   mp:reaction { seat, emoji }                   (robots send them too, now and then: see chatter.js)
 *
 * Notifications: someone who sends an invitation and puts their iPad down can
 * ask to be told when a guest turns up, and when it's their turn. `notify(userIds,
 * message)` (see notify/push.js) is called for them when someone arrives at the
 * table and they aren't there, or when the game has been waiting on them a little
 * while (turnNotifyMs) with their app closed or in the background.
 */
// seats: the table's size; minSeats: fewest players a game can start with (else every seat)
// moves: a player's own moves; tableMoves: moves anyone at the table can make (e.g. deal again)
// pace: robots take this many times longer over each step (for games whose turns are several steps)
// noRobots: people only (no robots in seats, nor standing in for someone who's gone)
// seatOrder: the game is told which lobby seats were filled (Word Spies' teams alternate round the table)
// An engine may also have:
//   clockOf(state) → { key, ms, action, after } | null: a time limit. If the key is still the same
//     ms later, the table makes that action by itself (after: ms more that will follow it, for the
//     time shown). Everyone is sent how long is left.
//   inkFor(state) → { key, seat }: which drawing is on the table, and who may add to it (see mp:ink)
//   teamResult(state) → { score, durationS, difficulty } | null: at the end of a game played as a
//     team, what to put on the leaderboard (see saveTeamScore)
//   robotDelay(state): how long a robot thinks (ms), if not the usual moment
// allow(table, move): a game's own check on a move, at the table (returns why it isn't allowed, or null)
const load = name => require(`../../client/src/games/${name}.js`);
const GAMES = {
  rook: {
    name: 'Rook', seats: 4, engine: require('../../client/src/games/rook/rookEngine.js'),
    moves: ['bid', 'nest', 'play'], tableMoves: ['nextHand', 'newGame'],
  },
  golf: {
    name: '6-Card Golf', seats: 4, minSeats: 2, engine: require('../../client/src/games/golf6/golfEngine.js'),
    moves: ['peek', 'draw', 'place', 'discard', 'flip'], tableMoves: ['nextHole', 'newGame'],
    options: { holes: { values: [1, 3, 9], default: 9 } },
  },
  train: {
    name: 'Mexican Train', seats: 4, minSeats: 2, engine: require('../../client/src/games/train/trainEngine.js'),
    moves: ['play', 'draw', 'pass'], tableMoves: ['nextRound', 'newGame'],
    options: { rounds: { values: [4, 7, 13], default: 4 } },
  },
  tilerummy: {
    name: 'Tile Rummy', seats: 4, minSeats: 2, engine: load('tilerummy/tileEngine'), pace: 1.4,
    moves: ['play', 'draw'], tableMoves: ['nextRound', 'newGame'],
    options: { rounds: { values: [1, 3, 5], default: 1 } },
  },
  tycoon: {
    name: 'Tycoon Town', seats: 4, minSeats: 2, engine: load('tycoon/tycoonEngine'),
    moves: ['roll', 'bail', 'useCard', 'buy', 'decline', 'build', 'sell', 'mortgage', 'unmortgage', 'pay', 'bankrupt', 'propose', 'answer', 'endTurn'],
    tableMoves: ['newGame'],
    options: { length: { values: ['short', 'standard', 'full'], default: 'short' } },
  },
  crazy8: {
    name: 'Crazy Eights', seats: 4, minSeats: 2, engine: load('crazy8/crazyEngine'), pace: 1.2,
    moves: ['play', 'draw', 'pass'], tableMoves: ['nextHand', 'newGame'],
    options: { target: { values: [0, 100, 200], default: 100 } },
  },
  fourrow: {
    name: 'Four in a Row', seats: 2, engine: load('fourrow/fourRowEngine'),
    moves: ['drop'], tableMoves: ['newGame'],
  },
  seabattle: {
    name: 'Sea Battle', seats: 2, engine: load('seabattle/seaEngine'), pace: 1.5,
    moves: ['place', 'fire'], tableMoves: ['newGame'],
    options: { sea: { values: ['small', 'full'], default: 'full' } },
  },
  liarsdice: {
    name: "Liar's Dice", seats: 6, minSeats: 2, engine: load('liarsdice/liarEngine'), pace: 2,
    moves: ['bid', 'call'], tableMoves: ['nextRound', 'newGame'],
    options: { dice: { values: [3, 5], default: 5 } },
  },
  rails: {
    name: 'Scenic Rails', seats: 4, minSeats: 2, engine: load('rails/railsEngine'), pace: 1.2,
    moves: ['keep', 'draw', 'lay', 'trips', 'pass'], tableMoves: ['newGame'],
    options: { trains: { values: [25, 40], default: 25 } },
  },
  wordtiles: {
    name: 'Word Tiles', seats: 4, minSeats: 2, engine: load('wordtiles/tilesEngine'), pace: 1.5,
    moves: ['place', 'swap', 'pass'], tableMoves: ['newGame'],
  },
  hearts: {
    name: 'Hearts', seats: 4, engine: load('hearts/heartsEngine'),
    moves: ['pass', 'play'], tableMoves: ['nextHand', 'newGame'],
  },
  spades: {
    name: 'Spades', seats: 4, engine: load('spades/spadesEngine'),
    moves: ['bid', 'play'], tableMoves: ['nextHand', 'newGame'],
    options: { target: { values: [200, 300, 500], default: 500 } },
  },
  bridge: {
    name: 'Bridge', seats: 4, engine: load('bridge/bridgeEngine'),
    moves: ['bid', 'play'], tableMoves: ['nextHand'],
  },
  euchre: {
    name: 'Euchre', seats: 4, engine: load('euchre/euchreEngine'),
    moves: ['call', 'pass', 'discard', 'play'], tableMoves: ['nextHand', 'newGame'],
  },
  gin: {
    name: 'Gin Rummy', seats: 2, engine: load('gin/ginEngine'), pace: 1.2,
    moves: ['draw', 'pass', 'discard', 'knock'], tableMoves: ['nextHand', 'newGame'],
  },
  pinochle: {
    name: 'Pinochle', seats: 4, engine: load('pinochle/pinochleEngine'),
    moves: ['bid', 'trump', 'pass', 'passBack', 'ready', 'play'], tableMoves: ['nextHand', 'newGame'],
  },
  cribbage: {
    name: 'Cribbage', seats: 2, engine: load('cribbage/cribbageEngine'),
    moves: ['discard', 'play'], tableMoves: ['nextHand', 'newGame'],
  },
  backgammon: {
    name: 'Backgammon', seats: 2, engine: load('backgammon/backgammonEngine'),
    moves: ['roll', 'double', 'take', 'drop', 'move'], tableMoves: ['newGame'],
    options: { matchTo: { values: [1, 3, 5], default: 1 } },
  },
  checkers: {
    name: 'Checkers', seats: 2, engine: load('checkers/checkersEngine'),
    moves: ['move', 'resign'], tableMoves: ['newGame'],
  },
  chess: {
    name: 'Chess', seats: 2, engine: load('chess/chessEngine'),
    moves: ['move', 'resign'], tableMoves: ['newGame'],
  },
  fiverow: {
    name: 'Consequence', seats: 4, minSeats: 2, engine: load('fiverow/fiveRowEngine'),
    moves: ['play', 'swapDead', 'pass'], tableMoves: ['newGame'],
  },
  canasta: {
    name: 'Canasta', seats: 4, engine: load('canasta/canastaEngine'), pace: 2,
    moves: ['draw', 'takePile', 'meld', 'undo', 'discard'], tableMoves: ['nextHand', 'newGame'],
  },
  handfoot: {
    name: 'Hand and Foot', seats: 4, minSeats: 3, engine: load('handfoot/handFootEngine'), pace: 2,
    moves: ['draw', 'takePile', 'meld', 'undo', 'discard', 'askOut', 'answerOut'], tableMoves: ['nextHand', 'newGame'],
  },
  dice: {
    name: 'Yacht Rock', seats: 4, minSeats: 2, engine: load('dice/diceEngine'), pace: 1.8,
    moves: ['roll', 'hold', 'score'], tableMoves: ['newGame'],
  },
  trivianight: {
    name: 'Trivia Night', seats: 8, minSeats: 2, engine: load('trivianight/triviaNightEngine'),
    moves: ['answer'], tableMoves: ['next', 'newGame'],
    options: {
      category: { values: ['mixed', 'bible', 'history', 'geography'], default: 'mixed' },
      difficulty: { values: ['easy', 'medium', 'hard', 'mixed'], default: 'easy' },
      count: { values: [10, 15, 20], default: 10 }, seconds: { values: [20, 40, 0], default: 40 },
    },
  },
  // People only, too. The drawing goes round the table by itself (mp:ink)
  drawguess: {
    name: 'Draw and Guess', seats: 8, minSeats: 2, engine: load('drawguess/drawEngine'), noRobots: true,
    moves: ['choose', 'guess', 'skip'], tableMoves: ['go', 'next', 'newGame'],
    options: {
      words: { values: ['easy', 'medium', 'hard'], default: 'easy' }, rounds: { values: [1, 2, 3], default: 2 },
      seconds: { values: [60, 90, 120], default: 90 }, minutes: { values: [2, 3, 5], default: 3 },
    },
    // Giving up on a drawing is up to the artist, unless they've gone (or it's two playing as a team)
    allow: (table, move) => {
      if (table.state.race) return null;
      const artist = table.seats[table.state.drawer];
      return move.type === 'skip' && move.seat !== table.state.drawer && artist?.connected ? `${artist.name} is still drawing.` : null;
    },
  },
  // A word game for people only: no robots, not even to stand in for someone who's gone
  wordspies: {
    name: 'Word Spies', seats: 8, minSeats: 2, engine: load('wordspies/wordSpiesEngine'), noRobots: true, seatOrder: true,
    moves: ['clue', 'guess', 'endTurn', 'takeClues', 'giveUp'], tableMoves: ['newGame'],
    options: {
      mode: { values: ['together', 'teams'], default: 'together' }, turns: { values: [11, 9, 7], default: 9 },
      clues: { values: ['word', 'emoji'], default: 'word' },
    },
    // Taking over the clues (and so seeing the key) only when your clue giver has gone
    allow: (table, move) => {
      if (move.type !== 'takeClues') return null;
      const cluer = table.seats[table.state.cluers?.[table.state.side[move.seat]]];
      return cluer?.connected ? `${cluer.name} is still here giving the clues.` : null;
    },
  },
};

// (The dictionary is big, so it's only opened when a table first needs it)
GAMES.wordtiles.engine.setDictionary(() => load('wordtiles/dictionary').fromData(load('wordtiles/wordListData')));
GAMES.trivianight.engine.setQuestions(require('../db/seedTrivia').ALL_QUESTIONS);

const defaultOptions = game => Object.fromEntries(
  Object.entries(GAMES[game].options ?? {}).map(([key, o]) => [key, o.default]));

/** Seats that must move now: several at once in some games (everyone turning over cards in Golf). */
const waitingOn = (engine, s) => (engine.waitingOn ? engine.waitingOn(s) : [engine.waitingFor(s)].filter(x => x != null));

// Robots are the single-player games' computer players (Phoebe, Xavier, Heraldo, Ajax, Beatrice),
// picked at random, each with their own personality: how boldly they play and what they say
const { pickRobots, robotNamed } = require('../../client/src/games/players.js');
const { moments, reactionsFor } = require('../../client/src/games/chatter.js');
const robotName = table => pickRobots(1, { taken: table.seats.filter(s => s?.type === 'robot').map(s => s.name) })[0]?.name
  // (More seats than robots with names? Then the rest are numbered)
  ?? `Robot ${1 + table.seats.reduce((n, s) => Math.max(n, Number(/^Robot (\d+)$/.exec(s?.name)?.[1] ?? 0)), 0)}`;
const personalityAt = (table, seat) => (table.seats[seat]?.type === 'robot' ? robotNamed(table.seats[seat].name) : null);

const { readOp, applyOp } = require('../../client/src/games/drawguess/ink.js');

const REACTIONS = [
  '👍', '😂', '🙃', '🤦', '😮', '😬', '😅', '😮‍💨', '🥺', '😭', '🤔', '😱', '🙈', '😤', '😴', '🤞',
  '🙏', '😎', '🤩', '❤️', '🎉', '🥳', '👏', '🔥',
  '😏', '😜', '🥱', '💅', '👀', '🧂', '😈', '🤫',
  'Nice!', 'Oops!', 'Ouch!', 'Whew!', 'Good one!', 'So close!', 'Well played!', 'Hurry up! 😄',
  'Too easy! 😎', 'Bring it on!', 'Is that all? 🥱', 'Watch and learn!',
];
const LEVELS = ['easy', 'medium', 'hard'];
const MAX_GALLERY = 80;                                // drawings kept to look back on at the end of a game
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ';        // no I, L or O (easily confused)

function createTables(io, {
  robotMs = 900,          // pause before a robot moves
  collectMs = 1400,       // how long a finished trick stays on the table
  sayAfterMs = 700,       // a moment to take in what happened before a robot reacts to it
  chatterRng = Math.random,   // (tests make the robots always speak up)
  awayMs = 60000,         // after this, the others may have a robot play for a disconnected player
  idleMs = 3 * 60 * 60 * 1000,
  notify = () => {},
  notifyAgainMs = 15 * 60 * 1000,   // iPads reconnect all the time: only tell of the same guest again after this
  saveTeamScore = async () => {},   // ({ game, userIds, names, score, durationS, difficulty }) → saved
  clockRate = 1,          // (tests run games' time limits faster)
  turnNotifyMs = 30000,   // your turn, and you're away: tell you after this (once a turn)
} = {}) {
  const tables = new Map();       // code → table

  const newCode = () => {
    for (;;) {
      const code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
      if (!tables.has(code)) return code;
    }
  };

  const seatOf = (table, userId) => table.seats.findIndex(s => s && s.type === 'human' && s.userId === userId);

  /** Is this user at the table on any device or tab (other than `except`)? */
  const present = (table, userId, except = null) => [...(io.sockets.adapter.rooms.get(table.code) ?? [])]
    .some(id => id !== except && io.sockets.sockets.get(id)?.user.id === userId);

  /**
   * Is this user looking at the table: there, with the app on screen? An iPad that's been
   * put down keeps its connection open a while (iOS freezes the app without closing it),
   * so the app says when it goes into the background (mp:visible) and that counts as away.
   */
  const looking = (table, userId) => [...(io.sockets.adapter.rooms.get(table.code) ?? [])]
    .some(id => { const s = io.sockets.sockets.get(id); return s?.user.id === userId && !s.data.hidden; });

  /** Someone has just arrived: tell the people who asked to know and aren't here. */
  function announce(table, user) {
    const now = Date.now();
    if (now - (table.notified.get(user.id) ?? -Infinity) < notifyAgainMs) return;
    const away = [...table.watchers].filter(id => id !== user.id && !looking(table, id));
    if (!away.length) return;
    table.notified.set(user.id, now);
    const game = GAMES[table.game].name;
    Promise.resolve(notify(away, {
      title: `${user.displayName} is ready to play ${game}!`,
      body: `They're at table ${table.code}. Tap to join them.`,
      url: `/together/${table.code}`,
      tag: `table-${table.code}-${now}`,     // its own: an iPad shows a replacement for an earlier one silently
    })).catch(e => console.error('Notify failed:', e.message));
  }

  /** The people (user ids) the game is waiting on: not robots, nor someone a robot is playing for. */
  function waitingPeople(table) {
    if (table.status !== 'playing' || !table.state) return new Set();
    return new Set(waitingOn(GAMES[table.game].engine, table.state)
      .map(seat => table.seats[seat])
      .filter(s => s?.type === 'human' && !s.away && !s.left)
      .map(s => s.userId));
  }

  /**
   * After any change: anyone the game is waiting on who asked for notifications and isn't
   * looking is told it's their turn, if they still haven't come back after turnNotifyMs.
   * Once a turn: it's forgotten once the game stops waiting on them.
   */
  function checkTurns(table) {
    const waiting = waitingPeople(table);
    for (const [userId, timer] of table.turnTimers) {
      if (!waiting.has(userId)) { clearTimeout(timer); table.turnTimers.delete(userId); }
    }
    for (const userId of table.turnNotified) if (!waiting.has(userId)) table.turnNotified.delete(userId);
    for (const userId of waiting) {
      if (!table.watchers.has(userId) || table.turnNotified.has(userId) || table.turnTimers.has(userId) || looking(table, userId)) continue;
      const timer = setTimeout(() => {
        table.turnTimers.delete(userId);
        if (tables.get(table.code) !== table || !table.watchers.has(userId) || looking(table, userId)) return;
        if (!waitingPeople(table).has(userId)) return;
        table.turnNotified.add(userId);
        const now = Date.now();
        Promise.resolve(notify([userId], {
          title: `Your turn in ${GAMES[table.game].name}!`,
          body: `Table ${table.code} is waiting for you. Tap to play.`,
          url: `/together/${table.code}`,
          tag: `turn-${table.code}-${now}`,
        })).catch(e => console.error('Notify failed:', e.message));
      }, turnNotifyMs);
      timer.unref?.();
      table.turnTimers.set(userId, timer);
    }
  }

  /** Start, keep or stop the game's time limit (see clockOf), as the game moves along. */
  function keepClock(table) {
    const limit = table.status === 'playing' && table.state ? GAMES[table.game].engine.clockOf?.(table.state) : null;
    if (limit?.key === table.clock?.key) return;
    clearTimeout(table.clock?.timer);
    table.clock = null;
    if (!limit) return;
    const ms = limit.ms * clockRate, total = ms + (limit.after ?? 0) * clockRate;
    const clock = { key: limit.key, until: Date.now() + total, total: (limit.total ?? limit.ms + (limit.after ?? 0)) * clockRate };
    clock.timer = setTimeout(() => {
      if (tables.get(table.code) !== table || table.clock !== clock) return;
      table.clock = null;
      try { apply(table, limit.action); } catch (e) { console.error(`Clock at table ${table.code} (${table.game}):`, e.message); }
    }, ms);
    clock.timer.unref?.();
    table.clock = clock;
  }

  /** The drawing on the table now (a clean sheet for each new one), and the seat that may add to it. */
  function inkOn(table) {
    const now = table.status === 'playing' && table.state ? GAMES[table.game].engine.inkFor?.(table.state) : null;
    if (!now) return null;
    if (table.ink?.key !== now.key) {
      if (table.ink?.strokes.length && table.gallery.size < MAX_GALLERY) table.gallery.set(table.ink.key, table.ink.strokes);
      table.ink = { key: now.key, strokes: [] };
    }
    return { ...table.ink, seat: now.seat };
  }

  /** Forget a table (its game, if any, ends here). */
  function drop(table) {
    clearTimeout(table.timer);
    clearTimeout(table.clock?.timer);
    tables.delete(table.code);
  }

  /** Send every player at the table their own picture of it. */
  function broadcast(table) {
    table.lastActive = Date.now();
    keepClock(table);
    checkTurns(table);
    const { engine } = GAMES[table.game];
    for (const socket of io.sockets.adapter.rooms.get(table.code) ?? []) {
      const s = io.sockets.sockets.get(socket);
      if (!s) continue;
      const you = seatOf(table, s.user.id);
      s.emit('mp:table', {
        code: table.code,
        game: table.game,
        status: table.status,
        hostId: table.hostId,
        level: table.level,
        options: table.options,
        clock: table.clock ? { left: Math.max(0, table.clock.until - Date.now()), total: table.clock.total } : null,
        you: you >= 0 ? you : null,
        seats: table.seats.map(seat => seat && {
          type: seat.type,
          name: seat.name,
          userId: seat.userId ?? null,
          connected: seat.type === 'robot' || seat.connected,
          away: !!seat.away,
          gone: !!seat.gone && !seat.away,     // disconnected a while: the others may have a robot play for them
          left: !!seat.left,                   // chose to leave mid-game: a robot plays for them (and the others are told)
          watching: seat.type === 'human' && table.watchers.has(seat.userId),
          tagline: seat.type === 'robot' ? robotNamed(seat.name)?.tagline ?? null : null,
        }),
        view: table.state && you >= 0 ? engine.viewFor(table.state, you) : null,
      });
    }
  }

  /** After any change: let robots (and robot stand-ins) move, and collect finished tricks. */
  function schedule(table) {
    clearTimeout(table.timer);
    if (table.status !== 'playing' || GAMES[table.game].noRobots) return;
    const { engine } = GAMES[table.game];
    const s = table.state;
    const robots = waitingOn(engine, s).filter(x => table.seats[x].type === 'robot' || table.seats[x].away);
    // (When they take different times to think, any of them may be first)
    const seat = engine.robotDelay ? robots[Math.floor(Math.random() * robots.length)] : robots[0];
    const thinking = engine.robotDelay ? (engine.robotDelay(s) * robotMs) / 900 / robots.length : robotMs * (GAMES[table.game].pace ?? 1);
    if (seat != null) {
      table.timer = setTimeout(() => {
        if (!waitingOn(engine, table.state).includes(seat)) return;
        try {
          apply(table, engine.robotAction(table.state, seat, table.level, personalityAt(table, seat) ?? undefined));
        } catch (e) {
          console.error(`Robot move refused at table ${table.code} (${table.game}):`, e.message);   // never take the server down
          // …nor leave the table stuck waiting on a robot that will never move: it makes a plainer move instead
          if (table.level === 'easy' || !waitingOn(engine, table.state).includes(seat)) return;
          try {
            apply(table, engine.robotAction(table.state, seat, 'easy'));
          } catch (e2) {
            console.error(`Easy robot move refused too at table ${table.code} (${table.game}):`, e2.message);
          }
        }
      }, thinking);
    } else if (s.phase === 'playing' && s.table?.status === 'collecting') {
      table.timer = setTimeout(() => apply(table, { type: 'collect' }), collectMs);
    }
  }

  function apply(table, action) {
    const before = table.state;
    table.state = GAMES[table.game].engine.act(table.state, action);
    if (action.type === 'newGame' && table.state !== before) { table.gallery.clear(); table.ink = null; }
    broadcast(table);
    if (before.phase !== 'gameOver' && table.state.phase === 'gameOver') recordTeam(table);
    schedule(table);
    chatter(table, before);
  }

  /** A game played as a team is over: put it on the leaderboard, and tell the table once it's there. */
  function recordTeam(table) {
    const result = GAMES[table.game].engine.teamResult?.(table.state);
    if (!result || !table.seats.every(s => s?.type === 'human')) return;
    Promise.resolve(saveTeamScore({ game: table.game, userIds: table.seats.map(s => s.userId), names: table.seats.map(s => s.name), ...result }))
      .then(() => io.to(table.code).emit('mp:scored', { code: table.code }))
      .catch(e => console.error('Saving a team score failed:', e.message));
  }

  /** Now and then, a robot reacts to what just happened (see chatter.js), as a person would. */
  function chatter(table, before) {
    const said = reactionsFor(moments(table.game, before, table.state), {
      robots: seat => personalityAt(table, seat),
      isPerson: seat => table.seats[seat]?.type === 'human',
      lastSaid: table.lastSaid,
      rng: chatterRng,
    });
    said.forEach(({ seat, emoji }, i) => {
      const timer = setTimeout(() => {
        if (tables.get(table.code) === table) io.to(table.code).emit('mp:reaction', { seat, emoji });
      }, sayAfterMs + i * 900);
      timer.unref?.();
    });
  }

  const inLobby = table => table.status === 'lobby';

  io.on('connection', socket => {
    const user = socket.user;
    // A message that makes a handler throw (a bad payload from a buggy or out-of-date app, say)
    // is logged and ignored: it must never bring the server — and everyone's games — down
    // (A browser sends null for "no details": treated as none, so each handler's defaults apply)
    const on = (event, handler) => socket.on(event, (data, ...rest) => {
      try {
        handler(data ?? undefined, ...rest);
      } catch (e) {
        console.error(`Table event ${event} failed:`, e);
      }
    });
    const current = () => tables.get(socket.data.code);
    const fail = (ack, message) => (typeof ack === 'function' ? ack({ error: message }) : socket.emit('mp:error', { message }));

    on('mp:create', ({ game } = {}, ack) => {
      if (!GAMES[game]) return fail(ack, 'That game can\'t be played together yet.');
      const code = newCode();
      const table = {
        code, game, hostId: user.id, status: 'lobby', level: 'hard', options: defaultOptions(game), state: null, timer: null,
        seats: Array(GAMES[game].seats).fill(null), lastActive: Date.now(), lastReaction: new Map(), lastSaid: new Map(),
        watchers: new Set(), notified: new Map(), turnTimers: new Map(), turnNotified: new Set(), gallery: new Map(),
      };
      table.seats[0] = { type: 'human', userId: user.id, name: user.displayName, connected: true };
      tables.set(code, table);
      socket.join(code);
      socket.data.code = code;
      ack?.({ code });
      broadcast(table);
    });

    on('mp:join', ({ code } = {}, ack) => {
      const table = tables.get(String(code ?? '').toUpperCase().trim());
      if (!table) return fail(ack, 'No table with that code — check the letters and try again.');
      if (socket.data.code && socket.data.code !== table.code) socket.leave(socket.data.code);
      const arriving = !present(table, user.id);
      socket.join(table.code);
      socket.data.code = table.code;
      const seat = seatOf(table, user.id);
      if (seat >= 0) {
        // Welcome back: take your seat again from the robot stand-in
        const s = table.seats[seat];
        clearTimeout(s.awayTimer);
        Object.assign(s, { connected: true, away: false, gone: false, left: false, name: user.displayName });
      } else if (inLobby(table)) {
        const empty = table.seats.findIndex(s => s === null);
        if (empty >= 0) table.seats[empty] = { type: 'human', userId: user.id, name: user.displayName, connected: true };
      }
      ack?.({ ok: true, code: table.code });
      broadcast(table);
      schedule(table);
      if (arriving) announce(table, user);
    });

    // Drawings: too big to send whole every time, so only the new bits go round
    on('mp:ink', ({ op } = {}) => {
      const table = current();
      if (!table) return;
      const seat = seatOf(table, user.id), change = readOp(op);
      if (seat < 0 || !change) return;
      const ink = inkOn(table);
      if (ink?.seat !== seat || !applyOp(ink.strokes, change)) return;
      table.lastActive = Date.now();
      socket.to(table.code).emit('mp:ink', { key: ink.key, op: change });
    });

    on('mp:inkAll', (_, ack) => {
      const table = current();
      const ink = table && inkOn(table);
      if (typeof ack === 'function') ack(ink ? { key: ink.key, strokes: ink.strokes } : { key: null, strokes: [] });
    });

    // Everyone's drawings, to look back on once the game's over
    on('mp:inkRecap', (_, ack) => {
      if (typeof ack !== 'function') return;
      const table = current();
      if (!table || table.state?.phase !== 'gameOver') return ack({ drawings: {} });
      const last = inkOn(table);
      const drawings = Object.fromEntries(table.gallery);
      if (last?.strokes.length) drawings[last.key] = last.strokes;
      ack({ drawings });
    });

    // The tables this person has a seat at, on whatever device they joined from
    on('mp:mine', (_, ack) => {
      if (typeof ack !== 'function') return;
      const mine = [...tables.values()]
        .filter(table => seatOf(table, user.id) >= 0)
        .sort((a, b) => b.lastActive - a.lastActive)
        .map(table => ({ code: table.code, game: table.game, name: GAMES[table.game].name, status: table.status }));
      ack({ tables: mine });
    });

    on('mp:visible', ({ visible = true } = {}) => {
      socket.data.hidden = !visible;
      const table = current();
      if (table) checkTurns(table);
    });

    on('mp:watch', ({ on } = {}) => {
      const table = current();
      if (!table || seatOf(table, user.id) < 0) return;
      if (on) table.watchers.add(user.id); else table.watchers.delete(user.id);
      broadcast(table);
    });

    on('mp:sit', ({ seat } = {}) => {
      const table = current();
      if (!table || !Number.isInteger(seat) || seat < 0 || seat >= table.seats.length) return;
      const target = table.seats[seat];
      const mine = seatOf(table, user.id);
      if (inLobby(table)) {
        if (target !== null) return fail(null, 'That seat is taken.');
        if (mine >= 0) table.seats[mine] = null;
      } else {
        // Once the game is going you can take over a robot's seat (if you haven't got one)
        if (mine >= 0 || target?.type !== 'robot') return fail(null, 'You can only take a robot\'s seat.');
      }
      table.seats[seat] = { type: 'human', userId: user.id, name: user.displayName, connected: true };
      broadcast(table);
      schedule(table);
    });

    on('mp:stand', () => {
      const table = current();
      if (!table || !inLobby(table)) return;
      const mine = seatOf(table, user.id);
      if (mine >= 0) table.seats[mine] = null;
      broadcast(table);
    });

    on('mp:robot', ({ seat, on } = {}) => {
      const table = current();
      if (!table || !inLobby(table) || seatOf(table, user.id) < 0 || GAMES[table.game].noRobots) return;
      if (!Number.isInteger(seat) || seat < 0 || seat >= table.seats.length) return;
      if (on && table.seats[seat] === null) table.seats[seat] = { type: 'robot', name: robotName(table) };
      if (!on && table.seats[seat]?.type === 'robot') table.seats[seat] = null;
      broadcast(table);
    });

    on('mp:swap', ({ from, to } = {}) => {
      const table = current();
      if (!table || !inLobby(table) || table.hostId !== user.id) return;
      const ok = x => Number.isInteger(x) && x >= 0 && x < table.seats.length;
      if (!ok(from) || !ok(to) || from === to) return;
      [table.seats[from], table.seats[to]] = [table.seats[to], table.seats[from]];
      broadcast(table);
    });

    on('mp:level', ({ level } = {}) => {
      const table = current();
      if (!table || table.hostId !== user.id || !LEVELS.includes(level)) return;
      table.level = level;
      broadcast(table);
    });

    on('mp:option', ({ key, value } = {}) => {
      const table = current();
      const option = table && GAMES[table.game].options?.[key];
      if (!option || !inLobby(table) || table.hostId !== user.id || !option.values.includes(value)) return;
      table.options = { ...table.options, [key]: value };
      broadcast(table);
    });

    on('mp:start', () => {
      const table = current();
      if (!table || !inLobby(table) || table.hostId !== user.id) return;
      const { minSeats, engine, noRobots, seatOrder } = GAMES[table.game];
      const filled = table.seats.filter(Boolean).length;
      const who = noRobots ? 'players' : 'players (people or robots)';
      if (minSeats ? filled < minSeats : filled < table.seats.length) {
        return fail(null, minSeats ? `You need at least ${minSeats} ${who}.` : 'Fill every seat (with people or robots) first.');
      }
      const kept = table.seats.map((s, i) => (s ? i : -1)).filter(i => i >= 0);
      const problem = engine.startProblem?.(kept, table.options);
      if (problem) return fail(null, problem);
      table.seats = table.seats.filter(Boolean);        // play with just the seats that are filled
      table.status = 'playing';
      table.state = engine.newGame({ players: table.seats.length, ...table.options, ...(seatOrder ? { seatOrder: kept } : {}) });
      broadcast(table);
      schedule(table);
    });

    on('mp:action', ({ action } = {}) => {
      const table = current();
      if (!table || table.status !== 'playing' || !action) return;
      const seat = seatOf(table, user.id);
      if (seat < 0) return fail(null, 'You\'re watching — take a seat to play.');
      try {
        const { moves, tableMoves, allow } = GAMES[table.game];
        if (tableMoves.includes(action.type)) apply(table, { type: action.type });
        else if (moves.includes(action.type)) {
          const { plan, ...move } = action;                  // (robots' plans are the server's business)
          const refused = allow?.(table, { ...move, seat });
          if (refused) return fail(null, refused);
          apply(table, { ...move, seat });
        }
      } catch (e) {
        fail(null, e.message);
      }
    });

    // Someone's been gone a while: anyone still at the table may have a robot play for them
    // (until they come back), or keep waiting
    on('mp:standIn', ({ seat } = {}) => {
      const table = current();
      if (!table || table.status !== 'playing') return;
      const me = seatOf(table, user.id);
      const s = table.seats[seat];
      if (me < 0 || me === seat || s?.type !== 'human' || !s.gone || s.connected || s.away || GAMES[table.game].noRobots) return;
      s.away = true;
      broadcast(table);
      schedule(table);
    });

    on('mp:react', ({ emoji } = {}) => {
      const table = current();
      if (!table || !REACTIONS.includes(emoji)) return;
      const seat = seatOf(table, user.id);
      const now = Date.now();
      if (seat < 0 || now - (table.lastReaction.get(user.id) ?? 0) < 1500) return;   // no flooding
      table.lastReaction.set(user.id, now);
      io.to(table.code).emit('mp:reaction', { seat, emoji });
    });

    on('mp:leave', options => {
      const close = !!options?.close;              // (a browser sends null when there's nothing to say)
      const table = current();
      if (!table) return;
      const seat = seatOf(table, user.id);
      const hosting = inLobby(table) && table.hostId === user.id;
      if (hosting && close) {
        // The host closes the table: everyone still there is told
        drop(table);
        io.to(table.code).emit('mp:closed', { code: table.code });
        io.in(table.code).socketsLeave(table.code);
        for (const s of io.sockets.sockets.values()) if (s.data.code === table.code) s.data.code = null;
        return;
      }
      socket.leave(table.code);
      socket.data.code = null;
      if (hosting) {
        // Stepping away from a table you've invited people to: it stays open, and so does your
        // seat, so a guest who turns up later can still join (and you can be told they have)
        if (seat >= 0 && !present(table, user.id)) table.seats[seat].connected = false;
        broadcast(table);
        return;
      }
      if (seat >= 0) {
        if (inLobby(table)) table.seats[seat] = null;
        else Object.assign(table.seats[seat], { connected: false, away: true, left: true });   // a robot plays for you
      }
      table.watchers.delete(user.id);
      if (inLobby(table) && !table.seats.some(s => s?.type === 'human')) { drop(table); return; }
      broadcast(table);
      schedule(table);
    });

    on('disconnect', () => {
      socket.data.hidden = true;
      const table = current();
      if (!table) return;
      checkTurns(table);
      const seat = seatOf(table, user.id);
      if (seat < 0) return;
      // Still connected on another device or tab? Then nothing changes
      if (present(table, user.id, socket.id)) return;
      const s = table.seats[seat];
      s.connected = false;
      // Give them a while to come back (an iPad waking up, say); after that, the others
      // may choose to have a robot play for them — or keep waiting
      clearTimeout(s.awayTimer);
      s.awayTimer = setTimeout(() => {
        if (s.connected) return;
        s.gone = true;
        broadcast(table);
      }, awayMs);
      broadcast(table);
    });
  });

  // Clear away tables nobody has used for a while
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const table of tables.values()) {
      if (now - table.lastActive > idleMs) drop(table);
    }
  }, 10 * 60 * 1000);
  sweeper.unref?.();

  return { tables, stop: () => { clearInterval(sweeper); for (const t of [...tables.values()]) drop(t); } };
}

module.exports = { createTables, GAMES, REACTIONS };
