/**
 * Membership and authorization.
 *
 * Resolving a tenant is not the same as being allowed inside it. A user
 * belongs to zero or more tenants with a role in each. Every request that
 * names a tenant must check membership before touching data.
 *
 * This is the second half of the isolation guarantee: the first half stops
 * queries from crossing tenants, this half stops users from switching to a
 * tenant they do not belong to.
 */

import type { Tenant } from './tenant-context.js';

export type MemberRole = 'owner' | 'admin' | 'member';

export interface Membership {
  userId: string;
  tenantId: string;
  role: MemberRole;
}

export class NotAMemberError extends Error {
  constructor(userId: string, tenantId: string) {
    super(`User ${userId} is not a member of tenant ${tenantId}`);
    this.name = 'NotAMemberError';
  }
}

const RANK: Record<MemberRole, number> = { member: 1, admin: 2, owner: 3 };

export class MembershipStore {
  private readonly memberships: Membership[] = [];

  add(membership: Membership): void {
    this.memberships.push(membership);
  }

  find(userId: string, tenantId: string): Membership | undefined {
    return this.memberships.find((m) => m.userId === userId && m.tenantId === tenantId);
  }

  forUser(userId: string): Membership[] {
    return this.memberships.filter((m) => m.userId === userId);
  }

  tenantsForUser(userId: string, tenants: readonly Tenant[]): Tenant[] {
    const ids = new Set(this.forUser(userId).map((m) => m.tenantId));
    return tenants.filter((t) => ids.has(t.id));
  }

  /** Throws unless the user is a member with at least `minimum` role. */
  assertAtLeast(userId: string, tenantId: string, minimum: MemberRole): Membership {
    const membership = this.find(userId, tenantId);

    if (!membership) {
      throw new NotAMemberError(userId, tenantId);
    }

    if (RANK[membership.role] < RANK[minimum]) {
      throw new NotAMemberError(userId, tenantId);
    }

    return membership;
  }
}
