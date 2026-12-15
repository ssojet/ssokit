import { describe, expect, it } from 'vitest';
import { canManageTeam, parseRoleList } from '../permissions';
import type { UIMember } from '../types';

const member = (role: string, roles?: string[]): UIMember => ({
  id: 'u1',
  email: 'a@example.com',
  role,
  roles,
  joinedAt: 'x',
});

describe('canManageTeam', () => {
  it('allows a configured role and refuses others', () => {
    expect(canManageTeam(member('Owner'), ['Owner'])).toBe(true);
    expect(canManageTeam(member('Member'), ['Owner'])).toBe(false);
  });

  it('compares role names case-insensitively', () => {
    expect(canManageTeam(member('owner'), ['Owner'])).toBe(true);
    expect(canManageTeam(member('ADMIN'), [' admin '])).toBe(true);
  });

  it('considers every role, not only the first', () => {
    expect(canManageTeam(member('Member', ['Member', 'Owner']), ['Owner'])).toBe(true);
  });

  it('fails closed', () => {
    expect(canManageTeam(undefined, ['Owner'])).toBe(false);
    expect(canManageTeam(member('Owner'), [])).toBe(false);
    expect(canManageTeam(member(''), [''])).toBe(false);
  });
});

describe('parseRoleList', () => {
  it('splits and trims', () => {
    expect(parseRoleList(' Owner, Admin ,,')).toEqual(['Owner', 'Admin']);
    expect(parseRoleList(undefined)).toEqual([]);
  });
});
