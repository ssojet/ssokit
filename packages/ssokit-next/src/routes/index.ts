import { NextRequest, NextResponse } from 'next/server';
import { ApiError, ConfigError } from '@ssojet/ssokit-core/errors';
import { SSOJetClient } from '../client.js';

/**
 * Route params. Next.js 15 passes them as a Promise, Next.js 14 as a plain
 * object; awaiting works for both.
 */
type Params<P> = { params: P | Promise<P> };

type OrgParams = { orgId: string };
type MemberParams = { orgId: string; memberId: string };
type InviteParams = { orgId: string; inviteId: string };
type UserParams = { userId: string };

export interface RouteHandlerOptions {
  /**
   * Returns the signed-in user's SSOJet access token for this request, or
   * null/undefined when there is no session. The handlers call the SSOJet API
   * with this token, so SSOJet enforces what the user may do in each tenant.
   * Without a token the handler answers 401 and makes no upstream call.
   *
   * Never return a management/API key here: it would let any signed-in user
   * act on every tenant.
   */
  getAccessToken: (
    req: NextRequest
  ) => Promise<string | null | undefined> | string | null | undefined;
  /** SSOJet API base URL. Default: the SSOJET_BASE environment variable. */
  baseUrl?: string;
  /** Client ID sent as `client_id`. Default: DEFAULT_SSOJET_CLIENT_ID. */
  clientId?: string;
}

class BadRequest extends Error {}

function errorResponse(err: unknown): NextResponse {
  if (err instanceof BadRequest) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  if (err instanceof ApiError) {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 502;
    return NextResponse.json({ error: err.message }, { status });
  }
  // Anything else is a bug or a misconfiguration on this server: do not send
  // its message (paths, env var names, stack details) to the browser.
  console.error('[ssokit-next] route handler error:', err);
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}

async function jsonBody(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new BadRequest('Request body must be JSON');
  }
}

/**
 * Factory for creating Next.js App Router route handlers.
 *
 * @example
 * ```ts
 * const handlers = createRouteHandlers({
 *   getAccessToken: async () => (await getServerSession(authOptions))?.accessToken,
 * });
 * export const GET = handlers.listMembers;
 * ```
 */
export function createRouteHandlers(options: RouteHandlerOptions) {
  if (!options || typeof options.getAccessToken !== 'function') {
    throw new ConfigError(
      'createRouteHandlers needs options.getAccessToken, which returns the signed-in ' +
        "user's SSOJet access token. Unauthenticated proxying is not supported."
    );
  }

  /** Runs `fn` with a client for the caller, or answers 401 if there is no session. */
  function withClient<P>(
    fn: (client: SSOJetClient, req: NextRequest, params: P) => Promise<unknown>
  ) {
    return async (req: NextRequest, ctx: Params<P>): Promise<NextResponse> => {
      try {
        const token = await options.getAccessToken(req);
        if (!token) {
          return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const client = new SSOJetClient(token, {
          baseUrl: options.baseUrl,
          clientId: options.clientId,
        });
        const params = await ctx.params;
        const data = await fn(client, req, params);
        return NextResponse.json(data ?? null);
      } catch (err) {
        return errorResponse(err);
      }
    };
  }

  return {
    // GET /api/authkit/orgs/[orgId]
    getOrganization: withClient<OrgParams>((client, _req, p) => client.getOrganization(p.orgId)),

    // PATCH /api/authkit/orgs/[orgId]
    updateOrganization: withClient<OrgParams>(async (client, req, p) =>
      client.updateOrganization(p.orgId, await jsonBody(req))
    ),

    // GET /api/authkit/orgs/[orgId]/members
    listMembers: withClient<OrgParams>((client, req, p) => {
      const queryParams: Record<string, string> = {};
      new URL(req.url).searchParams.forEach((value, key) => {
        // client_id comes from configuration, never from the caller.
        if (key !== 'client_id') queryParams[key] = value;
      });
      return client.listMembers(p.orgId, queryParams);
    }),

    // POST /api/authkit/orgs/[orgId]/members
    addMember: withClient<OrgParams>(async (client, req, p) =>
      client.addMember(p.orgId, await jsonBody(req))
    ),

    // PATCH /api/authkit/orgs/[orgId]/members/[memberId]
    updateMember: withClient<MemberParams>(async (client, req, p) =>
      client.updateMember(p.orgId, p.memberId, await jsonBody(req))
    ),

    // DELETE /api/authkit/orgs/[orgId]/members/[memberId]
    removeMember: withClient<MemberParams>((client, _req, p) =>
      client.removeMember(p.orgId, p.memberId)
    ),

    // GET /api/authkit/orgs/[orgId]/invites
    listInvites: withClient<OrgParams>((client, _req, p) => client.listInvites(p.orgId)),

    // POST /api/authkit/orgs/[orgId]/invites
    createInvite: withClient<OrgParams>(async (client, req, p) =>
      client.createInvite(p.orgId, await jsonBody(req))
    ),

    // POST /api/authkit/orgs/[orgId]/invites/resend
    resendInvite: withClient<OrgParams>(async (client, req, p) =>
      client.resendInvite(
        p.orgId,
        (await jsonBody(req)) as Parameters<SSOJetClient['resendInvite']>[1]
      )
    ),

    // DELETE /api/authkit/orgs/[orgId]/invites/[inviteId]
    revokeInvite: withClient<InviteParams>((client, _req, p) =>
      client.revokeInvite(p.orgId, p.inviteId)
    ),

    // GET /api/authkit/orgs/[orgId]/audit
    listAuditEvents: withClient<OrgParams>((client, req, p) => {
      const cursor = new URL(req.url).searchParams.get('cursor') || undefined;
      return client.listAuditEvents(p.orgId, cursor);
    }),

    // GET /api/authkit/orgs/[orgId]/roles
    listRoles: withClient<OrgParams>((client) => client.listRoles()),

    // GET /api/authkit/users/[userId]/orgs
    listUserOrganizations: withClient<UserParams>((client, _req, p) =>
      client.listUserOrganizations(p.userId)
    ),
  };
}
