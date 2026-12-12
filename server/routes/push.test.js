// "Send me a test notification", on a throwaway SQLite database
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'push-'));
process.env.SQLITE_PATH = path.join(dir, 'test.db');
process.env.JWT_SECRET = 'test-secret';
delete process.env.DATABASE_URL;

const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../db/pool');
const push = require('./push');

let server, url, token;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/push', push);
  server = app.listen(0);
  url = `http://127.0.0.1:${server.address().port}/api/push`;
  const { rows } = await pool.query('INSERT INTO users (email, display_name, password_hash) VALUES ($1,$2,$3) RETURNING id', ['p@example.com', 'P', 'x']);
  token = jwt.sign({ id: rows[0].id }, process.env.JWT_SECRET);
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const post = (p, body) => fetch(url + p, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(body ?? {}),
});

test('a test notification says how many devices it is going to', async () => {
  assert.equal((await fetch(`${url}/test`, { method: 'POST' })).status, 401);
  assert.deepEqual(await (await post('/test')).json(), { devices: 0, delaySeconds: 5 });
  const subscription = { endpoint: 'https://push.example.com/abc', keys: { p256dh: 'k', auth: 'a' } };
  assert.equal((await post('/subscribe', { subscription })).status, 200);
  assert.deepEqual(await (await post('/test')).json(), { devices: 1, delaySeconds: 5 });
});
