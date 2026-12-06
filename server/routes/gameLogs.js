/**
 * Saved game logs: each player's games, a round at a time, so they can look back over
 * them — and so can Claude, from a chat, through the player's private link.
 *
 * The game saves its log (as text, from the player's own seat) at the end of every round:
 * nothing is saved mid-round, so nothing secret leaves the game while it's being played.
 *
 *   POST /api/game-logs                    save (or update) a game: { game, gameKey, title, body }
 *   GET  /api/game-logs/link               your private link's key (made the first time)
 *   POST /api/game-logs/link/reset         a new key: the old link stops working
 *   GET  /api/game-logs/shared/:key            your recent games, as text, with a link to each
 *   GET  /api/game-logs/shared/:key/latest     the most recent game in full
 *   GET  /api/game-logs/shared/:key/:id        one game in full
 * The shared links need no sign-in (the key is the secret), so they can be pasted into a chat.
 */
const express = require('express');
const crypto = require('crypto');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const KEEP = 50;                         // games kept per player (the oldest go)
const MAX_BODY = 400 * 1024;             // characters in one game's log

const newKey = () => crypto.randomBytes(18).toString('base64url');
const newId = () => crypto.randomBytes(9).toString('base64url');
const base = req => `${req.get('x-forwarded-proto')?.split(',')[0] || req.protocol}://${req.get('host')}/api/game-logs/shared`;

router.use(express.json({ limit: '1mb' }));

router.post('/', requireAuth, async (req, res) => {
  const { game, gameKey, title, body } = req.body ?? {};
  if (typeof game !== 'string' || typeof gameKey !== 'string' || typeof body !== 'string' || !game || !gameKey) {
    return res.status(400).json({ error: 'game, gameKey and body required' });
  }
  if (body.length > MAX_BODY) return res.status(413).json({ error: 'Log too long' });
  try {
    await pool.query(
      `INSERT INTO game_logs (id, user_id, game, game_key, title, body) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (user_id, game_key) DO UPDATE SET title = excluded.title, body = excluded.body, updated_at = NOW()`,
      [newId(), req.user.id, game.slice(0, 40), gameKey.slice(0, 80), String(title ?? '').slice(0, 200), body]
    );
    // Only the most recent games are kept
    await pool.query(
      `DELETE FROM game_logs WHERE user_id = $1 AND id NOT IN
         (SELECT id FROM game_logs WHERE user_id = $2 ORDER BY updated_at DESC, created_at DESC LIMIT ${KEEP})`,
      [req.user.id, req.user.id]
    );
    res.status(201).json({ message: 'Saved' });
  } catch (err) {
    console.error('Saving a game log failed:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

async function keyFor(userId, { fresh = false } = {}) {
  if (!fresh) {
    const found = await pool.query('SELECT key FROM game_log_links WHERE user_id = $1', [userId]);
    if (found.rows[0]) return found.rows[0].key;
  }
  const key = newKey();
  await pool.query(
    `INSERT INTO game_log_links (user_id, key) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET key = excluded.key`,
    [userId, key]
  );
  return key;
}

router.get('/link', requireAuth, async (req, res) => {
  try {
    const key = await keyFor(req.user.id);
    res.json({ key, url: `${base(req)}/${key}` });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/link/reset', requireAuth, async (req, res) => {
  try {
    const key = await keyFor(req.user.id, { fresh: true });
    res.json({ key, url: `${base(req)}/${key}` });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

/** The player a shared key belongs to (null if it's not a key). */
async function ownerOf(key) {
  if (typeof key !== 'string' || key.length < 16) return null;
  const found = await pool.query('SELECT user_id FROM game_log_links WHERE key = $1', [key]);
  return found.rows[0]?.user_id ?? null;
}

const text = (res, status, body) => res.status(status).type('text/plain; charset=utf-8').send(body);

router.get('/shared/:key', async (req, res) => {
  try {
    const owner = await ownerOf(req.params.key);
    if (!owner) return text(res, 404, 'No such link (it may have been replaced with a new one).\n');
    const games = await pool.query(
      'SELECT id, game, title, created_at, updated_at FROM game_logs WHERE user_id = $1 ORDER BY updated_at DESC, created_at DESC',
      [owner]
    );
    const here = `${base(req)}/${req.params.key}`;
    const lines = [
      'Saved games (most recent first). Each game is saved at the end of every round.',
      `The latest game in full: ${here}/latest`,
      '',
      ...games.rows.map(g => `${g.title || g.game} · last saved ${new Date(g.updated_at).toISOString().slice(0, 16).replace('T', ' ')} UTC\n  ${here}/${g.id}`),
    ];
    if (!games.rows.length) lines.push('No games saved yet: one is saved at the end of every round of Hand and Foot.');
    text(res, 200, lines.join('\n') + '\n');
  } catch (err) {
    text(res, 500, 'Server error\n');
  }
});

router.get('/shared/:key/:id', async (req, res) => {
  try {
    const owner = await ownerOf(req.params.key);
    if (!owner) return text(res, 404, 'No such link (it may have been replaced with a new one).\n');
    const found = req.params.id === 'latest'
      ? await pool.query('SELECT body FROM game_logs WHERE user_id = $1 ORDER BY updated_at DESC, created_at DESC LIMIT 1', [owner])
      : await pool.query('SELECT body FROM game_logs WHERE user_id = $1 AND id = $2', [owner, req.params.id]);
    if (!found.rows[0]) return text(res, 404, 'No such game.\n');
    text(res, 200, found.rows[0].body);
  } catch (err) {
    text(res, 500, 'Server error\n');
  }
});

module.exports = router;
