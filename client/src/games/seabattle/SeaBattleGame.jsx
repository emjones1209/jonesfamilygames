import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRobots, useRobotChatter } from '../useRobots';
import { ReactionBursts } from '../../components/Reactions';
import { Button } from '../../components/Button';
import { TUTORIALS } from '../../components/tutorials';
import { GameSetup } from '../cards/GameSetup';
import { newGame, act, waitingOn, robotAction, viewFor, SEAS, SEA_CHOICES } from './seaEngine';
import { SeaTable } from './SeaTable';
import api from '../../utils/api';

const ROBOT_MS = 1400;             // (long enough to see how your own shot went)

export default function SeaBattleGame() {
  const navigate = useNavigate();
  const robots = useRobots(2);
  const [sea, setSea] = useState('full');
  const [difficulty, setDifficulty] = useState(null);
  const [game, setGame] = useState(null);
  const [error, setError] = useState('');
  const reactions = useRobotChatter('seabattle', game, robots.cast);
  const posted = useRef(false);

  const startGame = (diff, from = null) => {
    setDifficulty(diff);
    setGame(from ? act(from, { type: 'newGame' }) : newGame({ sea }));
    setError('');
    posted.current = false;
  };
  const apply = action => {
    try { setGame(act(game, action)); setError(''); } catch (e) { setError(e.message); }
  };

  useEffect(() => {
    if (!game) return undefined;
    if (waitingOn(game).includes(1)) {
      const timer = setTimeout(() => apply(robotAction(game, 1, difficulty, robots.styleOf(1))), game.phase === 'placing' ? 0 : ROBOT_MS);
      return () => clearTimeout(timer);
    }
    if (game.phase === 'gameOver' && !posted.current) {
      posted.current = true;
      const afloat = game.fleets[0].filter(s => !s.sunk).length;
      api.post('/scores', { game: 'seabattle', score: game.winner === 0 ? 100 + 20 * afloat : 0, difficulty, metadata: { result: game.winner === 0 ? 'win' : 'loss', sea: game.sea } }).catch(() => {});
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, difficulty]);

  if (!game) {
    return (
      <GameSetup emoji="🚢" title="Sea Battle" subtitle="Hide your fleet, then find theirs!" note={`You vs ${robots.who(1)} · you fire first`}
        bgClass="from-game-bg to-sky-950" tutorial={TUTORIALS.seabattle} onStart={startGame}>
        <div className="grid grid-cols-2 gap-3 w-full mt-4">
          {SEA_CHOICES.map(key => (
            <button key={key} onClick={() => setSea(key)}
              className={`rounded-2xl font-bold border-2 min-h-[56px] ${sea === key ? 'border-game-gold bg-white/20 text-white' : 'border-white/20 bg-white/5 text-white/60'}`}>
              {SEAS[key].label}
              <span className="block text-xs font-normal opacity-70">{SEAS[key].size}×{SEAS[key].size}, {SEAS[key].fleet.length} ships</span>
            </button>
          ))}
        </div>
      </GameSetup>
    );
  }

  // (The game knows where the robot's ships are; the table only draws the ones that have sunk)
  return (
    <SeaTable view={viewFor(game, 0)} names={robots.names}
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
