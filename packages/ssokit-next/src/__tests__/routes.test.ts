import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ConfigError } from '@ssojet/ssokit-core/errors';
import { createRouteHandlers } from '../routes/index.js';

type Call = { url: string; init: RequestInit };
let calls: Call[];

beforeEach(() => {
  calls = [];
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response('{"ok":true}', { status: 200 });
    })
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const req = (url: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
  new NextRequest(new URL(url, 'https://app.example.com'), init);

const handlers = (token: string | null = 'user-token') =>
  createRouteHandlers({
    getAccessToken: () => token,
    baseUrl: 'https://api.example.com',
    clientId: 'cid',
  });

describe('createRouteHandlers', () => {
  it('requires getAccessToken', () => {
    // @ts-expect-error: calling without options is a type error and a runtime error
    expect(() => createRouteHandlers()).toThrow(ConfigError);
  });

  it('answers 401 without a session and makes no upstream call', async () => {
    const res = await handlers(null).listMembers(req('/api/authkit/orgs/o1/members'), {
      params: { orgId: 'o1' },
    });
    expect(res.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("forwards the caller's own token", async () => {
    const res = await handlers().getOrganization(req('/api/authkit/orgs/o1'), {
      params: { orgId: 'o1' },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(
      'Bearer user-token'
    );
  });

  it('accepts Next.js 15 promise params', async () => {
    const res = await handlers().getOrganization(req('/api/authkit/orgs/o1'), {
      params: Promise.resolve({ orgId: 'o1' }),
    });
    expect(res.status).toBe(200);
    expect(new URL(calls[0]!.url).pathname).toBe('/api/v1/auth/tenants/o1');
  });

  it('does not let the caller override client_id', async () => {
    await handlers().listMembers(req('/api/authkit/orgs/o1/members?client_id=evil&limit=5'), {
      params: { orgId: 'o1' },
    });
    const url = new URL(calls[0]!.url);
    expect(url.searchParams.getAll('client_id')).toEqual(['cid']);
    expect(url.searchParams.get('limit')).toBe('5');
  });

  it('answers 400 for a body that is not JSON', async () => {
    const res = await handlers().createInvite(
      req('/api/authkit/orgs/o1/invites', { method: 'POST', body: 'not json' }),
      { params: { orgId: 'o1' } }
    );
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('passes upstream errors through with their status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"message":"no access"}', { status: 403 }))
    );
    const res = await handlers().listRoles(req('/api/authkit/orgs/o1/roles'), {
      params: { orgId: 'o1' },
    });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'no access' });
  });

  it('hides internal error details', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const h = createRouteHandlers({
      getAccessToken: () => {
        throw new Error('secret path /etc/keys');
      },
    });
    const res = await h.listRoles(req('/x'), { params: { orgId: 'o1' } });
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('/etc/keys');
  });
});
