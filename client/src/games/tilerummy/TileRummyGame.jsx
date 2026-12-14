import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRobots, useRobotChatter } from '../useRobots';
import { ReactionBursts } from '../../components/Reactions';
import { Button } from '../../components/Button';
import { TUTORIALS } from '../../components/tutorials';
import { GameSetup } from '../cards/GameSetup';
import { newGame, act, waitingFor, robotAction, ROUND_CHOICES } from './tileEngine';
import { TileRummyTable } from './TileRummyTable';
import api from '../../utils/api';

const ROBOT_MS = 1400;            // (long enough to see what changed on the table)
const choice = on => `rounded-2xl font-bold border-2 ${on ? 'border-game-gold bg-white/20 text-white' : 'border-white/20 bg-white/5 text-white/60'}`;

export default function TileRummyGame() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState({ players: 4, rounds: 1 });
  const robots = useRobots(settings.players);
  const [difficulty, setDifficulty] = useState(null);
  const [game, setGame] = useState(null);
  const [error, setError] = useState('');
  const reactions = useRobotChatter('tilerummy', game, robots.cast);
  const posted = useRef(false);

  const startGame = (diff, from = null) => {
    setDifficulty(diff);
    setGame(from ? act(from, { type: 'newGame' }) : newGame(settings));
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
      const timer = setTimeout(() => apply(robotAction(game, seat, difficulty)), ROBOT_MS);
      return () => clearTimeout(timer);
    }
    if (game.phase === 'gameOver' && !posted.current) {
      posted.current = true;
      api.post('/scores', {
        game: 'tilerummy', score: game.totals[0], difficulty,
        metadata: { result: game.winners.includes(0) ? 'win' : 'loss', players: game.players, rounds: game.rounds },
      }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, difficulty]);

  if (!game) {
    return (
      <GameSetup emoji="🔢" title="Tile Rummy" subtitle="Make runs and groups — be the first to play all your tiles!"
        bgClass="from-game-bg to-cyan-950" tutorial={TUTORIALS.tilerummy} onStart={startGame}>
        <p className="text-white/60 text-sm mt-3 mb-2 text-center">Players (including you)</p>
        <div className="flex gap-3 justify-center mb-2">
          {[2, 3, 4].map(n => (
            <button key={n} onClick={() => setSettings(s => ({ ...s, players: n }))} className={`w-14 h-14 text-xl ${choice(settings.players === n)}`}>{n}</button>
          ))}
        </div>
        <p className="text-white/40 text-xs text-center mb-3">
          You vs {robots.cast.map((_, i) => robots.who(i + 1)).join(', ').replace(/, ([^,]*)$/, ' and $1')}
        </p>
        <p className="text-white/60 text-sm mb-2 text-center">Rounds</p>
        <div className="flex gap-3 justify-center">
          {ROUND_CHOICES.map(n => (
            <button key={n} onClick={() => setSettings(s => ({ ...s, rounds: n }))} className={`w-14 h-14 text-xl ${choice(settings.rounds === n)}`}>{n}</button>
          ))}
        </div>
      </GameSetup>
    );
  }

  return (
    <TileRummyTable view={game} names={robots.names} onAction={apply} onExit={() => navigate('/')} error={error} subtitle={difficulty}
      overlay={<ReactionBursts reactions={reactions} you={0} players={game.players} nameOf={seat => robots.names[seat]} />}
      gameOverActions={
        <div className="flex gap-3">
          <Button variant="ghost" className="flex-1" onClick={() => navigate('/')}>Home</Button>
          <Button variant="gold" className="flex-1" onClick={() => { robots.recast(); startGame(difficulty, game); }}>Play Again</Button>
        </div>
      } />
  );
}
