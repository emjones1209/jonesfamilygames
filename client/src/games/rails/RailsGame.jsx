import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRobots, useRobotChatter } from '../useRobots';
import { ReactionBursts } from '../../components/Reactions';
import { Button } from '../../components/Button';
import { TUTORIALS } from '../../components/tutorials';
import { useAuth } from '../../context/AuthContext';
import { store } from '../../utils/store';
import { GameSetup } from '../cards/GameSetup';
import { newGame, act, waitingOn, robotAction, viewFor, TRAIN_CHOICES } from './railsEngine';
import { RailsTable } from './RailsTable';
import api from '../../utils/api';

const ROBOT_MS = 1100;

export default function RailsGame() {
  const navigate = useNavigate();
  const { user } = useAuth();
  // (It's a longer game, so it's kept on this device if you leave part way through)
  const saveKey = `rails:${user?.id ?? 'guest'}:game`;
  const [saved] = useState(() => store.get(saveKey, null));
  const [players, setPlayers] = useState(3);
  const [trains, setTrains] = useState(TRAIN_CHOICES[0]);
  const robots = useRobots(players);
  const [difficulty, setDifficulty] = useState(null);
  const [game, setGame] = useState(null);
  const [error, setError] = useState('');
  const reactions = useRobotChatter('rails', game, robots.cast);
  const posted = useRef(false);

  const startGame = (diff, from = null) => {
    setDifficulty(diff);
    setGame(from ? act(from, { type: 'newGame' }) : newGame({ players, trains }));
    setError('');
    posted.current = false;
  };
  const resume = () => { setPlayers(saved.game.players); robots.restore(saved.robots); setDifficulty(saved.difficulty); setGame(saved.game); };
  const apply = action => {
    try { setGame(act(game, action)); setError(''); } catch (e) { setError(e.message); }
  };

  useEffect(() => {
    if (!game) return undefined;
    if (game.phase === 'gameOver') {
      store.remove(saveKey);
      if (!posted.current) {
        posted.current = true;
        api.post('/scores', {
          game: 'rails', score: Math.max(0, game.scores[0]), difficulty,
          metadata: { result: game.winner === 0 ? 'win' : 'loss', players: game.players, trains: game.startTrains },
        }).catch(() => {});
      }
      return undefined;
    }
    store.set(saveKey, { game, difficulty, robots: robots.cast.map(r => r.name) });
    const seat = waitingOn(game).find(i => i > 0);
    if (seat === undefined) return undefined;
    const timer = setTimeout(() => apply(robotAction(viewFor(game, seat), seat, difficulty, robots.styleOf(seat))), game.phase === 'choosing' ? 300 : ROBOT_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, difficulty]);

  if (!game) {
    const choice = on => `rounded-2xl font-bold border-2 ${on ? 'border-game-gold bg-white/20 text-white' : 'border-white/20 bg-white/5 text-white/60'}`;
    return (
      <GameSetup emoji="🚂" title="Scenic Rails" subtitle="Lay track from park to park, right across America"
        bgClass="from-game-bg to-sky-950" tutorial={TUTORIALS.rails} onStart={startGame}>
        {saved && <Button variant="gold" className="w-full mt-3" onClick={resume}>Carry on with your game</Button>}
        <p className="text-white/60 text-sm mt-3 mb-2 text-center">Players (including you)</p>
        <div className="flex gap-2 justify-center mb-1">
          {[2, 3, 4].map(n => <button key={n} onClick={() => setPlayers(n)} className={`w-12 h-12 text-xl ${choice(players === n)}`}>{n}</button>)}
        </div>
        <p className="text-white/40 text-xs text-center">You vs {robots.cast.map((_, i) => robots.who(i + 1)).join(', ')}</p>
        <p className="text-white/60 text-sm mt-3 mb-2 text-center">Trains each</p>
        <div className="flex gap-3 justify-center">
          {TRAIN_CHOICES.map(n => <button key={n} onClick={() => setTrains(n)} className={`px-5 min-h-[48px] ${choice(trains === n)}`}>{n}{n === 25 ? ' (shorter)' : ' (longer)'}</button>)}
        </div>
      </GameSetup>
    );
  }

  return (
    <RailsTable view={viewFor(game, 0)} names={robots.names}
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
