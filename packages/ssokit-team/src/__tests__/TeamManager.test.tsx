import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SSOJetClient } from '@ssojet/ssokit-next/client';
import { TeamManager } from '../TeamManager';
import { InviteDialog } from '../components/InviteDialog';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const roles = [
  { id: 'r-owner', name: 'Owner', description: '', is_active: true, permission_ids: [] },
  { id: 'r-member', name: 'Member', description: '', is_active: true, permission_ids: [] },
];

function user(id: string, roleNames: string[]) {
  return {
    id,
    email: `${id}@example.com`,
    first_name: id,
    created_at: '2026-01-01',
    modified_at: '2026-01-01',
    is_active: true,
    tenants: [
      {
        tenant_id: 'org1',
        tenant_name: 'Org',
        status: 'active',
        roles: roleNames.map((n) => ({ role_id: n, role_name: n, permissions: null })),
      },
    ],
  };
}

function fakeClient(overrides: Partial<Record<keyof SSOJetClient, unknown>> = {}) {
  return {
    listMembers: vi.fn(async () => ({
      users: [user('alice', ['member', 'owner']), user('bob', ['Member'])],
    })),
    listInvites: vi.fn(async () => ({ invitation: [] })),
    listRoles: vi.fn(async () => ({ roles })),
    removeMember: vi.fn(async () => ({})),
    ...overrides,
  } as unknown as SSOJetClient;
}

describe('TeamManager', () => {
  it('shows management controls to a manager whose owner role is not the first, in any case', async () => {
    render(<TeamManager organizationId="org1" client={fakeClient()} currentUserId="alice" />);
    expect(await screen.findByRole('button', { name: 'Invite new member' })).toBeTruthy();
  });

  it('hides management controls from a plain member', async () => {
    render(<TeamManager organizationId="org1" client={fakeClient()} currentUserId="bob" />);
    await screen.findByText(/Members \(2\)/);
    expect(screen.queryByRole('button', { name: 'Invite new member' })).toBeNull();
  });

  it('hides management controls when the user is unknown', async () => {
    render(<TeamManager organizationId="org1" client={fakeClient()} />);
    await screen.findByText(/Members \(2\)/);
    expect(screen.queryByRole('button', { name: 'Invite new member' })).toBeNull();
  });

  it('does not write members or user IDs to the console', async () => {
    const log = vi.spyOn(console, 'log');
    render(<TeamManager organizationId="org1" client={fakeClient()} currentUserId="alice" />);
    await screen.findByText(/Members \(2\)/);
    expect(log).not.toHaveBeenCalled();
  });

  it('shows the load error', async () => {
    const client = fakeClient({
      listMembers: vi.fn(async () => Promise.reject(new Error('boom'))),
    });
    render(<TeamManager organizationId="org1" client={client} currentUserId="alice" />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/Failed to load data: boom/);
  });
});

describe('InviteDialog', () => {
  it('refuses an invalid email and does not call onInvite', async () => {
    const onInvite = vi.fn(async () => {});
    render(<InviteDialog isOpen onClose={() => {}} onInvite={onInvite} roles={roles} />);
    const input = screen.getByLabelText(/email/i);
    fireEvent.change(input, { target: { value: 'not-an-email' } });
    fireEvent.submit(input.closest('form')!);
    expect(await screen.findByText(/valid email/i)).toBeTruthy();
    expect(onInvite).not.toHaveBeenCalled();
  });

  it('sends a valid email with the selected role', async () => {
    const onInvite = vi.fn(async () => {});
    render(<InviteDialog isOpen onClose={() => {}} onInvite={onInvite} roles={roles} />);
    const input = screen.getByLabelText(/email/i);
    fireEvent.change(input, { target: { value: 'new@example.com' } });
    fireEvent.change(screen.getByLabelText(/role/i), { target: { value: 'Owner' } });
    fireEvent.submit(input.closest('form')!);
    await waitFor(() => expect(onInvite).toHaveBeenCalledWith('new@example.com', 'Owner'));
  });

  it('defaults to Member, and returns to Member (not the first role) after an invite', async () => {
    const onInvite = vi.fn(async () => {});
    render(<InviteDialog isOpen onClose={() => {}} onInvite={onInvite} roles={roles} />);
    const select = screen.getByLabelText(/role/i) as HTMLSelectElement;
    expect(select.value).toBe('Member');
    const input = screen.getByLabelText(/email/i);
    fireEvent.change(input, { target: { value: 'new@example.com' } });
    fireEvent.change(select, { target: { value: 'Owner' } });
    fireEvent.submit(input.closest('form')!);
    await waitFor(() => expect(onInvite).toHaveBeenCalledTimes(1));
    // Used to reset to 'member', match nothing, and fall to roles[0] = Owner.
    await waitFor(() => expect(select.value).toBe('Member'));
  });

  it('shows the error thrown by onInvite', async () => {
    const onInvite = vi.fn(async () => {
      throw new Error('Failed to send invite: forbidden');
    });
    render(<InviteDialog isOpen onClose={() => {}} onInvite={onInvite} roles={roles} />);
    const input = screen.getByLabelText(/email/i);
    fireEvent.change(input, { target: { value: 'new@example.com' } });
    fireEvent.submit(input.closest('form')!);
    expect(await screen.findByText(/forbidden/)).toBeTruthy();
  });
});
