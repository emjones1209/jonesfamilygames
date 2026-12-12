import { describe, it, expect, beforeEach } from 'vitest';
import { AxiosError } from 'axios';
import api from './api';
import { pendingScores } from './offline';

// A stand-in for localStorage, and a "network" that never answers
const m = new Map();
globalThis.localStorage = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
const token = `x.${btoa(JSON.stringify({ id: 7 })).replace(/=+$/, '')}.y`;

describe('a score posted with no connection', () => {
  beforeEach(() => { m.clear(); localStorage.setItem('accessToken', token); });

  it('is kept to send later, and the game still hears it failed', async () => {
    api.defaults.adapter = async config => { throw new AxiosError('Network Error', 'ERR_NETWORK', config); };
    await expect(api.post('/scores', { game: 'hearts', score: 40 })).rejects.toThrow('Network Error');
    const queued = pendingScores();
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ userId: 7, body: { game: 'hearts', score: 40 } });
    expect(queued[0].body.playedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('is not kept twice when sending a saved one fails again, nor for other requests', async () => {
    api.defaults.adapter = async config => { throw new AxiosError('Network Error', 'ERR_NETWORK', config); };
    await expect(api.post('/scores', { game: 'a', score: 1 }, { fromQueue: true })).rejects.toThrow();
    await expect(api.get('/trivia')).rejects.toThrow();
    expect(pendingScores()).toHaveLength(0);
  });

  it('is not kept when the server answered (it got through, or was refused)', async () => {
    api.defaults.adapter = async config => {
      throw new AxiosError('Bad', 'ERR_BAD_REQUEST', config, null, { status: 400, data: {}, headers: {}, config });
    };
    await expect(api.post('/scores', { game: 'a' })).rejects.toThrow();
    expect(pendingScores()).toHaveLength(0);
  });
});
