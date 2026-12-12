import { describe, it, expect } from 'vitest';
import {
  isNetworkError, isRejected, renewalRefused, savedUser, saveUser, tokenUser, tokenUserId,
  pendingScores, queueScore, flushScores,
} from './offline';

// A stand-in for localStorage
const memory = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
};
const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const answered = status => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status } });
const token = payload => `x.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.y`;

describe('telling "no connection" from "the server said no"', () => {
  it('treats only an unanswered request as offline', () => {
    expect(isNetworkError(offline())).toBe(true);
    expect(isNetworkError(answered(500))).toBe(false);
    expect(isNetworkError(Object.assign(offline(), { code: 'ERR_CANCELED' }))).toBe(false);
    expect(isNetworkError(new Error('No refresh token'))).toBe(false);
    expect(isRejected(answered(401))).toBe(true);
    expect(isRejected(answered(500))).toBe(false);
  });

  it('signs out only when renewing the login is refused, never for being offline', () => {
    expect(renewalRefused(offline())).toBe(false);
    expect(renewalRefused(answered(502))).toBe(false);              // the server mid-restart
    expect(renewalRefused(answered(401))).toBe(true);
    expect(renewalRefused(new Error('No refresh token'))).toBe(true);
  });
});

describe('the remembered player', () => {
  it('is kept on the device and forgotten on sign-out', () => {
    const store = memory();
    expect(savedUser(store)).toBeNull();
    saveUser({ id: 7, displayName: 'Ann' }, store);
    expect(savedUser(store)).toEqual({ id: 7, displayName: 'Ann' });
    saveUser(null, store);
    expect(savedUser(store)).toBeNull();
  });

  it('can be read from a login token when nothing was saved yet', () => {
    const t = token({ id: 7, email: 'a@b.c', displayName: 'Ann', isAdmin: false, exp: 1 });
    expect(tokenUser(t)).toEqual({ id: 7, email: 'a@b.c', displayName: 'Ann', isAdmin: false });
    expect(tokenUserId(t)).toBe(7);
    expect(tokenUser('garbage')).toBeNull();
    expect(tokenUser(null)).toBeNull();
  });
});

describe('scores saved while offline', () => {
  it('are kept with the time they were played', () => {
    const store = memory();
    queueScore({ game: 'hearts', score: 40 }, 7, { store, now: Date.parse('2026-12-12T10:00:00Z') });
    expect(pendingScores(store)).toEqual([{ userId: 7, body: { game: 'hearts', score: 40, playedAt: '2026-12-12T10:00:00.000Z' } }]);
    queueScore({ game: 'hearts', score: 1 }, null, { store });              // no player: nothing to file it under
    expect(pendingScores(store)).toHaveLength(1);
  });

  it('are sent in order once back online, each player only their own', async () => {
    const store = memory();
    queueScore({ game: 'a', score: 1 }, 7, { store });
    queueScore({ game: 'b', score: 2 }, 8, { store });
    queueScore({ game: 'c', score: 3 }, 7, { store });
    const sent = [];
    expect(await flushScores(7, async body => { sent.push(body.game); }, store)).toBe(2);
    expect(sent).toEqual(['a', 'c']);
    expect(pendingScores(store).map(e => e.body.game)).toEqual(['b']);    // left for player 8
  });

  it('stay saved while still offline, and send next time', async () => {
    const store = memory();
    queueScore({ game: 'a', score: 1 }, 7, { store });
    queueScore({ game: 'b', score: 2 }, 7, { store });
    expect(await flushScores(7, async () => { throw offline(); }, store)).toBe(0);
    expect(pendingScores(store)).toHaveLength(2);
    expect(await flushScores(7, async () => { throw answered(503); }, store)).toBe(0);
    expect(pendingScores(store)).toHaveLength(2);
    expect(await flushScores(7, async () => {}, store)).toBe(2);
    expect(pendingScores(store)).toHaveLength(0);
  });

  it('drop a score the server refuses outright, rather than sending it for ever', async () => {
    const store = memory();
    queueScore({ game: 'bad' }, 7, { store });
    queueScore({ game: 'good', score: 5 }, 7, { store });
    const sent = [];
    await flushScores(7, async body => { if (body.game === 'bad') throw answered(400); sent.push(body.game); }, store);
    expect(sent).toEqual(['good']);
    expect(pendingScores(store)).toHaveLength(0);
  });

  it('send each score once even if asked twice at the same moment', async () => {
    const store = memory();
    queueScore({ game: 'a', score: 1 }, 7, { store });
    let calls = 0;
    const post = async () => { calls++; await new Promise(r => setTimeout(r, 5)); };
    await Promise.all([flushScores(7, post, store), flushScores(7, post, store)]);
    expect(calls).toBe(1);
  });
});
