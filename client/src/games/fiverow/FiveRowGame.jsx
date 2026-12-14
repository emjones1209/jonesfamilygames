import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRobots, useRobotChatter } from '../useRobots';
import { ReactionBursts } from '../../components/Reactions';
import { Button } from '../../components/Button';
import { TUTORIALS } from '../../components/tutorials';
import { GameSetup } from '../cards/GameSetup';
import { newGame, act, waitingFor, robotAction, linesOf } from './fiveRowEngine';
import { FiveRowTable } from './FiveRowTable';
import api from '../../utils/api';

const ROBOT_MS = 1000;

export default function FiveRowGame() {
  const navigate = useNavigate();
  const robots = useRobots(2);
  const [difficulty, setDifficulty] = useState(null);
  const [game, setGame] = useState(null);
  const [error, setError] = useState('');
  const reactions = useRobotChatter('fiverow', game, robots.cast);
  const posted = useRef(false);

  const startGame = (diff, from = null) => {
    setDifficulty(diff);
    setGame(from ? act(from, { type: 'newGame' }) : newGame());   // you start the first game, then take turns starting
    setError('');
    posted.current = false;
  };

  const apply = action => {
    try { setGame(act(game, action)); setError(''); } catch (e) { setError(e.message); }
  };

  useEffect(() => {
    if (!game) return;
    if (waitingFor(game) === 1) {
      const timer = setTimeout(() => apply(robotAction(game, 1, difficulty, robots.styleOf(1))), ROBOT_MS);
      return () => clearTimeout(timer);
    }
    if (game.phase === 'gameOver' && !posted.current) {
      posted.current = true;
      const score = game.winner === 0 ? 100 : game.winner == null ? 50 : 25 * linesOf(game, 0);
      api.post('/scores', { game: 'fiverow', score, difficulty, metadata: { result: game.winner === 0 ? 'win' : game.winner == null ? 'draw' : 'loss', moves: game.moveNo } }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, difficulty]);

  if (!game) {
    return (
      <GameSetup emoji="🔵" title="Five in a Row" subtitle="Play a card, claim its square, make two lines of five!"
        note={`You vs ${robots.who(1)}`}
        bgClass="from-game-bg to-teal-950" tutorial={TUTORIALS.fiverow} onStart={startGame} />
    );
  }

  return (
    <FiveRowTable view={game} names={robots.names}
      overlay={<ReactionBursts reactions={reactions} you={0} players={2} nameOf={seat => robots.names[seat]} />}
      onAction={apply} onExit={() => navigate('/')} error={error} subtitle={difficulty}
      gameOverActions={
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={() => navigate('/')}>Home</Button>
          <Button variant="primary" className="flex-1" onClick={() => startGame(difficulty, game)}>Play Again</Button>
        </div>
      } />
  );
}
