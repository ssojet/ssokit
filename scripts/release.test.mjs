import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hasChangelogEntry, isPublished, plan, topoSort } from './release.mjs';

function repo(pkgs) {
  const root = mkdtempSync(join(tmpdir(), 'ssokit-release-'));
  for (const [dir, { json, changelog }] of Object.entries(pkgs)) {
    mkdirSync(join(root, 'packages', dir), { recursive: true });
    writeFileSync(join(root, 'packages', dir, 'package.json'), JSON.stringify(json));
    if (changelog) writeFileSync(join(root, 'packages', dir, 'CHANGELOG.md'), changelog);
  }
  return root;
}

/** A fake registry: `published` lists "name@version" strings. */
function registry(published) {
  return async (url) => {
    const m = /registry\.npmjs\.org\/(.+)\/([^/]+)$/.exec(url);
    const key = `${decodeURIComponent(m[1])}@${decodeURIComponent(m[2])}`;
    return { status: published.includes(key) ? 200 : 404 };
  };
}

const core = (version, changelog) => ({
  json: { name: '@ssojet/ssokit-core', version, dependencies: { zod: '^3' } },
  changelog,
});
const react = (version, changelog) => ({
  json: {
    name: '@ssojet/ssokit-react',
    version,
    dependencies: { '@ssojet/ssokit-core': 'workspace:^' },
  },
  changelog,
});

test('changelog headings must match the version exactly', () => {
  assert.equal(hasChangelogEntry('# x\n\n## 0.2.0\n\n- a', '0.2.0'), true);
  assert.equal(hasChangelogEntry('## 0.2.0-beta.1', '0.2.0'), false);
  assert.equal(hasChangelogEntry('## 0.2.01', '0.2.0'), false);
  assert.equal(hasChangelogEntry('', '0.1.0'), false);
});

test('today: every 0.1.0 is unpublished and none was released, so nothing is published', async () => {
  const root = repo({ 'ssokit-core': core('0.1.0'), 'ssokit-react': react('0.1.0') });
  const result = await plan(root, registry([]));
  assert.deepEqual(result.releasable, []);
  assert.deepEqual(
    result.blocked.map((p) => p.name),
    ['@ssojet/ssokit-core', '@ssojet/ssokit-react']
  );
});

test('after a Version Packages PR, the released packages are published in dependency order', async () => {
  const root = repo({
    'ssokit-react': react('0.2.0', '# @ssojet/ssokit-react\n\n## 0.2.0\n'),
    'ssokit-core': core('0.2.0', '# @ssojet/ssokit-core\n\n## 0.2.0\n'),
  });
  const result = await plan(root, registry([]));
  assert.deepEqual(
    result.releasable.map((p) => p.name),
    ['@ssojet/ssokit-core', '@ssojet/ssokit-react']
  );
  assert.deepEqual(result.blocked, []);
  assert.deepEqual(result.broken, []);
});

test('already published versions are skipped', async () => {
  const root = repo({ 'ssokit-core': core('0.2.0', '## 0.2.0') });
  const result = await plan(root, registry(['@ssojet/ssokit-core@0.2.0']));
  assert.deepEqual(result.releasable, []);
  assert.equal(result.publishedCount, 1);
});

test('a release that depends on an unreleased workspace package is refused', async () => {
  const root = repo({ 'ssokit-core': core('0.1.0'), 'ssokit-react': react('0.2.0', '## 0.2.0') });
  const result = await plan(root, registry([]));
  assert.deepEqual(
    result.broken.map((p) => p.name),
    ['@ssojet/ssokit-react']
  );
});

test('private packages are never considered', async () => {
  const root = repo({
    demo: { json: { name: 'demo', version: '1.0.0', private: true }, changelog: '## 1.0.0' },
  });
  const result = await plan(root, registry([]));
  assert.deepEqual(result.releasable, []);
  assert.deepEqual(result.blocked, []);
});

test('registry errors stop the plan instead of guessing', async () => {
  await assert.rejects(
    isPublished('@ssojet/ssokit-core', '0.1.0', async () => ({ status: 500 })),
    /answered 500/
  );
});

test('topoSort detects cycles', () => {
  assert.throws(
    () =>
      topoSort([
        { name: 'a', internalDeps: ['b'] },
        { name: 'b', internalDeps: ['a'] },
      ]),
    /cycle/
  );
});
