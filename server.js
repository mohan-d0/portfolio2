'use strict';

const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');

const PORT = Number(process.env.PORT || 3002);
const MAX_REQUEST_BYTES = 16 * 1024;
const DEFAULT_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzeAwlQaghUVA6jUtIbNNmH1ZUHg_ha2wPrzzVBtU4TdCAppePNz9Y2qGmZ9XlKZkcnIg/exec';
const CONTENT_TYPES = {
  '/': 'text/html; charset=utf-8',
  '/index.html': 'text/html; charset=utf-8',
  '/style.css': 'text/css; charset=utf-8',
  '/script.js': 'text/javascript; charset=utf-8',
  '/images/user.jpg': 'image/jpeg'
};
const STATIC_FILES = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/style.css': 'style.css',
  '/script.js': 'script.js',
  '/images/user.jpg': path.join('images', 'user.jpg')
};

function sendJson(response, statusCode, body) {
  const output = JSON.stringify(body);
  response.writeHead(statusCode, {
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(output),
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(output);
}

function applySecurityHeaders(response) {
  response.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; base-uri 'self'; connect-src 'self'; font-src 'self' https://fonts.gstatic.com; form-action 'self'; frame-ancestors 'none'; img-src 'self'; object-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com"
  );
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.setHeader('X-Content-Type-Options', 'nosniff');
}

async function readJsonBody(request) {
  const chunks = [];
  let receivedBytes = 0;

  for await (const chunk of request) {
    receivedBytes += chunk.length;
    if (receivedBytes > MAX_REQUEST_BYTES) {
      const error = new Error('Request body is too large.');
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    const error = new Error('Request body must be valid JSON.');
    error.statusCode = 400;
    throw error;
  }
}

function normalizeContact(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Please provide your name, email, subject, and message.' };
  }

  const contact = {
    name: typeof body.name === 'string' ? body.name.trim() : '',
    email: typeof body.email === 'string' ? body.email.trim() : '',
    subject: typeof body.subject === 'string' ? body.subject.trim() : '',
    message: typeof body.message === 'string' ? body.message.trim() : ''
  };

  if (!contact.name || !contact.email || !contact.subject || !contact.message) {
    return { error: 'Please fill in your full name, email, subject, and message.' };
  }
  if (contact.name.length > 100 || contact.email.length > 254 || contact.subject.length > 150 || contact.message.length > 5000) {
    return { error: 'One or more fields exceed the allowed length.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) {
    return { error: 'Enter a valid email address.' };
  }

  return { contact };
}

function isAppsScriptUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && url.hostname === 'script.google.com'
      && /^\/macros\/s\/[^/]+\/exec$/.test(url.pathname);
  } catch {
    return false;
  }
}

function createServer(options = {}) {
  const scriptUrl = options.scriptUrl || process.env.GOOGLE_APPS_SCRIPT_URL || DEFAULT_APPS_SCRIPT_URL;
  const fetchImpl = options.fetchImpl || fetch;
  const fetchTimeoutMs = options.fetchTimeoutMs || 15000;

  return http.createServer((request, response) => {
    applySecurityHeaders(response);
    handleRequest(request, response, scriptUrl, fetchImpl, fetchTimeoutMs).catch((error) => {
      if (response.headersSent) {
        response.destroy(error);
        return;
      }
      console.error('Portfolio request failed:', error.message);
      sendJson(response, error.statusCode || 500, { error: 'The request could not be completed.' });
    });
  });
}

async function handleRequest(request, response, scriptUrl, fetchImpl, fetchTimeoutMs) {
  const requestUrl = new URL(request.url, 'http://localhost');

  if (request.method === 'GET' || request.method === 'HEAD') {
    const filename = STATIC_FILES[requestUrl.pathname];
    if (!filename) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }

    const filePath = path.join(__dirname, filename);
    const contents = await fs.readFile(filePath);
    response.writeHead(200, {
      'Cache-Control': requestUrl.pathname === '/' || requestUrl.pathname === '/index.html'
        ? 'no-cache'
        : 'public, max-age=3600',
      'Content-Length': contents.length,
      'Content-Type': CONTENT_TYPES[requestUrl.pathname]
    });
    response.end(request.method === 'HEAD' ? undefined : contents);
    return;
  }

  if (request.method !== 'POST' || requestUrl.pathname !== '/api/contact') {
    sendJson(response, 404, { error: 'Not found.' });
    return;
  }

  if (!String(request.headers['content-type'] || '').startsWith('application/json')) {
    sendJson(response, 415, { error: 'The contact form must submit JSON.' });
    return;
  }

  const normalized = normalizeContact(await readJsonBody(request));
  if (normalized.error) {
    sendJson(response, 400, { error: normalized.error });
    return;
  }

  if (!isAppsScriptUrl(scriptUrl)) {
    sendJson(response, 500, { error: 'The Google Apps Script URL is not configured correctly.' });
    return;
  }

  let scriptResponse;
  try {
    const { name, email, subject, message } = normalized.contact;
    scriptResponse = await fetchImpl(scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      signal: AbortSignal.timeout(fetchTimeoutMs),
      body: new URLSearchParams({
        'Full Name': name,
        Email: email,
        Subject: subject,
        Message: message
      })
    });
  } catch (error) {
    console.error('Google Apps Script request failed:', error.message);
    sendJson(response, 502, { error: 'Could not reach Google Sheets. Please try again later.' });
    return;
  }

  if (!String(scriptResponse.headers.get('content-type') || '').includes('application/json')) {
    sendJson(response, 502, {
      error: 'Google Apps Script returned an HTML error instead of JSON. Check its spreadsheet permissions and deployment.'
    });
    return;
  }

  let result;
  try {
    result = await scriptResponse.json();
  } catch {
    sendJson(response, 502, { error: 'Google Apps Script returned an unreadable response.' });
    return;
  }

  if (!scriptResponse.ok || result.result !== 'success') {
    sendJson(response, 502, {
      error: typeof result.error === 'string'
        ? result.error
        : 'Google Apps Script did not confirm that the message was saved.'
    });
    return;
  }

  sendJson(response, 201, { status: 'success' });
}

if (require.main === module) {
  createServer().listen(PORT, () => {
    console.log(`Portfolio running at http://localhost:${PORT}`);
  });
}

module.exports = { createServer };
