import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRobots, useRobotChatter } from '../useRobots';
import { ReactionBursts } from '../../components/Reactions';
import { Button } from '../../components/Button';
import { TUTORIALS } from '../../components/tutorials';
import { GameSetup } from '../cards/GameSetup';
import { loadDictionary } from './dictionary';
import { withTiles } from './tilesRules';
import { newGame, act, waitingFor, robotAction, commonPlays, setDictionary } from './tilesEngine';
import { WordTilesTable } from './WordTilesTable';
import api from '../../utils/api';

const ROBOT_MS = 1500;

export default function WordTilesGame() {
  const navigate = useNavigate();
  const [players, setPlayers] = useState(2);
  const robots = useRobots(players);
  const [difficulty, setDifficulty] = useState(null);
  const [game, setGame] = useState(null);
  const [error, setError] = useState('');
  const [wait, setWait] = useState('');
  const reactions = useRobotChatter('wordtiles', game, robots.cast);
  const posted = useRef(false);
  const dict = useRef(null);

  // Start fetching the dictionary while the game's being set up
  useEffect(() => { loadDictionary().catch(() => {}); }, []);

  const startGame = async (diff, from = null) => {
    setWait('Opening the dictionary…');
    try {
      dict.current = await loadDictionary();
    } catch {
      setWait('Couldn\'t get the dictionary. Check your connection and try again.');
      return;
    }
    setDictionary(dict.current);
    setWait('');
    setDifficulty(diff);
    setGame(from ? act(from, { type: 'newGame' }) : newGame({ players }));
    setError('');
    posted.current = false;
  };
  const apply = action => {
    try { setGame(act(game, action)); setError(''); } catch (e) { setError(e.message); }
  };
  const suggest = () => {
    const [best] = commonPlays(game.board, game.racks[0], dict.current);
    setError('');
    return best ? withTiles(game.racks[0], best.play).map(({ id, at, letter }) => ({ id, at, letter })) : null;
  };

  useEffect(() => {
    if (!game) return undefined;
    const seat = waitingFor(game);
    if (seat != null && seat !== 0) {
      const timer = setTimeout(() => apply(robotAction(game, seat, difficulty)), ROBOT_MS);
      return () => clearTimeout(timer);
    }
    if (game.phase === 'gameOver' && !posted.current) {
      posted.current = true;
      api.post('/scores', { game: 'wordtiles', score: Math.max(0, game.scores[0]), difficulty, metadata: { result: game.winners.includes(0) ? 'win' : 'loss', players: game.players } }).catch(() => {});
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, difficulty]);

  if (!game) {
    return (
      <GameSetup emoji="🔤" title="Word Tiles" subtitle="Build words across the board, and make the big squares count!"
        bgClass="from-game-bg to-emerald-950" tutorial={TUTORIALS.wordtiles} onStart={startGame}>
        <p className="text-white/60 text-sm mt-3 mb-2 text-center">Players (including you)</p>
        <div className="flex gap-3 justify-center mb-1">
          {[2, 3, 4].map(n => (
            <button key={n} onClick={() => setPlayers(n)}
              className={`w-14 h-14 text-xl rounded-2xl font-bold border-2 ${players === n ? 'border-game-gold bg-white/20 text-white' : 'border-white/20 bg-white/5 text-white/60'}`}>{n}</button>
          ))}
        </div>
        <p className="text-white/40 text-xs text-center">You vs {robots.cast.map((_, i) => robots.who(i + 1)).join(', ')}</p>
        {wait && <p className="text-amber-200 text-sm text-center mt-2">{wait}</p>}
      </GameSetup>
    );
  }

  return (
    <WordTilesTable view={game} names={robots.names} onSuggest={suggest}
      overlay={<ReactionBursts reactions={reactions} you={0} players={game.players} nameOf={seat => robots.names[seat]} />}
      onAction={apply} onExit={() => navigate('/')} error={error} subtitle={difficulty}
      gameOverActions={
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={() => navigate('/')}>Home</Button>
          <Button variant="primary" className="flex-1" onClick={() => startGame(difficulty, game)}>Play Again</Button>
        </div>
      } />
  );
}
