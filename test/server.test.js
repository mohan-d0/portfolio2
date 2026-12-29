'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createServer } = require('../server');

const scriptUrl = 'https://script.google.com/macros/s/test-deployment/exec';

function postContact(server, body) {
  const address = server.address();
  return fetch(`http://127.0.0.1:${address.port}/api/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

test('serves the portfolio page and profile photo', async (context) => {
  const server = createServer({ scriptUrl, fetchImpl: fetch });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const page = await fetch(baseUrl);
  const photo = await fetch(`${baseUrl}/images/user.jpg`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Kuruva Gudise Mohan \| Portfolio/);
  assert.equal(photo.status, 200);
  assert.match(photo.headers.get('content-type'), /image\/jpeg/);
});

test('rejects incomplete contact fields before forwarding', async (context) => {
  const server = createServer({
    scriptUrl,
    fetchImpl: async () => {
      assert.fail('invalid contact data must not be forwarded');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const response = await postContact(server, {
    name: 'Mohan',
    email: 'example@gmail.com',
    subject: '',
    message: 'Hello!'
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /subject/i);
});

test('forwards all fields and reports success only for Apps Script JSON success', async (context) => {
  let forwardedFields;
  const server = createServer({
    scriptUrl,
    fetchImpl: async (url, options) => {
      assert.equal(url, scriptUrl);
      assert.equal(options.method, 'POST');
      forwardedFields = new URLSearchParams(options.body);
      return new Response(JSON.stringify({ result: 'success', row: 2 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const response = await postContact(server, {
    name: 'Mohan',
    email: 'example@gmail.com',
    subject: 'Portfolio Contact',
    message: 'Hello!'
  });
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { status: 'success' });
  assert.deepEqual(Object.fromEntries(forwardedFields), {
    'Full Name': 'Mohan',
    Email: 'example@gmail.com',
    Subject: 'Portfolio Contact',
    Message: 'Hello!'
  });
});

test('does not treat an HTML 200 response as a saved message', async (context) => {
  const server = createServer({
    scriptUrl,
    fetchImpl: async () => new Response('<html>permission error</html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' }
    })
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const response = await postContact(server, {
    name: 'Mohan',
    email: 'example@gmail.com',
    subject: 'Portfolio Contact',
    message: 'Hello!'
  });
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /HTML error/i);
});

test('times out when the Apps Script endpoint does not respond', async (context) => {
  const server = createServer({
    scriptUrl,
    fetchTimeoutMs: 10,
    fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('request timed out')), { once: true });
    })
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const response = await postContact(server, {
    name: 'Mohan',
    email: 'example@gmail.com',
    subject: 'Portfolio Contact',
    message: 'Hello!'
  });
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /Could not reach Google Sheets/i);
});
