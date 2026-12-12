/**
 * Playing without an internet connection.
 *
 * Every single-player game runs on the device, so all that needs the server is
 * signing in and saving scores. This keeps both working offline:
 *  - the signed-in player is remembered on the device, so the app opens straight
 *    to the games without asking the server who you are;
 *  - a score that can't be sent is kept and sent when the connection comes back,
 *    with the time it was played (so it lands on the right day).
 *
 * The storage is passed in (localStorage by default) so the tests can use their own.
 */

const USER_KEY = 'user';
const QUEUE_KEY = 'pendingScores';
const MAX_QUEUED = 200;                     // a cap, in case a device stays offline for a very long time

const defaultStore = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

function read(store, key, fallback) {
  try { const v = store?.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function write(store, key, value) {
  try { value == null ? store?.removeItem(key) : store?.setItem(key, JSON.stringify(value)); } catch { /* full or private mode */ }
}

/**
 * True when a request never got an answer (no connection, server unreachable) —
 * as opposed to the server answering "no". Only a "no" should ever sign you out.
 */
export const isNetworkError = err => !!err?.isAxiosError && !err.response && err.code !== 'ERR_CANCELED';

/** True when the server definitely turned the login down. */
export const isRejected = err => [401, 403].includes(err?.response?.status);

/**
 * Whether a failed attempt to renew the login means signing out: only when the server
 * refused it, or there was nothing to renew it with (not an axios error at all). No
 * connection, or the server having a bad moment, keeps you signed in.
 */
export const renewalRefused = err => isRejected(err) || !err?.isAxiosError;

// ── The remembered player ───────────────────────────────────────────────────────

export const savedUser = (store = defaultStore()) => read(store, USER_KEY, null);
export const saveUser = (user, store = defaultStore()) => write(store, USER_KEY, user ?? null);

/**
 * The player inside a login token (its middle part: id, email, displayName, isAdmin),
 * or null. Only for showing who's playing offline: the server checks tokens itself.
 */
export function tokenUser(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { id, email, displayName, isAdmin } = JSON.parse(atob(part));
    return id == null ? null : { id, email, displayName, isAdmin };
  } catch { return null; }
}
export const tokenUserId = token => tokenUser(token)?.id ?? null;

// ── Scores waiting to be sent ───────────────────────────────────────────────────

export const pendingScores = (store = defaultStore()) => read(store, QUEUE_KEY, []);

/** Keep a score that couldn't be sent, for the player it belongs to. */
export function queueScore(body, userId, { store = defaultStore(), now = Date.now() } = {}) {
  if (userId == null) return;
  const entry = { userId, body: { ...body, playedAt: body.playedAt ?? new Date(now).toISOString() } };
  write(store, QUEUE_KEY, [...pendingScores(store), entry].slice(-MAX_QUEUED));
}

/**
 * Send the waiting scores that belong to `userId`, oldest first, through `post`
 * (body → promise). Stops at the first one that can't get through (still offline)
 * and keeps it and the rest for next time; a score the server refuses outright is
 * dropped, since sending it again would only be refused again. Other players'
 * scores are left for when they sign in. Returns how many were sent.
 */
let flushing = null;
export function flushScores(userId, post, store = defaultStore()) {
  if (userId == null) return Promise.resolve(0);
  if (!flushing) {
    flushing = (async () => {
      let sent = 0;
      for (;;) {
        const next = pendingScores(store).find(e => e.userId === userId);
        if (!next) break;
        try {
          await post(next.body);
          sent++;
        } catch (err) {
          // No answer, a server fault, or a login to renew: keep it and try again later
          const status = err?.response?.status;
          if (!status || status >= 500 || isRejected(err)) break;
        }
        // Done with this one (sent, or refused for good): take it off the list as it is now
        const list = pendingScores(store);
        const at = list.findIndex(e => e.userId === userId && JSON.stringify(e.body) === JSON.stringify(next.body));
        if (at >= 0) list.splice(at, 1);
        write(store, QUEUE_KEY, list);
      }
      return sent;
    })().finally(() => { flushing = null; });
  }
  return flushing;
}
