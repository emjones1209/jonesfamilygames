/**
 * At a table's lobby: notifications on or off — so you can send an invitation, put the
 * iPad down, and get a notification when they turn up (and, during the game, when it's
 * your turn and you're away). `watching` is what the server has; `onChange(on)` tells it.
 * With them on, "Send me a test" shows whether this device really gets them.
 */
import { useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { pushStatus, enableNotify, disableNotify, sendTestNotification } from '../utils/push';

export function NotifyToggle({ watching, onChange }) {
  const [status, setStatus] = useState(pushStatus);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [test, setTest] = useState(null);     // what happened to "Send me a test": 'sending', { devices, delaySeconds } or 'failed'

  if (status === 'unsupported') return null;
  if (status === 'install') {
    return (
      <p className="text-white/50 text-xs">
        Want a notification when they arrive, or when it&apos;s your turn? Add this app to your Home Screen first
        (tap Share, then <b>Add to Home Screen</b>) and open it from there.
      </p>
    );
  }
  if (status === 'denied') {
    return (
      <p className="text-white/50 text-xs">
        Notifications are turned off for this app. To get one when someone arrives or
        it&apos;s your turn, turn them on in your device&apos;s Settings (Notifications, then Family Games).
      </p>
    );
  }

  const sendTest = async () => {
    setTest('sending');
    try { setTest(await sendTestNotification()); } catch { setTest('failed'); }
  };

  const toggle = async () => {
    setFailed(false);
    setTest(null);
    if (watching) { disableNotify(); onChange(false); return; }
    setBusy(true);
    const on = await enableNotify();
    setBusy(false);
    setStatus(pushStatus());
    if (on) onChange(true); else setFailed(true);
  };

  return (
    <div className="flex flex-col gap-1">
      <button onClick={toggle} disabled={busy} aria-pressed={!!watching}
        className={`flex items-center justify-center gap-2 rounded-xl text-sm min-h-[44px] px-3 ${watching ? 'bg-game-gold/20 border border-game-gold text-white' : 'bg-white/10 text-white/80'}`}>
        {watching ? <Bell size={16} /> : <BellOff size={16} />}
        Notify me when someone arrives or it&apos;s my turn: <b>{busy ? '…' : watching ? 'On' : 'Off'}</b>
      </button>
      {watching && (
        <>
          <p className="text-white/50 text-xs">
            You can close the app — you&apos;ll get a notification when someone joins, and during the game
            when it&apos;s been your turn for half a minute. The table stays open for a few hours.
          </p>
          <button type="button" onClick={sendTest} disabled={test === 'sending'}
            className="self-center text-white/60 hover:text-white text-xs underline underline-offset-2 min-h-[36px] px-2">
            {test === 'sending' ? 'Sending…' : 'Send me a test notification'}
          </button>
          {test?.devices > 0 && (
            <p className="text-white/70 text-xs">
              On its way in {test.delaySeconds} seconds: go to the Home Screen or lock the iPad to see it.
              No notification? Check Settings → Notifications → Family Games, and that no Focus is on.
            </p>
          )}
          {test?.devices === 0 && <p className="text-red-300 text-xs">This device isn&apos;t signed up. Switch notifications off and on again.</p>}
          {test === 'failed' && <p className="text-red-300 text-xs">Couldn&apos;t send a test. Check your internet connection and try again.</p>}
        </>
      )}
      {failed && <p className="text-red-300 text-xs">Couldn't switch notifications on here.</p>}
    </div>
  );
}
