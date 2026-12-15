import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { applyTheme, applyThemePreset, applyThemeVars, getDefaultTheme } from '../index.js';

describe('theme helpers', () => {
  it('applyThemeVars sets kebab-case --sk-* variables and skips undefined', () => {
    const el = document.createElement('div');
    applyThemeVars(el, { primary: '#123456', bgSubtle: 'white', radius: undefined });
    expect(el.style.getPropertyValue('--sk-primary')).toBe('#123456');
    expect(el.style.getPropertyValue('--sk-bg-subtle')).toBe('white');
    expect(el.style.getPropertyValue('--sk-radius')).toBe('');
  });

  it('applyThemePreset keeps exactly one preset class', () => {
    const el = document.createElement('div');
    el.className = 'mine sk-theme-dark';
    applyThemePreset(el, 'light');
    applyThemePreset(el, 'enterprise');
    expect([...el.classList].sort()).toEqual(['mine', 'sk-theme-enterprise']);
  });

  it('applyTheme accepts a preset name or tokens', () => {
    const el = document.createElement('div');
    applyTheme(el, 'minimal');
    applyTheme(el, { fg: 'black' });
    expect(el.classList.contains('sk-theme-minimal')).toBe(true);
    expect(el.style.getPropertyValue('--sk-fg')).toBe('black');
  });

  it('getDefaultTheme reads window.__AUTHKIT_THEME__', () => {
    expect(getDefaultTheme()).toBe('light');
    (window as unknown as Record<string, unknown>).__AUTHKIT_THEME__ = 'dark';
    expect(getDefaultTheme()).toBe('dark');
    delete (window as unknown as Record<string, unknown>).__AUTHKIT_THEME__;
  });
});

describe('stylesheets', () => {
  const src = join(__dirname, '..');
  it('every preset defines its sk-theme class', () => {
    for (const file of readdirSync(join(src, 'presets'))) {
      const name = file.replace(/\.css$/, '');
      expect(readFileSync(join(src, 'presets', file), 'utf8')).toContain(`.sk-theme-${name}`);
    }
  });
});

describe('prefix consistency', () => {
  // The helpers, the Tailwind preset and the stylesheets once used different
  // prefixes (--ak-* against --sk-*), so the helpers and the preset styled nothing.
  const root = join(__dirname, '..', '..');
  const css = [
    readFileSync(join(root, 'src', 'tokens.css'), 'utf8'),
    ...readdirSync(join(root, 'src', 'presets')).map((f) =>
      readFileSync(join(root, 'src', 'presets', f), 'utf8')
    ),
  ].join('\n');
  const defined = new Set([...css.matchAll(/(--sk-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));

  it('every variable the Tailwind preset uses is defined by the stylesheets', () => {
    const preset = readFileSync(join(root, 'tailwind', 'preset.cjs'), 'utf8');
    const used = [...preset.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]!);
    expect(used.length).toBeGreaterThan(20);
    expect(used.filter((v) => !defined.has(v))).toEqual([]);
  });

  it('variables set by applyThemeVars are defined by the stylesheets', () => {
    const el = document.createElement('div');
    applyThemeVars(el, { bg: 'a', fg: 'b', primary: 'c', radius: 'd', fontSize: 'e', inputH: 'f' });
    const set = [...Array(el.style.length).keys()].map((i) => el.style.item(i));
    expect(set).toHaveLength(6);
    expect(set.filter((v) => !defined.has(v))).toEqual([]);
  });
});
