// Saving scores, on a throwaway SQLite database — including ones played offline and sent later
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scores-'));
process.env.SQLITE_PATH = path.join(dir, 'test.db');
process.env.JWT_SECRET = 'test-secret';
delete process.env.DATABASE_URL;

const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../db/pool');
const scores = require('./scores');
const { playedTime } = scores;

let server, url, token;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/scores', scores);
  server = app.listen(0);
  url = `http://127.0.0.1:${server.address().port}/api/scores`;
  const { rows } = await pool.query('INSERT INTO users (email, display_name, password_hash) VALUES ($1,$2,$3) RETURNING id', ['s@example.com', 'S', 'x']);
  token = jwt.sign({ id: rows[0].id }, process.env.JWT_SECRET);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const post = body => fetch(url, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

test('a score sent later keeps the time it was played', async () => {
  const played = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  assert.equal((await post({ game: 'hearts', score: 40, playedAt: played.toISOString() })).status, 201);
  assert.equal((await post({ game: 'hearts', score: 50 })).status, 201);
  const { rows } = await pool.query('SELECT score, created_at FROM scores WHERE game = $1 ORDER BY created_at', ['hearts']);
  assert.deepEqual(rows.map(r => r.score), [40, 50]);           // the older one sorts first
  assert.equal(rows[0].created_at, played.toISOString().slice(0, 19).replace('T', ' '));
});

test('an unbelievable playedAt is ignored and the score saved as now', () => {
  const now = Date.parse('2026-06-15T12:00:00Z');
  const opts = { now, sqlite: false };
  assert.equal(playedTime('2026-06-14T09:30:00Z', opts), '2026-06-14T09:30:00.000Z');
  assert.equal(playedTime('2026-06-15T12:03:00Z', opts), '2026-06-15T12:00:00.000Z');   // slight clock drift: capped at now
  assert.equal(playedTime('2026-06-16T12:00:00Z', opts), null);                          // the future
  assert.equal(playedTime('2026-01-01T00:00:00Z', opts), null);                          // too long ago
  assert.equal(playedTime('not a date', opts), null);
  assert.equal(playedTime(undefined, opts), null);
  assert.equal(playedTime({ evil: true }, opts), null);
  assert.equal(playedTime('2026-06-14T09:30:00Z', { now, sqlite: true }), '2026-06-14 09:30:00');
});
