const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// A score played offline is sent later along with when it was played (playedAt), so it
// is filed under the right day. Only a believable time is kept: not in the future (a few
// minutes of clock drift allowed) and no more than 60 days ago; otherwise it's "now".
// PostgreSQL gets an ISO time; local SQLite gets its own 'YYYY-MM-DD HH:MM:SS' (UTC) form,
// so it sorts alongside the rows its datetime('now') default writes.
const MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
function playedTime(playedAt, { now = Date.now(), sqlite = !process.env.DATABASE_URL } = {}) {
  const t = typeof playedAt === 'string' || typeof playedAt === 'number' ? new Date(playedAt).getTime() : NaN;
  if (!Number.isFinite(t) || t > now + 5 * 60 * 1000 || t < now - MAX_AGE_MS) return null;
  const iso = new Date(Math.min(t, now)).toISOString();
  return sqlite ? iso.slice(0, 19).replace('T', ' ') : iso;
}

// POST /api/scores — save a score
router.post('/', requireAuth, async (req, res) => {
  const { game, score, durationS, difficulty, metadata, playedAt } = req.body;
  if (!game || score == null) return res.status(400).json({ error: 'game and score required' });
  try {
    const cols = ['user_id', 'game', 'score', 'duration_s', 'difficulty', 'metadata'];
    const vals = [req.user.id, game, score, durationS || null, difficulty || null, JSON.stringify(metadata || {})];
    const at = playedTime(playedAt);
    if (at) { cols.push('created_at'); vals.push(at); }
    await pool.query(
      `INSERT INTO scores (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')})`,
      vals
    );
    res.status(201).json({ message: 'Score saved' });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/scores/me — current user's scores
router.get('/me', requireAuth, async (req, res) => {
  const { game, limit = 20 } = req.query;
  const conditions = ['user_id = $1'];
  const vals = [req.user.id];
  if (game) { conditions.push(`game = $${vals.length + 1}`); vals.push(game); }
  vals.push(Number(limit));
  const result = await pool.query(
    `SELECT * FROM scores WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC LIMIT $${vals.length}`,
    vals
  );
  res.json(result.rows);
});

// GET /api/scores/leaderboard/:game
router.get('/leaderboard/:game', async (req, res) => {
  const { game } = req.params;
  const result = await pool.query(
    `SELECT u.display_name, u.avatar, s.score, s.difficulty, s.created_at
     FROM scores s JOIN users u ON s.user_id = u.id
     WHERE s.game = $1
     ORDER BY s.score DESC
     LIMIT 10`,
    [game]
  );
  res.json(result.rows);
});

// GET /api/scores/daily/:game?date=YYYY-MM-DD — the family's times on a daily puzzle
// (scores posted with metadata.daily = that date): each player's first finish at
// each difficulty, fastest first. Filtered here rather than in SQL because
// metadata is JSONB in PostgreSQL but text in SQLite.
const DAILY_SCAN = 500;
router.get('/daily/:game', requireAuth, async (req, res) => {
  const { game } = req.params;
  const { date } = req.query;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
  try {
    const result = await pool.query(
      `SELECT s.user_id, u.display_name, u.avatar, s.score, s.duration_s, s.difficulty, s.metadata, s.created_at
       FROM scores s JOIN users u ON s.user_id = u.id
       WHERE s.game = $1
       ORDER BY s.created_at DESC, s.id DESC
       LIMIT ${DAILY_SCAN}`,
      [game]
    );
    const firsts = new Map();
    for (const row of result.rows.reverse()) {       // oldest first, so each player's first finish wins
      const meta = typeof row.metadata === 'string' ? JSON.parse(row.metadata || '{}') : (row.metadata ?? {});
      const key = `${row.user_id}:${row.difficulty}`;
      if (meta.daily !== date || firsts.has(key)) continue;
      firsts.set(key, {
        displayName: row.display_name, avatar: row.avatar, difficulty: row.difficulty,
        seconds: row.duration_s, score: row.score, you: row.user_id === req.user.id,
      });
    }
    res.json([...firsts.values()].sort((a, b) => a.seconds - b.seconds));
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

/** Two people's score as a team: one row, under the first of them, with both in its metadata. */
async function saveTeamScore({ game, userIds, names, score, durationS, difficulty }) {
  await pool.query(
    'INSERT INTO scores (user_id, game, score, duration_s, difficulty, metadata) VALUES ($1,$2,$3,$4,$5,$6)',
    [userIds[0], game, score, durationS ?? null, difficulty ?? null, JSON.stringify({ team: userIds, names })]
  );
}

// GET /api/scores/teams/:game?difficulty=easy-3 — each team's best score at that kind of
// game, best first (whoever got there first, if they're level)
const TEAM_SCAN = 1000, TEAMS_SHOWN = 10;
router.get('/teams/:game', requireAuth, async (req, res) => {
  const { difficulty } = req.query;
  if (typeof difficulty !== 'string') return res.status(400).json({ error: 'difficulty required' });
  try {
    const { rows } = await pool.query(
      `SELECT score, metadata, created_at FROM scores
       WHERE game = $1 AND difficulty = $2
       ORDER BY score DESC, created_at, id
       LIMIT ${TEAM_SCAN}`,
      [req.params.game, difficulty]
    );
    const people = await pool.query('SELECT id, display_name FROM users');
    const nameNow = new Map(people.rows.map(u => [u.id, u.display_name]));
    const best = new Map();
    for (const row of rows) {
      const meta = typeof row.metadata === 'string' ? JSON.parse(row.metadata || '{}') : (row.metadata ?? {});
      if (!Array.isArray(meta.team)) continue;
      const key = [...meta.team].sort((a, b) => a - b).join('+');      // (the same two, whoever was host)
      if (best.has(key)) continue;
      best.set(key, {
        names: meta.team.map((id, i) => nameNow.get(id) ?? meta.names?.[i] ?? 'Someone'),
        ids: meta.team, score: row.score, at: row.created_at, you: meta.team.includes(req.user.id),
      });
    }
    res.json([...best.values()].slice(0, TEAMS_SHOWN));
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
module.exports.saveTeamScore = saveTeamScore;
module.exports.playedTime = playedTime;   // (for tests)
