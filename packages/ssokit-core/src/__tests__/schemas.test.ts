import { describe, expect, it } from 'vitest';
import {
  AddMemberRequestSchema,
  CreateInviteRequestSchema,
  MemberRoleSchema,
  MemberSchema,
  WebhookEventSchema,
  WebhookEventTypeSchema,
  WebhookPayloadSchemas,
} from '../schemas.js';

describe('schemas', () => {
  it('roles are a closed set', () => {
    expect(MemberRoleSchema.parse('admin')).toBe('admin');
    expect(MemberRoleSchema.safeParse('root').success).toBe(false);
  });

  it('invite requests need a valid email and role', () => {
    expect(
      CreateInviteRequestSchema.safeParse({ email: 'a@example.com', role: 'member' }).success
    ).toBe(true);
    expect(CreateInviteRequestSchema.safeParse({ email: 'nope', role: 'member' }).success).toBe(
      false
    );
    expect(AddMemberRequestSchema.safeParse({ role: 'superuser' }).success).toBe(false);
  });

  it('parses a member from the /users response', () => {
    const member = MemberSchema.parse({
      id: 'u1',
      email: 'a@example.com',
      tenants: [
        {
          tenant_id: 't',
          tenant_name: 'T',
          roles: [{ role_id: 'r', role_name: 'Owner', permissions: null }],
          status: 'active',
        },
      ],
      identities: [],
      source: 'sso',
      created_at: 'x',
      modified_at: 'y',
      is_active: true,
    });
    expect(member.tenants[0]!.roles[0]!.role_name).toBe('Owner');
  });

  it('has a payload schema for every webhook event type', () => {
    expect(Object.keys(WebhookPayloadSchemas).sort()).toEqual(
      [...WebhookEventTypeSchema.options].sort()
    );
  });

  it('checks the data of a webhook event against its own type', () => {
    const tenant = { tenant: { id: 't', name: 'T', created_at: 'x' } };
    const ok = { event: 'tenant.created', event_id: 'e', created_at: 'x', data: tenant };
    expect(WebhookEventSchema.safeParse(ok).success).toBe(true);
    expect(WebhookEventSchema.safeParse({ ...ok, event: 'user.deleted' }).success).toBe(false);
    expect(WebhookEventSchema.safeParse({ ...ok, event: 'nope' }).success).toBe(false);
    expect(WebhookEventSchema.safeParse({ ...ok, event_id: undefined }).success).toBe(false);
  });
});
