import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { AuthKitProvider, useAuthKit } from '../context.js';
import { useApi, useAuditLog, useInvites, useMembers, useOrganization } from '../hooks.js';

function setup(responses: Response[] = []) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchFn = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return responses.shift() ?? new Response('{}');
  }) as unknown as typeof fetch;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AuthKitProvider baseUrl="/api/authkit" fetch={fetchFn}>
      {children}
    </AuthKitProvider>
  );
  return { calls, wrapper };
}

describe('AuthKitProvider', () => {
  it('useAuthKit throws outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useAuthKit())).toThrow(/AuthKitProvider/);
  });

  it('defaults baseUrl and takes it from config', () => {
    const plain = renderHook(() => useAuthKit(), {
      wrapper: ({ children }) => <AuthKitProvider>{children}</AuthKitProvider>,
    });
    expect(plain.result.current.baseUrl).toBe('/api/authkit');
    const configured = renderHook(() => useAuthKit(), {
      wrapper: ({ children }) => (
        <AuthKitProvider config={{ baseUrl: '/custom' }}>{children}</AuthKitProvider>
      ),
    });
    expect(configured.result.current.baseUrl).toBe('/custom');
  });
});

describe('hooks', () => {
  it('requests the org under baseUrl with JSON headers', async () => {
    const { calls, wrapper } = setup([new Response('{"id":"o1"}')]);
    const { result } = renderHook(() => useOrganization('o1'), { wrapper });
    let data: unknown;
    await act(async () => {
      data = await result.current.get();
    });
    expect(data).toEqual({ id: 'o1' });
    expect(calls[0]!.url).toBe('/api/authkit/orgs/o1');
    expect((calls[0]!.init!.headers as Record<string, string>)['Content-Type']).toBe(
      'application/json'
    );
  });

  it('encodes IDs so they cannot reach another route', async () => {
    const { calls, wrapper } = setup();
    const { result } = renderHook(() => useMembers('../admin'), { wrapper });
    await act(async () => {
      await result.current.remove('m/1?x=1');
    });
    expect(calls[0]!.url).toBe('/api/authkit/orgs/..%2Fadmin/members/m%2F1%3Fx%3D1');
    expect(calls[0]!.init!.method).toBe('DELETE');
  });

  it('builds member list queries with URLSearchParams', async () => {
    const { calls, wrapper } = setup();
    const { result } = renderHook(() => useMembers('o1'), { wrapper });
    await act(async () => {
      await result.current.list({ query: 'a&b', role: 'admin' });
    });
    expect(calls[0]!.url).toBe('/api/authkit/orgs/o1/members?query=a%26b&role=admin');
  });

  it('encodes the audit cursor', async () => {
    const { calls, wrapper } = setup();
    const { result } = renderHook(() => useAuditLog('o1'), { wrapper });
    await act(async () => {
      await result.current.list('c&role=owner');
    });
    expect(calls[0]!.url).toBe('/api/authkit/orgs/o1/audit?cursor=c%26role%3Downer');
  });

  it('accepts 204 No Content', async () => {
    const { wrapper } = setup([new Response(null, { status: 204 })]);
    const { result } = renderHook(() => useInvites('o1'), { wrapper });
    let data: unknown = 'unset';
    await act(async () => {
      data = await result.current.revoke('i1');
    });
    expect(data).toBeUndefined();
  });

  it('surfaces the { error } message of the route handlers and sets error state', async () => {
    const onError = vi.fn();
    const { wrapper } = setup([new Response('{"error":"Unauthorized"}', { status: 401 })]);
    const { result } = renderHook(() => useApi<unknown>({ onError }), { wrapper });
    await act(async () => {
      await expect(result.current.request('/x')).rejects.toThrow('Unauthorized');
    });
    expect(result.current.error?.message).toBe('Unauthorized');
    expect(result.current.loading).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('falls back to the status when the error body is not JSON', async () => {
    const { wrapper } = setup([new Response('oops', { status: 500 })]);
    const { result } = renderHook(() => useApi<unknown>(), { wrapper });
    await act(async () => {
      await expect(result.current.request('/x')).rejects.toThrow(/500|Internal/);
    });
  });
});
