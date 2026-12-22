import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRobots, useRobotChatter } from '../useRobots';
import { ReactionBursts } from '../../components/Reactions';
import { Button } from '../../components/Button';
import { TUTORIALS } from '../../components/tutorials';
import { GameSetup } from '../cards/GameSetup';
import { newGame, act, waitingFor, robotAction } from './fourRowEngine';
import { FourRowTable } from './FourRowTable';
import api from '../../utils/api';

const ROBOT_MS = 800;

export default function FourRowGame() {
  const navigate = useNavigate();
  const robots = useRobots(2);
  const [difficulty, setDifficulty] = useState(null);
  const [game, setGame] = useState(null);
  const [history, setHistory] = useState([]);      // the game before each of your moves, for Undo
  const [error, setError] = useState('');
  const reactions = useRobotChatter('fourrow', game, robots.cast);
  const posted = useRef(false);

  const startGame = (diff, from = null) => {
    setDifficulty(diff);
    setGame(from ? act(from, { type: 'newGame' }) : newGame());
    setHistory([]);
    setError('');
    posted.current = false;
  };
  const apply = action => {
    try {
      const next = act(game, action);
      if (action.seat === 0) setHistory(h => [...h, game]);
      setGame(next);
      setError('');
    } catch (e) { setError(e.message); }
  };

  useEffect(() => {
    if (!game) return undefined;
    if (waitingFor(game) === 1) {
      const timer = setTimeout(() => apply(robotAction(game, 1, difficulty, robots.styleOf(1))), ROBOT_MS);
      return () => clearTimeout(timer);
    }
    if (game.phase === 'gameOver' && !posted.current) {
      posted.current = true;
      // Winning sooner scores more
      const score = game.winner === 0 ? 100 + 5 * (42 - game.moveNo) : game.winner == null ? 50 : 0;
      api.post('/scores', { game: 'fourrow', score, difficulty, metadata: { result: game.winner === 0 ? 'win' : game.winner == null ? 'draw' : 'loss' } }).catch(() => {});
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, difficulty]);

  if (!game) {
    return (
      <GameSetup emoji="🔴" title="Four in a Row" subtitle="Drop your discs and line up four!"
        note={`You vs ${robots.who(1)} · you go first`}
        bgClass="from-game-bg to-blue-950" tutorial={TUTORIALS.fourrow} onStart={startGame} />
    );
  }

  const undo = {
    enabled: history.length > 0 && waitingFor(game) === 0,
    run: () => { setGame(history.at(-1)); setHistory(h => h.slice(0, -1)); setError(''); },
  };

  return (
    <FourRowTable view={game} names={robots.names}
      overlay={<ReactionBursts reactions={reactions} you={0} players={2} nameOf={seat => robots.names[seat]} />}
      onAction={apply} onExit={() => navigate('/')} error={error} subtitle={difficulty} onUndo={undo}
      gameOverActions={
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={() => navigate('/')}>Home</Button>
          <Button variant="primary" className="flex-1" onClick={() => startGame(difficulty, game)}>Play Again</Button>
        </div>
      } />
  );
}
