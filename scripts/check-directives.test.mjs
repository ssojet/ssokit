import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  CLIENT_ENTRIES,
  SERVER_ENTRIES,
  check,
  startsWithUseClient,
} from './check-directives.mjs';

test('accepts the directive as the first statement', () => {
  assert.equal(startsWithUseClient(`'use client';\nimport x from 'y';`), true);
  assert.equal(startsWithUseClient(`"use client"\nexport {}`), true);
  assert.equal(startsWithUseClient(`// banner\n/* licence */\n'use client';`), true);
});

test('rejects a missing or misplaced directive', () => {
  assert.equal(startsWithUseClient(`import x from 'y';\n'use client';`), false);
  assert.equal(startsWithUseClient(`// 'use client'\nimport x from 'y';`), false);
  assert.equal(startsWithUseClient(`'use strict';\n'use client';`), false);
  assert.equal(startsWithUseClient(`'use clientele';`), false);
  assert.equal(startsWithUseClient(''), false);
});

function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), 'ssokit-directives-'));
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), body);
  }
  return dir;
}

function goodTree() {
  const files = {};
  for (const rel of CLIENT_ENTRIES) files[rel] = `'use client';\nimport { useState } from "react";\n`;
  for (const rel of SERVER_ENTRIES) files[rel] = `import { z } from "zod";\n`;
  return files;
}

test('passes a correct build', () => {
  assert.deepEqual(check(fixture(goodTree())), []);
});

test('fails when a client entry lost its directive', () => {
  const files = goodTree();
  files[CLIENT_ENTRIES[0]] = `import { useState } from "react";\n`;
  const failures = check(fixture(files));
  assert.equal(failures.length, 1);
  assert.match(failures[0], /does not start with 'use client'/);
});

test('fails when a server entry became a client module', () => {
  const files = goodTree();
  files['packages/ssokit-webhooks/dist/index.js'] = `'use client';\nexport {}`;
  assert.match(check(fixture(files)).join('\n'), /server entry must not start/);
});

test('fails when a client entry imports a server-only module', () => {
  const files = goodTree();
  files[CLIENT_ENTRIES[1]] = `'use client';\nimport { NextResponse } from "next/server";\n`;
  assert.match(check(fixture(files)).join('\n'), /server-only module 'next\/server'/);
});

test('fails when the build output is missing', () => {
  assert.match(check(fixture({})).join('\n'), /missing/);
});
