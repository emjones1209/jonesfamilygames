import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { LAST_TABLE_KEY } from './PlayTogetherPage';
import { request } from '../utils/socket';
import { avatarEmoji } from '../utils/avatars';

const GAMES = [
  { id: 'bible-trivia',    name: 'Bible Trivia',    emoji: '✝️',  color: 'from-purple-700 to-purple-900',   path: '/games/trivia/bible',    desc: 'Test your scripture knowledge' },
  { id: 'history-trivia',  name: 'History Trivia',  emoji: '📜',  color: 'from-amber-700 to-amber-900',     path: '/games/trivia/history',  desc: 'Journey through time' },
  { id: 'geo-trivia',      name: 'Geo Trivia',      emoji: '🌍',  color: 'from-blue-700 to-blue-900',       path: '/games/trivia/geography',desc: 'Explore the world' },
  { id: 'trivianight',     name: 'Trivia Night',    emoji: '🎤',  color: 'from-fuchsia-800 to-purple-950',  path: '/games/trivianight',     desc: 'A quiz for everyone at once' },
  { id: 'solitaire',       name: 'Solitaire',        emoji: '🃏',  color: 'from-green-700 to-green-900',     path: '/games/solitaire',       desc: 'Classic Klondike' },
  { id: 'spider',          name: 'Spider Solitaire', emoji: '🕷️',  color: 'from-green-800 to-emerald-950',   path: '/games/spider',          desc: 'Build runs King to Ace' },
  { id: 'freecell',        name: 'FreeCell',         emoji: '🗃️',  color: 'from-teal-700 to-green-950',      path: '/games/freecell',        desc: 'Every card face up: plan ahead!' },
  { id: 'pyramid',         name: 'Pyramid',          emoji: '🔺',  color: 'from-yellow-700 to-amber-950',    path: '/games/pyramid',         desc: 'Pairs that add up to 13' },
  { id: 'tripeaks',        name: 'TriPeaks',         emoji: '⛰️',  color: 'from-sky-800 to-indigo-950',      path: '/games/tripeaks',        desc: 'One higher or one lower' },
  { id: 'hearts',          name: 'Hearts',           emoji: '♥️',  color: 'from-red-700 to-red-900',         path: '/games/hearts',          desc: 'Avoid the queen!' },
  { id: 'spades',          name: 'Spades',           emoji: '♠️',  color: 'from-slate-600 to-slate-900',     path: '/games/spades',          desc: 'Bid and win tricks' },
  { id: 'rook',            name: 'Rook',             emoji: '🐦',  color: 'from-orange-700 to-orange-900',   path: '/games/rook',            desc: 'The classic Rook card game' },
  { id: 'gin',             name: 'Gin Rummy',        emoji: '🎴',  color: 'from-indigo-700 to-indigo-950',   path: '/games/gin',             desc: 'Runs, sets, and knock!' },
  { id: 'pinochle',        name: 'Pinochle',         emoji: '💍',  color: 'from-emerald-700 to-emerald-950', path: '/games/pinochle',        desc: 'Bid, meld and take tricks with a partner' },
  { id: 'cribbage',        name: 'Cribbage',         emoji: '🎯',  color: 'from-amber-700 to-amber-950',   path: '/games/cribbage',        desc: 'Fifteen-two and peg to 121' },
  { id: 'canasta',         name: 'Canasta',          emoji: '♣️',  color: 'from-emerald-700 to-emerald-900', path: '/games/canasta',         desc: 'Meld, build canastas, go out!' },
  { id: 'handfoot',        name: 'Hand and Foot',    emoji: '🦶',  color: 'from-cyan-700 to-cyan-900',       path: '/games/handfoot',        desc: 'Play your hand, then your foot!' },
  { id: 'euchre',          name: 'Euchre',           emoji: '♦️',  color: 'from-rose-800 to-rose-950',       path: '/games/euchre',          desc: 'Call trump, watch the bowers!' },
  { id: 'crazy8',          name: 'Crazy Eights',     emoji: '🎱',  color: 'from-violet-700 to-violet-950',   path: '/games/crazy8',          desc: 'Match it, skip them, go wild!' },
  { id: 'bridge',          name: 'Bridge',           emoji: '🌉',  color: 'from-teal-700 to-teal-900',       path: '/games/bridge',          desc: 'Full Bridge with bidding' },
  { id: 'train',           name: 'Mexican Train',    emoji: '🚂',  color: 'from-sky-700 to-sky-900',         path: '/games/train',           desc: 'Dominoes for the whole family' },
  { id: 'tilerummy',       name: 'Tile Rummy',       emoji: '🔢',  color: 'from-cyan-700 to-cyan-950',       path: '/games/tilerummy',       desc: 'Runs and groups with number tiles' },
  { id: 'tycoon',          name: 'Tycoon Town',      emoji: '🏘️',  color: 'from-emerald-700 to-emerald-950', path: '/games/tycoon',          desc: 'Buy streets, build houses, collect rent' },
  { id: 'dice',            name: 'Yacht Rock',       emoji: '🎲',  color: 'from-rose-700 to-rose-900',       path: '/games/dice',            desc: 'Roll, hold and rock the boat!' },
  { id: 'liarsdice',       name: "Liar's Dice",      emoji: '🤥',  color: 'from-green-700 to-emerald-950',   path: '/games/liarsdice',       desc: 'Bid, bluff and catch them out!' },
  { id: 'rails',           name: 'Scenic Rails',      emoji: '🚂',  color: 'from-sky-700 to-emerald-900',     path: '/games/rails',           desc: 'Lay track from park to park' },
  { id: 'golf6',           name: '6-Card Golf',      emoji: '⛳',  color: 'from-lime-700 to-lime-900',       path: '/games/golf6',           desc: 'Lowest score wins!' },
  { id: 'backgammon',      name: 'Backgammon',       emoji: '⚪',  color: 'from-stone-600 to-stone-900',     path: '/games/backgammon',      desc: 'Race home and bear off!' },
  { id: 'checkers',        name: 'Checkers',         emoji: '⚫',  color: 'from-amber-800 to-amber-950',     path: '/games/checkers',        desc: 'Jump your way to a king!' },
  { id: 'fourrow',         name: 'Four in a Row',    emoji: '🔴',  color: 'from-blue-700 to-blue-950',       path: '/games/fourrow',         desc: 'Drop your discs, line up four!' },
  { id: 'seabattle',       name: 'Sea Battle',       emoji: '🚢',  color: 'from-sky-700 to-blue-950',        path: '/games/seabattle',       desc: 'Hide your fleet, find theirs!' },
  { id: 'fiverow',         name: 'Consequence',      emoji: '🔵',  color: 'from-teal-700 to-teal-950',       path: '/games/fiverow',         desc: 'Play a card, claim its square!' },
  { id: 'chess',           name: 'Chess',            emoji: '♟️',  color: 'from-emerald-800 to-emerald-950', path: '/games/chess',           desc: 'Lessons and a coach included' },
  { id: 'mtg',             name: 'Magic',            emoji: '🧙',  color: 'from-purple-800 to-emerald-950',  path: '/games/mtg',             desc: 'Summon creatures, cast spells!' },
  { id: 'jigsaw',         name: 'Jigsaw Puzzle',    emoji: '🧩',  color: 'from-pink-700 to-pink-900',       path: '/games/jigsaw',          desc: 'Use your own photos!' },
  { id: 'memory',       name: 'Memory Match',  emoji: '🐘',  color: 'from-pink-600 to-purple-900',     path: '/games/memory',       desc: 'Find the pairs! Great for little ones' },
  { id: 'mahjong',      name: 'Mahjong Solitaire', emoji: '🀄', color: 'from-emerald-700 to-green-950',   path: '/games/mahjong',      desc: 'Match the tiles, two by two' },
  { id: 'match3',       name: 'Garden Match',  emoji: '🌸',  color: 'from-fuchsia-700 to-fuchsia-900', path: '/games/match3',       desc: 'Match flowers to bloom!' },
  { id: 'blocks',       name: 'Block Puzzle',  emoji: '🧱',  color: 'from-violet-600 to-violet-950',   path: '/games/blocks',       desc: 'Fit the shapes, clear the lines' },
  { id: 'minesweeper',  name: 'Minesweeper',   emoji: '💣',  color: 'from-zinc-600 to-zinc-900',       path: '/games/minesweeper',  desc: 'Clear the minefield!' },
  { id: 'sudoku',       name: 'Sudoku',        emoji: '🧮',  color: 'from-sky-700 to-sky-950',         path: '/games/sudoku',       desc: 'A new puzzle every day!' },
  { id: 'nonogram',     name: 'Nonograms',     emoji: '🖼️',  color: 'from-indigo-600 to-indigo-950',   path: '/games/nonogram',     desc: 'Follow the numbers, find the picture!' },
  { id: 'groups',       name: 'Word Groups',   emoji: '🧩',  color: 'from-yellow-600 to-purple-900',   path: '/games/groups',       desc: 'Sort 16 words into four groups' },
  { id: 'crossword',    name: 'Mini Crossword', emoji: '📰', color: 'from-cyan-700 to-cyan-950',       path: '/games/crossword',    desc: 'Ten quick clues, new every day' },
  { id: 'g2048',        name: '2048',          emoji: '🔢',  color: 'from-yellow-600 to-orange-800',   path: '/games/2048',         desc: 'Slide and join the numbers!' },
  { id: 'wordtiles',    name: 'Word Tiles', emoji: '🔤', color: 'from-emerald-700 to-emerald-950', path: '/games/wordtiles',    desc: 'Build words across the board' },
  { id: 'drawguess',    name: 'Draw and Guess', emoji: '🎨', color: 'from-orange-700 to-orange-950',   path: '/games/drawguess',    desc: 'Draw it, and see who gets it!' },
  { id: 'dailyword',    name: 'Daily Word',    emoji: '🔤',  color: 'from-emerald-700 to-teal-950',    path: '/games/dailyword',    desc: 'Five letters, six guesses' },
  { id: 'wordspies',    name: 'Word Spies',    emoji: '🕵️',  color: 'from-slate-700 to-emerald-950',   path: '/games/wordspies',    desc: 'Clue words with the family' },
  { id: 'wordsearch',   name: 'Word Search',   emoji: '🔍',  color: 'from-violet-700 to-indigo-900',   path: '/games/wordsearch',   desc: 'A new theme every day!' },
];

export default function LandingPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  // "Rejoin your table": the server knows which tables you have a seat at, whichever device or
  // app you joined from (an iPad's Home Screen app and Safari don't share what they remember).
  // Until it answers — or if it can't be reached — fall back to the table this device remembers.
  const [mine, setMine] = useState(null);        // [{ code, name }] once the server has answered
  useEffect(() => {
    let live = true;
    request('mp:mine', null, 5000).then(res => {
      if (!live || !res?.tables) return;
      setMine(res.tables);
      try {
        if (res.tables.length) localStorage.setItem(LAST_TABLE_KEY, res.tables[0].code);
        else localStorage.removeItem(LAST_TABLE_KEY);             // (that table has closed)
      } catch { /* private mode */ }
    });
    return () => { live = false; };
  }, []);
  let remembered = null;
  try { remembered = localStorage.getItem(LAST_TABLE_KEY); } catch { /* private mode */ }
  const rejoin = mine ? mine[0] : remembered && { code: remembered };

  const container = {
    hidden: {},
    show: { transition: { staggerChildren: 0.05 } },
  };
  const item = {
    hidden: { opacity: 0, y: 20 },
    show:   { opacity: 1, y: 0 },
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-game-bg to-game-card">
      {/* Header */}
      <header className="sticky top-safe z-20 bg-game-bg/80 backdrop-blur-md border-b border-white/10">
        <div className="max-w-4xl mx-auto flex items-center justify-between px-5 py-3">
          <div className="flex items-center gap-2">
            <img src="/logo.png" alt="" className="w-10 h-10" />
            <span className="font-display font-bold text-game-gold text-lg">Family Games</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/profile')}
              className="flex items-center gap-2 bg-white/10 hover:bg-white/20 transition-colors rounded-2xl px-3 py-2"
            >
              <span className="text-lg">{avatarEmoji(user?.avatar)}</span>
              <span className="text-white text-sm font-medium hidden sm:block">{user?.displayName}</span>
            </button>
            <button
              onClick={() => navigate('/welcome')}
              className="text-sm text-white/60 hover:text-white transition-colors bg-white/10 hover:bg-white/20 rounded-2xl px-3 py-2"
            >
              📖 Guide
            </button>
            {user?.isAdmin && (
              <button
                onClick={() => navigate('/admin')}
                className="text-xs text-white/40 hover:text-white/80 transition-colors"
              >
                Admin
              </button>
            )}
            <button
              onClick={logout}
              className="text-sm text-white/40 hover:text-white/80 transition-colors"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-4xl mx-auto px-5 py-8">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-white mb-1">
            Good to see you, <span className="text-game-gold">{user?.displayName}!</span>
          </h1>
          <p className="text-white/50">Pick a game and let's play 🎉</p>
        </div>

        {/* Play together: everyone on their own iPad at the same time */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <button onClick={() => navigate('/together')}
            className="flex-1 bg-gradient-to-br from-indigo-600 to-indigo-900 rounded-3xl p-4 text-left shadow-lg active:scale-95 transition-transform flex items-center gap-4">
            <span className="text-4xl">👥</span>
            <span>
              <span className="block text-white font-bold">Play Together</span>
              <span className="block text-white/60 text-xs">Card games, board games, trivia nights and more with the family, each on your own iPad</span>
            </span>
          </button>
          {rejoin && (
            <button onClick={() => navigate(`/together/${rejoin.code}`)}
              className="sm:w-56 bg-game-gold/20 border border-game-gold rounded-3xl p-4 text-left active:scale-95 transition-transform">
              <span className="block text-game-gold font-bold">Rejoin your table</span>
              <span className="block text-white/60 text-xs">{rejoin.name ? `${rejoin.name} · ` : ''}Code {rejoin.code}</span>
            </button>
          )}
        </div>

        <motion.div
          className="grid grid-cols-2 sm:grid-cols-3 gap-4"
          variants={container}
          initial="hidden"
          animate="show"
        >
          {GAMES.map((game) => (
            <motion.button
              key={game.id}
              variants={item}
              onClick={() => navigate(game.path)}
              className={`bg-gradient-to-br ${game.color} rounded-3xl p-5 text-left shadow-lg active:scale-95 transition-transform`}
            >
              <div className="text-4xl mb-3">{game.emoji}</div>
              <div className="text-white font-bold text-base leading-tight">{game.name}</div>
              <div className="text-white/60 text-xs mt-1 leading-snug">{game.desc}</div>
            </motion.button>
          ))}
        </motion.div>
      </main>
    </div>
  );
}
