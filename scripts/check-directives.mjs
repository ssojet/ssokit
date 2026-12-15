#!/usr/bin/env node
// Checks the built packages for React Server Components directives.
//
// A client entry must have 'use client' as its first statement, or Next.js
// App Router treats it as a server module and every hook in it throws. tsup
// adds the directive as a banner; a Rollup tree-shaking pass silently strips
// it, which is how @ssojet/ssokit-react once shipped without it.
//
// A server entry must not have it: 'use client' on webhook verification or
// route handlers would turn them into client references.
//
// Usage: node scripts/check-directives.mjs [repo-root]   (run after the build)
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? new URL('..', import.meta.url).pathname);

/** Entries that must start with 'use client'. */
export const CLIENT_ENTRIES = [
  'packages/ssokit-react/dist/index.js',
  'packages/ssokit-team/dist/index.js',
];

/** Entries that must not be client modules. */
export const SERVER_ENTRIES = [
  'packages/ssokit-core/dist/index.js',
  'packages/ssokit-core/dist/config.js',
  'packages/ssokit-core/dist/errors.js',
  'packages/ssokit-css/dist/index.js',
  'packages/ssokit-next/dist/index.js',
  'packages/ssokit-next/dist/client.js',
  'packages/ssokit-next/dist/routes/index.js',
  'packages/ssokit-webhooks/dist/index.js',
];

/** Modules a client entry must never import: they only work on the server. */
const SERVER_ONLY_IMPORTS = [/^next\/server$/, /^node:/, /^(crypto|fs|path|http|https)$/];

/**
 * Returns the source with the leading hashbang, whitespace and comments
 * removed, so that what is left begins with the first statement.
 */
export function stripPrologue(source) {
  let s = source.replace(/^#![^\n]*\n/, '');
  for (;;) {
    const before = s;
    s = s.replace(/^\s+/, '');
    s = s.replace(/^\/\/[^\n]*(\n|$)/, '');
    s = s.replace(/^\/\*[\s\S]*?\*\//, '');
    if (s === before) return s;
  }
}

/** True if the first statement of `source` is the 'use client' directive. */
export function startsWithUseClient(source) {
  return /^(['"])use client\1\s*(;|\n|$)/.test(stripPrologue(source));
}

function importsOf(source) {
  const specifiers = [];
  for (const m of source.matchAll(/\b(?:from|import)\s*\(?\s*(['"])([^'"]+)\1/g)) {
    specifiers.push(m[2]);
  }
  return specifiers;
}

export function check(repoRoot) {
  const failures = [];
  for (const rel of CLIENT_ENTRIES) {
    const file = join(repoRoot, rel);
    if (!existsSync(file)) {
      failures.push(`${rel}: missing. Run the build first.`);
      continue;
    }
    const source = readFileSync(file, 'utf8');
    if (!startsWithUseClient(source)) {
      failures.push(`${rel}: client entry does not start with 'use client'`);
    }
    for (const spec of importsOf(source)) {
      if (SERVER_ONLY_IMPORTS.some((re) => re.test(spec))) {
        failures.push(`${rel}: client entry imports server-only module '${spec}'`);
      }
    }
  }
  for (const rel of SERVER_ENTRIES) {
    const file = join(repoRoot, rel);
    if (!existsSync(file)) {
      failures.push(`${rel}: missing. Run the build first.`);
      continue;
    }
    if (startsWithUseClient(readFileSync(file, 'utf8'))) {
      failures.push(`${rel}: server entry must not start with 'use client'`);
    }
  }
  return failures;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const failures = check(root);
  if (failures.length > 0) {
    for (const f of failures) console.error(`FAIL ${f}`);
    process.exit(1);
  }
  console.log(
    `OK: ${CLIENT_ENTRIES.length} client entries start with 'use client'; ` +
      `${SERVER_ENTRIES.length} server entries do not.`
  );
}
