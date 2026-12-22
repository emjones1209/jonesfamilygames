import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRobots, useRobotChatter } from '../useRobots';
import { ReactionBursts } from '../../components/Reactions';
import { Button } from '../../components/Button';
import { TUTORIALS } from '../../components/tutorials';
import { GameSetup } from '../cards/GameSetup';
import { newGame, act, waitingFor, robotAction, viewFor, DICE_CHOICES } from './liarEngine';
import { LiarTable } from './LiarTable';
import api from '../../utils/api';

const ROBOT_MS = 1900;             // (time to take in each bid)

export default function LiarsDiceGame() {
  const navigate = useNavigate();
  const [players, setPlayers] = useState(4);
  const [dice, setDice] = useState(5);
  const robots = useRobots(players);
  const [difficulty, setDifficulty] = useState(null);
  const [game, setGame] = useState(null);
  const [error, setError] = useState('');
  const reactions = useRobotChatter('liarsdice', game, robots.cast);
  const posted = useRef(false);

  const startGame = (diff, from = null) => {
    setDifficulty(diff);
    setGame(from ? act(from, { type: 'newGame' }) : newGame({ players, dice }));
    setError('');
    posted.current = false;
  };
  const apply = action => {
    try { setGame(act(game, action)); setError(''); } catch (e) { setError(e.message); }
  };
  const robotMove = g => robotAction(viewFor(g, g.turn), g.turn, difficulty, robots.styleOf(g.turn));
  /** Once you're out: the robots play it out at once. */
  const skip = () => {
    let g = game;
    while (g.phase !== 'gameOver') g = act(g, g.phase === 'handOver' ? { type: 'nextRound' } : robotMove(g));
    setGame(g);
  };

  useEffect(() => {
    if (!game) return undefined;
    if (waitingFor(game) > 0) {
      const timer = setTimeout(() => apply(robotMove(game)), ROBOT_MS);
      return () => clearTimeout(timer);
    }
    if (game.phase === 'gameOver' && !posted.current) {
      posted.current = true;
      // More for beating more players, and for having dice to spare
      const score = game.winner === 0 ? 50 * (game.players - 1) + 10 * game.counts[0] : 0;
      api.post('/scores', { game: 'liarsdice', score, difficulty, metadata: { result: game.winner === 0 ? 'win' : 'loss', players: game.players, dice: game.startDice } }).catch(() => {});
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, difficulty]);

  if (!game) {
    const choice = on => `rounded-2xl font-bold border-2 ${on ? 'border-game-gold bg-white/20 text-white' : 'border-white/20 bg-white/5 text-white/60'}`;
    return (
      <GameSetup emoji="🤥" title="Liar's Dice" subtitle="Bid, bluff, and catch the others out!"
        bgClass="from-game-bg to-emerald-950" tutorial={TUTORIALS.liarsdice} onStart={startGame}>
        <p className="text-white/60 text-sm mt-3 mb-2 text-center">Players (including you)</p>
        <div className="flex gap-2 justify-center mb-1">
          {[2, 3, 4, 5, 6].map(n => <button key={n} onClick={() => setPlayers(n)} className={`w-12 h-12 text-xl ${choice(players === n)}`}>{n}</button>)}
        </div>
        <p className="text-white/40 text-xs text-center">You vs {robots.cast.map((_, i) => robots.who(i + 1)).join(', ')}</p>
        <p className="text-white/60 text-sm mt-3 mb-2 text-center">Dice each</p>
        <div className="flex gap-3 justify-center">
          {DICE_CHOICES.map(n => <button key={n} onClick={() => setDice(n)} className={`px-5 min-h-[48px] ${choice(dice === n)}`}>{n}{n === 3 ? ' (quick)' : ''}</button>)}
        </div>
      </GameSetup>
    );
  }

  return (
    <LiarTable view={viewFor(game, 0)} names={robots.names} onSkip={skip}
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
