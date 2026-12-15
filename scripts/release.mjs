#!/usr/bin/env node
// Publishes the packages that a changesets "Version Packages" PR released, and
// nothing else.
//
//   node scripts/release.mjs plan [--strict]      what would be published
//   node scripts/release.mjs publish [--dry-run]  pack and publish it
//
// A public package is RELEASABLE when its version is not on npm yet AND its
// CHANGELOG.md has a "## <version>" heading, which `changeset version` writes.
// A package whose version is not on npm but has no such heading is BLOCKED:
// nobody released it through a changeset, so it is never published. This is
// what stops a fresh NPM_TOKEN (or trusted publisher) from publishing every
// 0.1.0 in the repository on the next push to main.
//
// Publishing packs each package with pnpm (which turns workspace:^ into real
// ranges) and uploads the tarball with the npm CLI, which uses npm trusted
// publishing (OIDC) when it is set up and NODE_AUTH_TOKEN otherwise, and adds
// provenance. It never publishes a package whose workspace dependency would
// not be on npm.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REGISTRY = 'https://registry.npmjs.org';

/** Reads every non-private package under packages/. */
export function readPackages(root) {
  const dir = join(root, 'packages');
  return readdirSync(dir)
    .filter((d) => existsSync(join(dir, d, 'package.json')))
    .map((d) => {
      const pkgDir = join(dir, d);
      const json = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
      const changelogPath = join(pkgDir, 'CHANGELOG.md');
      return {
        dir: pkgDir,
        name: json.name,
        version: json.version,
        private: json.private === true,
        internalDeps: Object.keys({ ...json.dependencies, ...json.peerDependencies }).filter(
          (n) => n.startsWith('@ssojet/ssokit-')
        ),
        changelog: existsSync(changelogPath) ? readFileSync(changelogPath, 'utf8') : '',
      };
    })
    .filter((p) => !p.private);
}

/** True if CHANGELOG.md has a heading for exactly this version. */
export function hasChangelogEntry(changelog, version) {
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^##\\s+${escaped}\\s*$`, 'm').test(changelog);
}

/** Asks the registry whether name@version exists. */
export async function isPublished(name, version, fetchImpl = fetch) {
  const url = `${REGISTRY}/${name.replaceAll('/', '%2F')}/${encodeURIComponent(version)}`;
  const res = await fetchImpl(url, { headers: { accept: 'application/json' } });
  if (res.status === 200) return true;
  if (res.status === 404) return false;
  throw new Error(`npm registry answered ${res.status} for ${name}@${version}`);
}

/** Orders packages so that each comes after the workspace packages it depends on. */
export function topoSort(pkgs) {
  const byName = new Map(pkgs.map((p) => [p.name, p]));
  const out = [];
  const seen = new Set();
  const visit = (p, stack = new Set()) => {
    if (seen.has(p.name)) return;
    if (stack.has(p.name)) throw new Error(`dependency cycle at ${p.name}`);
    stack.add(p.name);
    for (const dep of p.internalDeps) {
      const d = byName.get(dep);
      if (d) visit(d, stack);
    }
    seen.add(p.name);
    out.push(p);
  };
  for (const p of pkgs) visit(p);
  return out;
}

export async function plan(root, fetchImpl = fetch) {
  const pkgs = readPackages(root);
  const published = new Set();
  const releasable = [];
  const blocked = [];
  for (const p of pkgs) {
    if (await isPublished(p.name, p.version, fetchImpl)) {
      published.add(p.name);
    } else if (hasChangelogEntry(p.changelog, p.version)) {
      releasable.push(p);
    } else {
      blocked.push(p);
    }
  }
  // A release must not depend on a version that will not be on npm.
  const available = new Set([...published, ...releasable.map((p) => p.name)]);
  const broken = releasable.filter((p) => p.internalDeps.some((d) => !available.has(d)));
  return {
    releasable: topoSort(releasable),
    blocked,
    broken,
    publishedCount: published.size,
  };
}

function describe(result) {
  const lines = [];
  for (const p of result.releasable) lines.push(`  release  ${p.name}@${p.version}`);
  for (const p of result.blocked) {
    lines.push(`  blocked  ${p.name}@${p.version} (not on npm, no CHANGELOG entry: add a changeset)`);
  }
  for (const p of result.broken) {
    lines.push(`  broken   ${p.name}@${p.version} depends on a package that is not being released`);
  }
  lines.push(`  ${result.publishedCount} package version(s) already on npm`);
  return lines.join('\n');
}

function setOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

async function main() {
  const [mode = 'plan', ...flags] = process.argv.slice(2);
  const root = resolve(new URL('..', import.meta.url).pathname);
  const strict = flags.includes('--strict');
  const dryRun = flags.includes('--dry-run');

  const result = await plan(root);
  console.log(describe(result));
  setOutput('releasable', String(result.releasable.length));
  setOutput('blocked', String(result.blocked.length));

  if (result.broken.length > 0) {
    console.error('\nRefusing: a release depends on an unreleased package. Add changesets for both.');
    process.exit(1);
  }
  if (strict && result.blocked.length > 0) {
    console.error('\nRefusing (--strict): some versions are not on npm and were not released.');
    process.exit(1);
  }
  if (mode === 'plan') return;
  if (mode !== 'publish') {
    console.error(`unknown mode ${mode}`);
    process.exit(2);
  }
  if (result.releasable.length === 0) {
    console.log('\nNothing to publish.');
    return;
  }

  const packDir = join(root, '.pack');
  rmSync(packDir, { recursive: true, force: true });
  mkdirSync(packDir);
  for (const p of result.releasable) {
    const before = new Set(readdirSync(packDir));
    execFileSync('pnpm', ['pack', '--pack-destination', packDir], { cwd: p.dir, stdio: 'inherit' });
    const tarball = readdirSync(packDir).find((f) => !before.has(f));
    if (!tarball) throw new Error(`pnpm pack produced nothing for ${p.name}`);
    const args = ['publish', join(packDir, tarball), '--access', 'public', '--provenance'];
    if (dryRun) args.push('--dry-run');
    console.log(`\nnpm ${args.join(' ')}`);
    execFileSync('npm', args, { cwd: p.dir, stdio: 'inherit' });
    if (!dryRun) {
      execFileSync('git', ['tag', `${p.name}@${p.version}`], { cwd: root, stdio: 'inherit' });
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
