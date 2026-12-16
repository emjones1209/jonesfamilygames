import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRobots, useRobotChatter } from '../useRobots';
import { ReactionBursts } from '../../components/Reactions';
import { Button } from '../../components/Button';
import { TUTORIALS } from '../../components/tutorials';
import { GameSetup, ResultPanel } from '../cards/GameSetup';
import { newGame, act, waitingFor, robotAction, netWorth, LENGTH_CHOICES, LENGTH_NAMES, LENGTHS } from './tycoonEngine';
import { TycoonTable } from './TycoonTable';
import api from '../../utils/api';

const ROBOT_MS = 900;
const choice = on => `rounded-2xl font-bold border-2 ${on ? 'border-game-gold bg-white/20 text-white' : 'border-white/20 bg-white/5 text-white/60'}`;

export default function TycoonGame() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState({ players: 4, length: 'short' });
  const robots = useRobots(settings.players);
  const [difficulty, setDifficulty] = useState(null);
  const [game, setGame] = useState(null);
  const [error, setError] = useState('');
  const [watching, setWatching] = useState(false);     // you've run out of money, and stayed to watch
  const reactions = useRobotChatter('tycoon', game, robots.cast);
  const posted = useRef(false);

  const startGame = (diff, from = null) => {
    setDifficulty(diff);
    setGame(from ? act(from, { type: 'newGame' }) : newGame(settings));
    setError('');
    setWatching(false);
    posted.current = false;
  };

  const apply = action => {
    try { setGame(act(game, action)); setError(''); } catch (e) { setError(e.message); }
  };

  const youreOut = game?.out[0] && game.phase !== 'gameOver';

  useEffect(() => {
    if (!game) return;
    const seat = waitingFor(game);
    if (seat != null && seat !== 0 && (!youreOut || watching)) {
      const timer = setTimeout(() => apply(robotAction(game, seat, difficulty, robots.styleOf(seat))), watching ? ROBOT_MS / 3 : ROBOT_MS);
      return () => clearTimeout(timer);
    }
    if ((game.phase === 'gameOver' || youreOut) && !posted.current) {
      posted.current = true;
      api.post('/scores', {
        game: 'tycoon', score: netWorth(game, 0), difficulty,
        metadata: { result: game.winners?.includes(0) ? 'win' : 'loss', players: game.players, length: game.length },
      }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, difficulty, watching]);

  if (!game) {
    return (
      <GameSetup emoji="🏘️" title="Tycoon Town" subtitle="Buy streets, build houses, collect rent — be the town's top tycoon!"
        bgClass="from-game-bg to-emerald-950" tutorial={TUTORIALS.tycoon} onStart={startGame}>
        <p className="text-white/60 text-sm mt-3 mb-2 text-center">Players (including you)</p>
        <div className="flex gap-3 justify-center mb-2">
          {[2, 3, 4].map(n => (
            <button key={n} onClick={() => setSettings(s => ({ ...s, players: n }))} className={`w-14 h-14 text-xl ${choice(settings.players === n)}`}>{n}</button>
          ))}
        </div>
        <p className="text-white/40 text-xs text-center mb-3">
          You vs {robots.cast.map((_, i) => robots.who(i + 1)).join(', ').replace(/, ([^,]*)$/, ' and $1')}
        </p>
        <p className="text-white/60 text-sm mb-2 text-center">Game length</p>
        <div className="flex gap-2 justify-center">
          {LENGTH_CHOICES.map(k => (
            <button key={k} onClick={() => setSettings(s => ({ ...s, length: k }))} className={`px-3 h-14 text-sm ${choice(settings.length === k)}`}>
              {LENGTH_NAMES[k]}<br /><span className="text-[10px] font-normal opacity-70">{LENGTHS[k] ? `${LENGTHS[k]} rounds` : 'last one left'}</span>
            </button>
          ))}
        </div>
      </GameSetup>
    );
  }

  const again = () => { robots.recast(); startGame(difficulty, game.phase === 'gameOver' ? game : null); };
  return (
    <TycoonTable view={game} names={robots.names} onAction={apply} onExit={() => navigate('/')} error={error} subtitle={difficulty}
      overlay={<>
        <ReactionBursts reactions={reactions} you={0} players={game.players} nameOf={seat => robots.names[seat]} />
        {youreOut && !watching && (
          <ResultPanel>
            <div className="text-5xl mb-2">💸</div>
            <h2 className="text-2xl font-bold text-game-gold mb-2">You're out of money!</h2>
            <p className="text-white/60 text-sm mb-4">The robots can play on to see who wins.</p>
            <div className="flex flex-col gap-2">
              <Button variant="ghost" onClick={() => setWatching(true)}>👀 Watch the rest</Button>
              <div className="flex gap-3">
                <Button variant="ghost" className="flex-1" onClick={() => navigate('/')}>Home</Button>
                <Button variant="gold" className="flex-1" onClick={again}>Play Again</Button>
              </div>
            </div>
          </ResultPanel>
        )}
      </>}
      gameOverActions={
        <div className="flex gap-3">
          <Button variant="ghost" className="flex-1" onClick={() => navigate('/')}>Home</Button>
          <Button variant="gold" className="flex-1" onClick={again}>Play Again</Button>
        </div>
      } />
  );
}
