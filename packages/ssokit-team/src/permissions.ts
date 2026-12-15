import type { UIMember } from './types';

/** Roles that may manage the team when none are configured. */
export const DEFAULT_MANAGER_ROLES = ['Owner'];

/**
 * True if `member` holds any of `allowedRoles` in this organization.
 *
 * Role names are compared case-insensitively (SSOJet uses both `owner` and
 * `Owner`), and every role of the member counts, not only the first.
 *
 * This only decides what the widget shows. The SSOJet API must still refuse
 * what the user may not do; never rely on this check for security.
 */
export function canManageTeam(
  member: UIMember | undefined | null,
  allowedRoles: string[]
): boolean {
  if (!member) return false;
  const allowed = new Set(allowedRoles.map((r) => r.trim().toLowerCase()).filter(Boolean));
  const held = member.roles && member.roles.length > 0 ? member.roles : [member.role];
  return held.some((r) => typeof r === 'string' && allowed.has(r.trim().toLowerCase()));
}

/** Parses a comma-separated role list, e.g. from an environment variable. */
export function parseRoleList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);
}
