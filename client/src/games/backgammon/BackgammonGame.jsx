import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRobots, useRobotChatter } from '../useRobots';
import { ReactionBursts } from '../../components/Reactions';
import { Button } from '../../components/Button';
import { TUTORIALS } from '../../components/tutorials';
import { GameSetup } from '../cards/GameSetup';
import { newGame, act, waitingFor, robotAction, MATCH_CHOICES } from './backgammonEngine';
import { BackgammonTable } from './BackgammonTable';
import api from '../../utils/api';

const ROBOT_MS = 900;
const choice = on => `rounded-2xl font-bold border-2 ${on ? 'border-game-gold bg-white/20 text-white' : 'border-white/20 bg-white/5 text-white/60'}`;

export default function BackgammonGame() {
  const navigate = useNavigate();
  const robots = useRobots(2);
  const [matchTo, setMatchTo] = useState(1);
  const [difficulty, setDifficulty] = useState(null);
  const [game, setGame] = useState(null);
  const [error, setError] = useState('');
  const reactions = useRobotChatter('backgammon', game, robots.cast);
  const posted = useRef(false);

  const startGame = diff => {
    setDifficulty(diff);
    setGame(newGame({ matchTo }));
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
    if (game.matchWinner != null && !posted.current) {
      posted.current = true;
      api.post('/scores', {
        game: 'backgammon', score: game.score[0], difficulty,
        metadata: { result: game.matchWinner === 0 ? 'win' : 'loss', matchTo: game.matchTo, kind: game.result?.kind },
      }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, difficulty]);

  if (!game) {
    return (
      <GameSetup emoji="⚪" title="Backgammon" subtitle="Race your checkers home and bear them off!"
        note={`You vs ${robots.who(1)}`} bgClass="from-game-bg to-stone-900" tutorial={TUTORIALS.backgammon} onStart={startGame}>
        <p className="text-white/60 text-sm mt-3 mb-2 text-center">Play</p>
        <div className="flex gap-2 justify-center">
          {MATCH_CHOICES.map(n => (
            <button key={n} onClick={() => setMatchTo(n)} className={`px-3 h-14 text-sm ${choice(matchTo === n)}`}>
              {n === 1 ? 'One game' : `Match to ${n}`}
            </button>
          ))}
        </div>
        <p className="text-white/40 text-xs text-center mt-2">{matchTo === 1 ? 'A single game (no doubling cube).' : 'First to the points wins; the doubling cube is in play.'}</p>
      </GameSetup>
    );
  }

  return (
    <BackgammonTable view={game} names={robots.names} onAction={apply} onExit={() => navigate('/')} error={error} subtitle={difficulty}
      overlay={<ReactionBursts reactions={reactions} you={0} players={2} nameOf={seat => robots.names[seat]} />}
      gameOverActions={
        <div className="flex gap-3">
          <Button variant="ghost" className="flex-1" onClick={() => navigate('/')}>Home</Button>
          <Button variant="gold" className="flex-1" onClick={() => { robots.recast(); setGame(act(game, { type: 'newGame' })); posted.current = false; }}>Play Again</Button>
        </div>
      } />
  );
}
