import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRobots, useRobotChatter } from '../useRobots';
import { ReactionBursts } from '../../components/Reactions';
import { Button } from '../../components/Button';
import { TUTORIALS } from '../../components/tutorials';
import { GameSetup } from '../cards/GameSetup';
import { newGame, act, waitingFor, robotAction, linesOf } from './fiveRowEngine';
import { PLAYER_CHOICES, linesToWin } from './fiveRowRules';
import { FiveRowTable } from './FiveRowTable';
import api from '../../utils/api';

const ROBOT_MS = 1000;

export default function FiveRowGame() {
  const navigate = useNavigate();
  const [players, setPlayers] = useState(2);
  const robots = useRobots(players);
  const [difficulty, setDifficulty] = useState(null);
  const [game, setGame] = useState(null);
  const [error, setError] = useState('');
  const reactions = useRobotChatter('fiverow', game, robots.cast);
  const posted = useRef(false);

  const startGame = (diff, from = null) => {
    setDifficulty(diff);
    setGame(from ? act(from, { type: 'newGame' }) : newGame({ players }));   // you start the first game, then take turns starting
    setError('');
    posted.current = false;
  };

  const apply = action => {
    try { setGame(act(game, action)); setError(''); } catch (e) { setError(e.message); }
  };

  useEffect(() => {
    if (!game) return;
    const seat = waitingFor(game);
    if (seat != null && seat !== 0) {
      const timer = setTimeout(() => apply(robotAction(game, seat, difficulty, robots.styleOf(seat))), ROBOT_MS);
      return () => clearTimeout(timer);
    }
    if (game.phase === 'gameOver' && !posted.current) {
      posted.current = true;
      const score = game.winner === 0 ? 100 : game.winner == null ? 50 : 25 * linesOf(game, 0);
      api.post('/scores', { game: 'fiverow', score, difficulty, metadata: { result: game.winner === 0 ? 'win' : game.winner == null ? 'draw' : 'loss', moves: game.moveNo, players: game.players } }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, difficulty]);

  if (!game) {
    return (
      <GameSetup emoji="🔵" title="Five in a Row" subtitle="Play a card, claim its square, make lines of five!"
        bgClass="from-game-bg to-teal-950" tutorial={TUTORIALS.fiverow} onStart={startGame}>
        <p className="text-white/60 text-sm mt-3 mb-2 text-center">Players (including you)</p>
        <div className="flex gap-3 justify-center mb-2">
          {PLAYER_CHOICES.map(n => (
            <button key={n} onClick={() => setPlayers(n)}
              className={`w-14 h-14 rounded-2xl font-bold text-xl border-2 ${players === n ? 'border-game-gold bg-white/20 text-white' : 'border-white/20 bg-white/5 text-white/60'}`}>
              {n}
            </button>
          ))}
        </div>
        <p className="text-white/40 text-xs text-center">
          {players === 4
            ? `You & ${robots.who(2)} (partners) vs ${robots.who(1)} & ${robots.who(3)}`
            : `You vs ${robots.cast.map((_, i) => robots.who(i + 1)).join(' and ')}`}
          {' · '}{linesToWin(players) > 1 ? `${linesToWin(players)} lines win` : 'one line wins'}
        </p>
      </GameSetup>
    );
  }

  return (
    <FiveRowTable view={game} names={robots.names}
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
