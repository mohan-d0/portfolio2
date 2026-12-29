'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

test('Google Apps Script source has valid JavaScript syntax', () => {
  const sourcePath = path.join(__dirname, '..', 'google-apps-script.gs');
  const source = fs.readFileSync(sourcePath, 'utf8');
  assert.doesNotThrow(() => new Function(source));
});
