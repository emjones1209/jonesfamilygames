/**
 * How the family did on a daily puzzle, best first. `rows` come from
 * /scores/daily/:game; `show` says what to put beside each name (the time,
 * unless a game scores some other way).
 */
import { avatarEmoji } from '../utils/avatars';
import { formatTime } from '../utils/formatTime';

const MEDALS = ['🥇', '🥈', '🥉'];

export function FamilyTimes({ rows, show = f => formatTime(f.seconds) }) {
  return (
    <ol className="space-y-1 text-left">
      {rows.map((f, i) => (
        <li key={`${f.displayName}-${i}`}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-sm ${f.you ? 'bg-game-gold/20 text-white' : 'bg-white/5 text-white/80'}`}>
          <span className="w-6 text-center">{MEDALS[i] ?? `${i + 1}.`}</span>
          <span>{avatarEmoji(f.avatar)}</span>
          <span className="flex-1 truncate font-semibold">{f.displayName}{f.you ? ' (you)' : ''}</span>
          <span className="font-mono">{show(f)}</span>
        </li>
      ))}
    </ol>
  );
}
