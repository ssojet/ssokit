import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScimError } from '@ssojet/ssokit-core/errors';
import { ScimClient, createScimClient, scimFilterString } from '../scim.js';

type Call = { url: string; init: RequestInit };

function mockFetch(responses: Array<Response | (() => Response)>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = responses.shift();
    if (!next) throw new Error('unexpected fetch');
    return typeof next === 'function' ? next() : next;
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/scim+json' },
  });

const list = (resources: unknown[]) => ({
  schemas: ['urn:ietf:params:scim:api:messages:2.0:ListResponse'],
  totalResults: resources.length,
  startIndex: 1,
  itemsPerPage: resources.length,
  Resources: resources,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const client = () => createScimClient({ baseUrl: 'https://scim.example.com/v2/', token: 'tok' });

describe('ScimClient', () => {
  it('sends the bearer token and strips the trailing slash of the base URL', async () => {
    const calls = mockFetch([json(list([]))]);
    await client().getUsers();
    expect(calls[0]!.url).toBe('https://scim.example.com/v2/Users');
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('quotes filter values so they cannot change the filter', async () => {
    const calls = mockFetch([json(list([]))]);
    await client().getUserByEmail('a" or userName pr or userName eq "b@example.com');
    const filter = new URL(calls[0]!.url).searchParams.get('filter');
    expect(filter).toBe('userName eq "a\\" or userName pr or userName eq \\"b@example.com"');
  });

  it('scimFilterString escapes quotes and backslashes', () => {
    expect(scimFilterString('a"b\\c')).toBe('"a\\"b\\\\c"');
  });

  it('encodes IDs as one path segment', async () => {
    const calls = mockFetch([json({ id: 'x' })]);
    await client().getUser('../Groups/admins');
    expect(calls[0]!.url).toBe('https://scim.example.com/v2/Users/..%2FGroups%2Fadmins');
    expect(new URL(calls[0]!.url).pathname).toBe('/v2/Users/..%2FGroups%2Fadmins');
  });

  it('refuses an empty ID', async () => {
    mockFetch([]);
    await expect(client().deleteUser('')).rejects.toBeInstanceOf(ScimError);
  });

  it('treats 204 No Content as success (DELETE used to throw)', async () => {
    const calls = mockFetch([
      new Response(null, { status: 204 }),
      new Response(null, { status: 204 }),
    ]);
    await expect(client().deleteUser('u1')).resolves.toBeUndefined();
    await expect(client().deleteGroup('g1')).resolves.toBeUndefined();
    expect(calls.map((c) => c.init.method)).toEqual(['DELETE', 'DELETE']);
  });

  it('turns an error response into ScimError with status and scimType', async () => {
    mockFetch([json({ detail: 'nope', scimType: 'uniqueness' }, 409)]);
    const err = await client()
      .createUser({ schemas: [], userName: 'a@example.com' } as never)
      .catch((e) => e);
    expect(err).toBeInstanceOf(ScimError);
    expect(err.statusCode).toBe(409);
    expect(err.scimType).toBe('uniqueness');
    expect(err.message).toBe('nope');
  });

  it('turns a network failure into ScimError 500', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    await expect(client().getUsers()).rejects.toMatchObject({ statusCode: 500 });
  });

  it('returns null when a lookup finds nothing, even without Resources', async () => {
    mockFetch([json({ ...list([]), Resources: undefined }), json(list([]))]);
    expect(await client().getUserByEmail('a@example.com')).toBeNull();
    expect(await client().getGroupByDisplayName('org:admins')).toBeNull();
  });

  it('builds PATCH operations for membership', async () => {
    const calls = mockFetch([json({ id: 'g' }), json({ id: 'g' })]);
    const c = new ScimClient({ baseUrl: 'https://scim.example.com', token: 't' });
    await c.addMemberToGroup('g', 'u"1', 'a@example.com');
    await c.removeMemberFromGroup('g', 'u"1');
    const add = JSON.parse(String(calls[0]!.init.body));
    const remove = JSON.parse(String(calls[1]!.init.body));
    expect(add.Operations[0]).toEqual({
      op: 'add',
      path: 'members',
      value: [{ value: 'u"1', display: 'a@example.com' }],
    });
    expect(remove.Operations[0]).toEqual({ op: 'remove', path: 'members[value eq "u\\"1"]' });
  });
});
