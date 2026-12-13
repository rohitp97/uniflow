import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server.js';

async function withApp(options, run) {
  const app = createApp(options);
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  try {
    await run(`http://127.0.0.1:${app.address().port}`);
  } finally {
    app.closeAllConnections();
    app.close();
  }
}

const json = (body) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const reply = (body) => async () => new Response(JSON.stringify(body));

test('main screen loads with no key', () => withApp({ key: '' }, async (url) => {
  const page = await fetch(url + '/');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Uniflow/);
  assert.deepEqual(await (await fetch(url + '/api/config')).json(), { sarvam: false });
}));

test('paid features say "key not set" instead of failing', () => withApp({ key: '' }, async (url) => {
  const response = await fetch(url + '/api/tts', json({ text: 'Silk Board', language: 'en-IN' }));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'key not set' });
}));

test('files outside public are not served', () => withApp({ key: '' }, async (url) => {
  for (const path of ['/..%2fserver.js', '/%2e%2e/package.json', '/..%5cserver.js']) assert.equal((await fetch(url + path)).status, 404);
}));

test('speech is sent with upcoming stops as keyterms', async () => {
  let sent;
  const fetchImpl = async (url, init) => { sent = { url, init }; return new Response(JSON.stringify({ transcript: 'silk board', language_code: 'kn-IN' })); };
  await withApp({ key: 'test', fetchImpl }, async (url) => {
    const response = await fetch(url + '/api/stt', { method: 'POST', headers: { 'x-keyterms': encodeURIComponent('["Silk Board"]') }, body: new Uint8Array(2000) });
    assert.deepEqual(await response.json(), { transcript: 'silk board', language: 'kn' });
    assert.equal(sent.init.body.get('model'), 'saaras:v4');
    assert.equal(sent.init.body.get('keyterms'), '["Silk Board"]');
  });
});

test('the model cannot invent a stop', () => withApp({ key: 'test', fetchImpl: reply({ choices: [{ message: { content: '{"stop_ids":["mars","silk_board"]}' } }] }) }, async (url) => {
  const response = await fetch(url + '/api/understand', json({ transcript: 'silk wala', stops: [{ id: 'silk_board', name: 'Silk Board' }] }));
  assert.deepEqual(await response.json(), { stopIds: ['silk_board'] });
}));

test('an empty model reply means no suggestion', () => withApp({ key: 'test', fetchImpl: reply({ choices: [{ message: { content: null } }] }) }, async (url) => {
  const response = await fetch(url + '/api/understand', json({ transcript: 'reshme mandali', stops: [{ id: 'silk_board', name: 'Silk Board' }] }));
  assert.deepEqual(await response.json(), { stopIds: [] });
}));

test('the daily cap stops paid calls', () => withApp({ key: 'test', dailyLimit: 1, fetchImpl: reply({ audios: ['AA=='] }) }, async (url) => {
  const call = () => fetch(url + '/api/tts', json({ text: 'hi', language: 'en-IN' }));
  assert.equal((await call()).status, 200);
  assert.equal((await call()).status, 429);
}));

test('a failing speech service becomes a clean error', () => withApp({ key: 'test', fetchImpl: async () => { throw new Error('down'); } }, async (url) => {
  assert.equal((await fetch(url + '/api/tts', json({ text: 'hi', language: 'en-IN' }))).status, 502);
}));
