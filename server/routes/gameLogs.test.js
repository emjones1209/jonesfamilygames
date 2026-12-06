// Saved game logs, on a throwaway SQLite database
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamelogs-'));
process.env.SQLITE_PATH = path.join(dir, 'test.db');
process.env.JWT_SECRET = 'test-secret';
delete process.env.DATABASE_URL;

const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../db/pool');
const gameLogs = require('./gameLogs');

let server, url, tokens;
before(async () => {
  const app = express();
  app.use('/api/game-logs', gameLogs);
  server = app.listen(0);
  url = `http://127.0.0.1:${server.address().port}/api/game-logs`;
  tokens = [];
  for (const email of ['a@example.com', 'b@example.com']) {
    const { rows } = await pool.query('INSERT INTO users (email, display_name, password_hash) VALUES ($1,$2,$3) RETURNING id', [email, email, 'x']);
    tokens.push(jwt.sign({ id: rows[0].id }, process.env.JWT_SECRET));
  }
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const call = (p, { token, method = 'GET', body } = {}) => fetch(url + p, {
  method,
  headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
  body: body && JSON.stringify(body),
});

test('saves a game round by round, and shares it through the private link', async () => {
  assert.equal((await call('/', { method: 'POST', body: { game: 'handfoot', gameKey: 'g1', body: 'x' } })).status, 401);
  const save = body => call('/', { token: tokens[0], method: 'POST', body: { game: 'handfoot', gameKey: 'g1', title: 'Game one', body } });
  assert.equal((await save('Round 1\n')).status, 201);
  assert.equal((await save('Round 1\nRound 2\n')).status, 201);           // the same game: updated, not saved twice

  const { key, url: link } = await (await call('/link', { token: tokens[0] })).json();
  assert.ok(key.length >= 16);
  assert.ok(link.endsWith(`/shared/${key}`));
  assert.equal((await (await call('/link', { token: tokens[0] })).json()).key, key);   // (the same each time)

  const list = await (await call(`/shared/${key}`)).text();
  assert.equal(list.match(/Game one/g).length, 1);
  assert.equal(await (await call(`/shared/${key}/latest`)).text(), 'Round 1\nRound 2\n');
  const id = list.match(/\/shared\/[^/\s]+\/([^\s]+)/g).map(m => m.split('/').pop()).find(x => x !== 'latest');
  assert.equal(await (await call(`/shared/${key}/${id}`)).text(), 'Round 1\nRound 2\n');

  // Someone else's link doesn't reach this player's games
  const other = (await (await call('/link', { token: tokens[1] })).json()).key;
  assert.equal((await call(`/shared/${other}/${id}`)).status, 404);
  assert.equal((await call('/shared/not-a-real-key-at-all')).status, 404);

  // A new link: the old one stops working
  const fresh = (await (await call('/link/reset', { token: tokens[0], method: 'POST' })).json()).key;
  assert.notEqual(fresh, key);
  assert.equal((await call(`/shared/${key}`)).status, 404);
  assert.equal((await call(`/shared/${fresh}/latest`)).status, 200);
});

test('keeps only the most recent 50 games', async () => {
  for (let i = 0; i < 53; i++) {
    await call('/', { token: tokens[1], method: 'POST', body: { game: 'handfoot', gameKey: `k${i}`, title: `G${i}`, body: 'b' } });
  }
  const { rows } = await pool.query('SELECT COUNT(*) AS n FROM game_logs WHERE user_id = (SELECT id FROM users WHERE email = $1)', ['b@example.com']);
  assert.equal(Number(rows[0].n), 50);
});
