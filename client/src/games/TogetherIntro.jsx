/**
 * The home-screen page for a game that's only played at a play-together table:
 * what it is, how to play, and a button that opens a table. Anything else a game has to show (`children`) goes at the bottom.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '../components/Button';
import { RulesButton } from '../components/RulesButton';
import { request } from '../utils/socket';

export function TogetherIntro({ game, title, emoji, bgClass, intro, points, note, children }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = async () => {
    setBusy(true); setError('');
    const res = await request('mp:create', { game });
    setBusy(false);
    if (res?.code) navigate(`/together/${res.code}`);
    else setError(res?.error ?? 'Couldn\'t open a table — try again.');
  };
  return (
    <div className={`min-h-screen bg-gradient-to-br ${bgClass} p-5`}>
      <div className="max-w-md mx-auto flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <button onClick={() => navigate('/')} className="flex items-center gap-2 text-white/50 hover:text-white min-h-[44px]"><ArrowLeft size={18} /> Back</button>
          <RulesButton game={game} title={title} />
        </div>
        <div className="text-center">
          <div className="text-6xl mb-2">{emoji}</div>
          <h1 className="game-title text-3xl mb-2">{title}</h1>
          <p className="text-white/70">{intro}</p>
        </div>
        <ul className="card-panel flex flex-col gap-3 text-sm text-white/80">{points.map(p => <li key={p}>{p}</li>)}</ul>
        <Button variant="gold" className="w-full text-lg" onClick={open} disabled={busy}>{busy ? 'Opening…' : 'Open a table'}</Button>
        {error && <p role="alert" className="text-red-300 text-center">{error}</p>}
        <Button variant="ghost" className="w-full" onClick={() => navigate('/together')}>Join someone&apos;s table</Button>
        <p className="text-white/40 text-xs text-center">{note}</p>
        {children}
      </div>
    </div>
  );
}
