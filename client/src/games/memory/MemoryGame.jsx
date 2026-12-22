/**
 * Memory Match: alone, or taking turns on one iPad. Big cards and no clock, so
 * little ones can play. The pictures are emoji or your own photos: the same
 * ones as in Jigsaw, kept on this device.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Trash2, Upload } from 'lucide-react';
import { motion } from 'framer-motion';
import { Button } from '../../components/Button';
import { RulesButton } from '../../components/RulesButton';
import { ResultPanel } from '../cards/GameSetup';
import { getPhotos, savePhoto, deletePhoto, shrinkPhoto, alertPhotoError } from '../../utils/photos';
import { useMediaQuery } from '../../utils/useMediaQuery';
import api from '../../utils/api';
import { SIZES, THEMES, choosePictures, newGame, flip, hide, missed, stars, scoreFor, winners } from './memoryLogic';

const LOOK_MS = 1300;                  // how long two that don't match stay up
const PLAYERS = [
  { name: 'Red', bg: '#ef4444' }, { name: 'Blue', bg: '#3b82f6' }, { name: 'Green', bg: '#22c55e' }, { name: 'Purple', bg: '#a855f7' },
];

export default function MemoryGame() {
  const navigate = useNavigate();
  const [size, setSize] = useState('easy');
  const [theme, setTheme] = useState('animals');
  const [usePhotos, setUsePhotos] = useState(false);
  const [players, setPlayers] = useState(1);
  const [photos, setPhotos] = useState([]);
  const [game, setGame] = useState(null);
  const [starter, setStarter] = useState(0);
  const posted = useRef(false);

  useEffect(() => { getPhotos().then(setPhotos).catch(() => {}); }, []);

  const start = (first = 0) => {
    posted.current = false;
    setStarter(first);
    setGame(newGame({ pictures: choosePictures({ size, theme, photos: usePhotos ? photos : [] }), players, first }));
  };

  useEffect(() => {
    if (!game) return undefined;
    if (missed(game)) {
      const timer = setTimeout(() => setGame(hide), LOOK_MS);
      return () => clearTimeout(timer);
    }
    // (Taking turns on one iPad, there's no saying whose score it would be)
    if (game.done && game.players === 1 && !posted.current) {
      posted.current = true;
      api.post('/scores', { game: 'memory', score: scoreFor(game), difficulty: size, metadata: { turns: game.turns } }).catch(() => {});
    }
    return undefined;
  }, [game, size]);

  const addPhotos = async e => {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    for (const file of files) {
      try {
        const p = { id: Date.now() + Math.random(), name: file.name, dataUrl: await shrinkPhoto(file) };
        await savePhoto(p);
        setPhotos(list => [...list, p]);
      } catch { alertPhotoError(); }
    }
  };
  const removePhoto = async id => {
    if (!window.confirm('Remove this photo? It will go from Jigsaw too.')) return;
    await deletePhoto(id);
    setPhotos(list => list.filter(p => p.id !== id));
  };

  if (!game) {
    return <Setup {...{ size, setSize, theme, setTheme, usePhotos, setUsePhotos, players, setPlayers, photos, addPhotos, removePhoto }} onStart={() => start()} onExit={() => navigate('/')} />;
  }
  return (
    <Board game={game} size={size} onTap={i => setGame(g => flip(g, i))} onLeave={() => setGame(null)}
      onAgain={() => start((starter + 1) % players)} onHome={() => navigate('/')} />
  );
}

function Board({ game, size, onTap, onLeave, onAgain, onHome }) {
  const wide = useMediaQuery('(orientation: landscape)');
  const cols = wide ? SIZES[size].wide : SIZES[size].cols;
  const rows = game.cards.length / cols;
  const together = game.players > 1;
  const best = winners(game);
  return (
    <div className="min-h-screen bg-gradient-to-br from-game-bg to-pink-950 p-3 flex flex-col items-center gap-3 select-none">
      <header className="self-stretch flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button onClick={onLeave} className="p-2 text-white/50 hover:text-white min-h-[44px] min-w-[44px]" aria-label="Back"><ArrowLeft size={20} /></button>
          <RulesButton game="memory" title="Memory Match" />
        </div>
        <div className="text-white/80 text-sm font-semibold">Memory Match</div>
        <div className="text-white/70 text-sm text-right min-w-[60px]">{game.turns} turn{game.turns === 1 ? '' : 's'}</div>
      </header>

      {together && (
        <div className="flex flex-wrap justify-center gap-2">
          {game.scores.map((n, p) => (
            <div key={p} className={`px-4 py-2 rounded-2xl text-white font-bold border-4 ${game.turn === p && !game.done ? 'border-white scale-105' : 'border-transparent opacity-60'}`}
              style={{ background: PLAYERS[p].bg }}>
              {PLAYERS[p].name} · {n}
            </div>
          ))}
        </div>
      )}

      <div className="flex-1 flex items-center justify-center w-full">
        <div className="grid gap-2 md:gap-3"
          style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, width: `min(calc(100vw - 24px), calc((100dvh - ${together ? 170 : 110}px) * ${cols / rows}), 900px)` }}>
          {game.cards.map((card, i) => (
            <Card key={card.key} pic={game.pictures[card.pic]} up={card.owner !== null || game.up.includes(i)}
              found={card.owner} color={together && card.owner !== null ? PLAYERS[card.owner].bg : '#22c55e'} onTap={() => onTap(i)} place={i + 1} />
          ))}
        </div>
      </div>

      {game.done && (
        <ResultPanel>
          {together ? (
            <>
              <div className="text-5xl mb-2">🏆</div>
              <h2 className="text-2xl font-bold text-game-gold mb-3">
                {best.length > 1 ? `${best.map(p => PLAYERS[p].name).join(' & ')} tie!` : `${PLAYERS[best[0]].name} wins!`}
              </h2>
              <p className="text-white/80 mb-4">{game.scores.map((n, p) => `${PLAYERS[p].name} ${n}`).join(' · ')}</p>
            </>
          ) : (
            <>
              <div className="text-5xl mb-2">{'⭐'.repeat(stars(game))}</div>
              <h2 className="text-2xl font-bold text-game-gold mb-1">You found them all!</h2>
              <p className="text-white/80 mb-4">{game.cards.length / 2} pairs in {game.turns} turns</p>
            </>
          )}
          <div className="flex gap-3">
            <Button variant="ghost" className="flex-1" onClick={onHome}>Home</Button>
            <Button variant="gold" className="flex-1" onClick={onAgain}>Play Again</Button>
          </div>
        </ResultPanel>
      )}
    </div>
  );
}

function Card({ pic, up, found, color, onTap, place }) {
  const face = { backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' };
  return (
    <button type="button" onClick={onTap} className="relative aspect-square active:scale-95 transition-transform"
      aria-label={`Card ${place}: ${up ? pic.emoji ?? 'a photo' : 'face down'}`} style={{ perspective: 800, containerType: 'inline-size' }}>
      <motion.div className="absolute inset-0" style={{ transformStyle: 'preserve-3d' }} initial={false}
        animate={{ rotateY: up ? 180 : 0, scale: found !== null ? 0.94 : 1 }} transition={{ duration: 0.3 }}>
        <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-pink-500 to-purple-700 border-4 border-white/70 flex items-center justify-center text-white/80 font-bold shadow-lg"
          style={{ ...face, fontSize: '42cqw' }}>?</div>
        <div className="absolute inset-0 rounded-2xl bg-white overflow-hidden flex items-center justify-center leading-none shadow-lg"
          style={{ ...face, transform: 'rotateY(180deg)', fontSize: '62cqw', boxShadow: found !== null ? `inset 0 0 0 5px ${color}` : undefined }}>
          {/* (Nothing in the page gives a hidden card away) */}
          {up && (pic.photo ? <img src={pic.photo} alt="" draggable={false} className="w-full h-full object-cover" /> : pic.emoji)}
          {found !== null && <span className="absolute inset-0 rounded-2xl pointer-events-none" style={{ boxShadow: `inset 0 0 0 6px ${color}` }} />}
        </div>
      </motion.div>
    </button>
  );
}

function Setup({ size, setSize, theme, setTheme, usePhotos, setUsePhotos, players, setPlayers, photos, addPhotos, removePhoto, onStart, onExit }) {
  const choice = on => `rounded-2xl font-bold border-2 min-h-[52px] px-3 active:scale-95 ${on ? 'border-game-gold bg-white/20 text-white' : 'border-white/20 bg-white/5 text-white/70'}`;
  const { pairs } = SIZES[size];
  return (
    <div className="min-h-screen bg-gradient-to-br from-game-bg to-pink-950 p-5">
      <div className="max-w-md mx-auto flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <button onClick={onExit} className="flex items-center gap-2 text-white/50 hover:text-white min-h-[44px]"><ArrowLeft size={18} /> Back</button>
          <RulesButton game="memory" title="Memory Match" />
        </div>
        <div className="text-center">
          <div className="text-6xl mb-2">🐘</div>
          <h1 className="game-title text-3xl mb-1">Memory Match</h1>
          <p className="text-white/50 text-sm">Turn over two cards. Do they match?</p>
        </div>

        <div>
          <p className="text-white/60 text-sm mb-2">Players (sharing this iPad)</p>
          <div className="grid grid-cols-4 gap-2">
            {[1, 2, 3, 4].map(n => <button key={n} onClick={() => setPlayers(n)} className={choice(players === n)} aria-label={`${n} player${n > 1 ? 's' : ''}`}>{n}</button>)}
          </div>
        </div>
        <div>
          <p className="text-white/60 text-sm mb-2">Size</p>
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(SIZES).map(([key, s]) => (
              <button key={key} onClick={() => setSize(key)} className={choice(size === key)}>{s.label}<span className="block text-xs font-normal opacity-60">{s.pairs} pairs</span></button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-white/60 text-sm mb-2">Pictures</p>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(THEMES).map(([key, t]) => (
              <button key={key} onClick={() => { setTheme(key); setUsePhotos(false); }} className={choice(!usePhotos && theme === key)}>{t.label}</button>
            ))}
            <button onClick={() => setUsePhotos(true)} className={`col-span-2 ${choice(usePhotos)}`}>📷 Our photos</button>
          </div>
        </div>
        {usePhotos && (
          <div className="card-panel !p-4 flex flex-col gap-3">
            <p className="text-white/60 text-sm">
              {!photos.length ? 'Add some photos: faces work best. They stay on this device.'
                : photos.length < pairs ? `You have ${photos.length} of the ${pairs} pictures this size needs, so the rest will be ${THEMES[theme].label.slice(3).toLowerCase()}.`
                  : photos.length > pairs ? `${pairs} of your ${photos.length} photos, picked at random each game.` : 'Just the right number of photos!'}
            </p>
            {photos.length > 0 && (
              <div className="grid grid-cols-5 gap-2 max-h-48 overflow-y-auto">
                {photos.map(p => (
                  <div key={p.id} className="relative aspect-square">
                    <img src={p.dataUrl} alt={p.name} className="w-full h-full object-cover rounded-xl" />
                    <button onClick={() => removePhoto(p.id)} aria-label={`Remove ${p.name}`} className="absolute top-0 right-0 bg-black/60 text-white rounded-lg w-8 h-8 flex items-center justify-center"><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
            )}
            <label className="flex items-center justify-center gap-2 bg-white/10 text-white font-semibold rounded-2xl min-h-[48px] cursor-pointer">
              <Upload size={18} /> Add photos
              <input type="file" accept="image/*" multiple className="hidden" onChange={addPhotos} />
            </label>
          </div>
        )}
        <Button variant="gold" className="text-lg" onClick={onStart}>Play</Button>
      </div>
    </div>
  );
}
