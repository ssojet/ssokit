import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  sourcemap: true,
  clean: true,
  external: ['react'],
  // Every export is a hook or a provider, so the whole entry is a client module.
  // The banner is what puts 'use client' first in dist/index.js: esbuild drops
  // module-level directives from bundled source files.
  // Do not set `treeshake: true`. It adds a Rollup pass that strips the banner
  // ("Module level directives cause errors when bundled"). esbuild already
  // tree-shakes ESM output. scripts/check-directives.mjs fails the build check
  // if the directive goes missing.
  banner: {
    js: `'use client';`,
  },
});
