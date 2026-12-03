/**
 * The page must be served over HTTP for its ES modules to load, so the repo
 * ships a zero-dependency static server (serve.mjs) and `npm start` runs it.
 * These tests boot it on an ephemeral port and fetch the page over HTTP.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { server, resolveFile } from '../serve.mjs';

const listen = () =>
  new Promise((done) => server.listen(0, '127.0.0.1', () => done(server.address().port)));

test('the page and its modules are served over HTTP with usable types', async (t) => {
  const port = await listen();
  t.after(() => new Promise((done) => server.close(done)));
  const base = `http://127.0.0.1:${port}`;

  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /^text\/html/);
  assert.match(await page.text(), /<canvas[^>]+id="board"/);

  // a wrong MIME type makes the browser refuse to import an ES module
  for (const [path, type] of [
    ['/index.html', /^text\/html/],
    ['/main.js', /^text\/javascript/],
    ['/snake.js', /^text\/javascript/],
    ['/style.css', /^text\/css/],
  ]) {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 200, `${path} status`);
    assert.match(response.headers.get('content-type'), type, `${path} type`);
  }

  assert.equal((await fetch(`${base}/does-not-exist.js`)).status, 404);
});

test('GET /healthz answers 200 text/plain "ok"', async (t) => {
  const port = await listen();
  t.after(() => new Promise((done) => server.close(done)));
  const base = `http://127.0.0.1:${port}`;

  for (const path of ['/healthz', '/healthz?x=1']) {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 200, `${path} status`);
    assert.match(response.headers.get('content-type'), /^text\/plain/, `${path} type`);
    assert.equal(await response.text(), 'ok', `${path} body`);
  }
});

test('the server never serves a file outside the project folder', async () => {
  assert.equal(await resolveFile('/../../etc/passwd'), null);
  assert.equal(await resolveFile('/%2e%2e/%2e%2e/etc/hosts'), null);
  assert.match(String(await resolveFile('/index.html')), /index\.html$/);
});
