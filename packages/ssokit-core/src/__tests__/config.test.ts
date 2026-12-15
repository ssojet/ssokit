import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  readPublicConfig,
  readSSOJetServerConfig,
  readScimServerConfig,
  readWebhookServerConfig,
} from '../config.js';
import { ConfigError } from '../errors.js';

const KEYS = [
  'SSOJET_BASE',
  'SSOJET_API_KEY',
  'DEFAULT_SSOJET_CLIENT_ID',
  'SCIM_BASE_URL',
  'SCIM_TOKEN',
  'SSOJET_WEBHOOK_SECRET',
  'NEXT_PUBLIC_AUTHKIT_BASE_URL',
  'NEXT_PUBLIC_AUTHKIT_THEME',
];

beforeEach(() => {
  for (const k of KEYS) vi.stubEnv(k, '');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('server config readers', () => {
  it('readSSOJetServerConfig requires SSOJET_BASE and SSOJET_API_KEY', () => {
    expect(() => readSSOJetServerConfig()).toThrow(ConfigError);
    vi.stubEnv('SSOJET_BASE', 'https://api.example.com');
    expect(() => readSSOJetServerConfig()).toThrow(/SSOJET_API_KEY/);
    vi.stubEnv('SSOJET_API_KEY', 'key');
    vi.stubEnv('DEFAULT_SSOJET_CLIENT_ID', 'cid');
    expect(readSSOJetServerConfig()).toEqual({
      baseUrl: 'https://api.example.com',
      apiKey: 'key',
      clientId: 'cid',
    });
  });

  it('readScimServerConfig requires both values', () => {
    expect(() => readScimServerConfig()).toThrow(/SCIM_BASE_URL/);
    vi.stubEnv('SCIM_BASE_URL', 'https://scim.example.com');
    expect(() => readScimServerConfig()).toThrow(/SCIM_TOKEN/);
    vi.stubEnv('SCIM_TOKEN', 't');
    expect(readScimServerConfig()).toEqual({ baseUrl: 'https://scim.example.com', token: 't' });
  });

  it('readWebhookServerConfig refuses a missing or empty secret', () => {
    expect(() => readWebhookServerConfig()).toThrow(/SSOJET_WEBHOOK_SECRET/);
    vi.stubEnv('SSOJET_WEBHOOK_SECRET', 's3cret');
    expect(readWebhookServerConfig()).toEqual({ secret: 's3cret' });
  });

  it('error messages never contain the secret values', () => {
    vi.stubEnv('SSOJET_BASE', 'https://api.example.com');
    vi.stubEnv('SSOJET_API_KEY', '');
    try {
      readSSOJetServerConfig();
    } catch (e) {
      expect((e as Error).message).not.toContain('https://api.example.com');
    }
  });
});

describe('readPublicConfig', () => {
  it('defaults the base URL', () => {
    expect(readPublicConfig()).toEqual({ baseUrl: '/api/authkit', defaultTheme: undefined });
  });

  it('parses a JSON theme or keeps a preset name', () => {
    vi.stubEnv('NEXT_PUBLIC_AUTHKIT_THEME', '{"primary":"#000"}');
    expect(readPublicConfig().defaultTheme).toEqual({ primary: '#000' });
    vi.stubEnv('NEXT_PUBLIC_AUTHKIT_THEME', 'dark');
    expect(readPublicConfig().defaultTheme).toBe('dark');
  });
});
