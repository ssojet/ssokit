import { describe, expect, it, vi } from 'vitest';
import type { WebhookEvent } from '@ssojet/ssokit-core';
import { defaultScopeStrategy, handleEventToSCIM } from '../handler.js';
import type { ScimClient } from '../scim.js';

function fakeScim(state: {
  user?: { id: string; active: boolean };
  groups?: Record<string, string[]>;
}) {
  const groups = state.groups ?? {};
  return {
    getUserByEmail: vi.fn(async () => (state.user ? { ...state.user } : null)),
    createUser: vi.fn(async () => ({ id: 'new-user', active: true })),
    activateUser: vi.fn(async (id: string) => ({ id, active: true })),
    getGroupByDisplayName: vi.fn(async (name: string) =>
      name in groups
        ? { id: `grp-${name}`, members: groups[name]!.map((value) => ({ value })) }
        : null
    ),
    createGroup: vi.fn(async (g: { displayName: string }) => ({
      id: `grp-${g.displayName}`,
      members: [],
    })),
    addMemberToGroup: vi.fn(async () => ({})),
    removeMemberFromGroup: vi.fn(async () => ({})),
  };
}

const base = { event_id: 'e', created_at: '2026-12-01T00:00:00Z' };
const added = {
  ...base,
  event: 'team.member.added',
  data: {
    organizationId: 'org_1',
    memberId: 'm',
    userId: 'u',
    email: 'a@example.com',
    role: 'admin',
  },
} as WebhookEvent;

const run = (event: WebhookEvent, scim: ReturnType<typeof fakeScim>) =>
  handleEventToSCIM({
    event,
    scimClient: scim as unknown as ScimClient,
    orgIdScopeStrategy: defaultScopeStrategy,
  });

describe('handleEventToSCIM', () => {
  it('default scope strategy is org:roles', () => {
    expect(defaultScopeStrategy('org_1', 'admin')).toBe('org_1:admins');
  });

  it('member added: creates the user and the group, then adds the member', async () => {
    const scim = fakeScim({});
    await run(added, scim);
    expect(scim.createUser).toHaveBeenCalledWith(
      expect.objectContaining({ userName: 'a@example.com', externalId: 'u', active: true })
    );
    expect(scim.createGroup).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'org_1:admins' })
    );
    expect(scim.addMemberToGroup).toHaveBeenCalledWith(
      'grp-org_1:admins',
      'new-user',
      'a@example.com'
    );
  });

  it('member added: reactivates an inactive user and skips an existing membership', async () => {
    const scim = fakeScim({
      user: { id: 'u9', active: false },
      groups: { 'org_1:admins': ['u9'] },
    });
    await run(added, scim);
    expect(scim.activateUser).toHaveBeenCalledWith('u9');
    expect(scim.createUser).not.toHaveBeenCalled();
    expect(scim.createGroup).not.toHaveBeenCalled();
    expect(scim.addMemberToGroup).not.toHaveBeenCalled();
  });

  it('member removed: removes from the role group', async () => {
    const scim = fakeScim({
      user: { id: 'u9', active: true },
      groups: { 'org_1:members': ['u9'] },
    });
    await run(
      {
        ...base,
        event: 'team.member.removed',
        data: {
          organizationId: 'org_1',
          memberId: 'm',
          userId: 'u',
          email: 'a@example.com',
          role: 'member',
        },
      } as WebhookEvent,
      scim
    );
    expect(scim.removeMemberFromGroup).toHaveBeenCalledWith('grp-org_1:members', 'u9');
  });

  it('member removed: does nothing for an unknown user', async () => {
    const scim = fakeScim({});
    await run(
      {
        ...base,
        event: 'team.member.removed',
        data: {
          organizationId: 'org_1',
          memberId: 'm',
          userId: 'u',
          email: 'a@example.com',
          role: 'member',
        },
      } as WebhookEvent,
      scim
    );
    expect(scim.removeMemberFromGroup).not.toHaveBeenCalled();
  });

  it('role updated: moves the user from the old group to the new one', async () => {
    const scim = fakeScim({
      user: { id: 'u9', active: true },
      groups: { 'org_1:members': ['u9'] },
    });
    await run(
      {
        ...base,
        event: 'team.member.role_updated',
        data: {
          organizationId: 'org_1',
          memberId: 'm',
          userId: 'u',
          email: 'a@example.com',
          oldRole: 'member',
          newRole: 'admin',
        },
      } as WebhookEvent,
      scim
    );
    expect(scim.removeMemberFromGroup).toHaveBeenCalledWith('grp-org_1:members', 'u9');
    expect(scim.createGroup).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'org_1:admins' })
    );
    expect(scim.addMemberToGroup).toHaveBeenCalledWith('grp-org_1:admins', 'u9', 'a@example.com');
  });

  it('ignores events it does not map to SCIM', async () => {
    const scim = fakeScim({});
    await run(
      {
        ...base,
        event: 'tenant.created',
        data: { tenant: { id: 't', name: 'T', created_at: 'x' } },
      } as WebhookEvent,
      scim
    );
    expect(scim.getUserByEmail).not.toHaveBeenCalled();
  });
});
