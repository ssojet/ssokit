import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ConfigError } from '@ssojet/ssokit-core/errors';
import { SSOJetClient, pathSegment } from '../client.js';

type Call = { url: string; init: RequestInit };
let calls: Call[];

function respondWith(...responses: Response[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return responses.shift() ?? new Response('{}', { status: 200 });
    })
  );
}

beforeEach(() => {
  calls = [];
  vi.stubEnv('SSOJET_BASE', '');
  vi.stubEnv('SSOJET_API_KEY', '');
  vi.stubEnv('DEFAULT_SSOJET_CLIENT_ID', '');
  vi.stubEnv('SSOJET_DEBUG', '');
  vi.stubEnv('NODE_ENV', 'test');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const client = (token = 'user-token') =>
  new SSOJetClient(token, { baseUrl: 'https://api.example.com', clientId: 'cid' });

describe('SSOJetClient', () => {
  it('sends the bearer token and client_id', async () => {
    respondWith(new Response('{"ok":true}'));
    await expect(client().listRoles()).resolves.toEqual({ ok: true });
    expect(calls[0]!.url).toBe('https://api.example.com/api/v1/auth/roles?client_id=cid');
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(
      'Bearer user-token'
    );
  });

  it('sends no Authorization header without a token', async () => {
    respondWith(new Response('{}'));
    await new SSOJetClient(undefined, { baseUrl: 'https://api.example.com' }).listRoles();
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('encodes path parameters so they cannot climb to another endpoint', async () => {
    respondWith(new Response('{}'));
    await client().getOrganization('../../admin/keys');
    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe('/api/v1/auth/tenants/..%2F..%2Fadmin%2Fkeys');
  });

  it('encodes query parameters so they cannot add parameters', async () => {
    respondWith(new Response('{}'), new Response('{}'), new Response('{}'));
    await client().listAuditEvents('t1', 'abc&client_id=evil');
    await client().listInvites('t1', 'pending&x=1');
    await client().deleteInvite('t1', 'inv1&x=1');
    const audit = new URL(calls[0]!.url);
    expect(audit.searchParams.get('cursor')).toBe('abc&client_id=evil');
    expect(audit.searchParams.getAll('client_id')).toEqual(['cid']);
    expect(new URL(calls[1]!.url).searchParams.get('status')).toBe('pending&x=1');
    expect(new URL(calls[2]!.url).searchParams.get('invitation_id')).toBe('inv1&x=1');
  });

  it('refuses empty path parameters', async () => {
    respondWith();
    await expect(client().getOrganization('')).rejects.toBeInstanceOf(ApiError);
    await expect(client().deleteInvite('t', '')).rejects.toMatchObject({ statusCode: 400 });
    expect(calls).toHaveLength(0);
    expect(() => pathSegment('')).toThrow(ApiError);
  });

  it('accepts 204 No Content', async () => {
    respondWith(new Response(null, { status: 204 }));
    await expect(client().revokeInvite('t', 'i')).resolves.toBeUndefined();
  });

  it('turns an error response into ApiError with status and body', async () => {
    respondWith(new Response('{"message":"forbidden","code":7}', { status: 403 }));
    const err = (await client()
      .listRoles()
      .catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.statusCode).toBe(403);
    expect(err.message).toBe('forbidden');
    expect(err.response).toEqual({ message: 'forbidden', code: 7 });
  });

  it('reads SSOJET_BASE on the server without requiring an API key', () => {
    vi.stubEnv('SSOJET_BASE', 'https://api.example.com');
    vi.stubEnv('DEFAULT_SSOJET_CLIENT_ID', 'env-cid');
    expect(() => new SSOJetClient('t')).not.toThrow();
  });

  it('throws ConfigError when no base URL is configured', () => {
    expect(() => new SSOJetClient('t')).toThrow(ConfigError);
  });

  it('never logs the access token in debug mode', async () => {
    vi.stubEnv('SSOJET_DEBUG', 'true');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    respondWith(new Response('{}'));
    const token = 'eyJhbGciOiJSUzI1NiJ9.secret-part';
    await client(token).listRoles();
    const output = log.mock.calls.flat().join('\n');
    expect(output).toContain('[redacted]');
    expect(output).not.toContain(token.slice(0, 8));
  });
});
