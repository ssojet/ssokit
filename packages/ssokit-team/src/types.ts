import type { RoleDefinition, AuditEvent } from '@ssojet/ssokit-core';

/**
 * UI-specific member interface for component display
 */
export interface UIMember {
  id: string;
  email: string;
  name?: string;
  /** The primary role, shown in the table. */
  role: string;
  /** Every role the member holds in this organization. */
  roles?: string[];
  joinedAt: string;
  updatedAt?: string;
  isActive?: boolean;
  lastLoginAt?: string;
  userId?: string;
  organizationId?: string;
  status?: 'active' | 'pending' | 'expired' | 'revoked';
}

/**
 * Props for MembersTable component
 */
export interface MembersTableProps {
  members: UIMember[];
  roles: RoleDefinition[];
  currentUserId?: string;
  onUpdateRole?: (memberId: string, role: string) => Promise<void>;
  onRemoveMember?: (memberId: string) => Promise<void>;
  onResendInvite?: (inviteId: string) => Promise<void>;
  onDeleteInvite?: (inviteId: string) => Promise<void>;
  actionLoading?: { [key: string]: boolean };
  isLoading?: boolean;
  emptyMessage?: string;
  className?: string;
}

/**
 * Props for InviteDialog component
 */
export interface InviteDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onInvite: (email: string, role: string) => Promise<void>;
  roles: RoleDefinition[];
  isLoading?: boolean;
}

/**
 * Props for RoleSelector component
 */
export interface RoleSelectorProps {
  value: string;
  roles: RoleDefinition[];
  onChange: (role: string) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Props for AuditLogViewer component
 */
export interface AuditLogViewerProps {
  events: AuditEvent[];
  isLoading?: boolean;
  onLoadMore?: () => Promise<void>;
  hasMore?: boolean;
  emptyMessage?: string;
  className?: string;
}

/**
 * Action types for members and invites
 */
export type MemberAction =
  | { type: 'update-role'; memberId: string; role: string }
  | { type: 'remove'; memberId: string };

export type InviteAction =
  | { type: 'create'; email: string; role: string }
  | { type: 'resend'; inviteId: string }
  | { type: 'revoke'; inviteId: string };
