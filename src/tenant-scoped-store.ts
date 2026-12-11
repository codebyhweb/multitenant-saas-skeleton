/**
 * Tenant-scoped repository.
 *
 * Every data access method takes the tenant id from the *context*, not from
 * the caller. There is deliberately no `findById(id)` that could return a
 * record belonging to another tenant.
 *
 * If a caller wants to look up by id, they must also be inside a tenant
 * context, and the lookup is filtered by tenant. That is the point.
 */

import { currentTenantId } from './tenant-context.js';

export interface BaseRecord {
  id: string;
  tenantId: string;
  createdAt: Date;
}

export interface Project extends BaseRecord {
  name: string;
  ownerUserId: string;
}

/**
 * Where real code would put SQL. The interface is written so that a
 * tenant-less query is not expressible: every method is tenant-scoped.
 */
export interface TenantScopedStore {
  all(): Promise<Project[]>;
  find(id: string): Promise<Project | undefined>;
  create(input: Omit<Project, 'id' | 'tenantId' | 'createdAt'>): Promise<Project>;
  count(): Promise<number>;
}

export class InMemoryTenantStore implements TenantScopedStore {
  private readonly rows: Project[] = [];

  async all(): Promise<Project[]> {
    const tenantId = currentTenantId();
    return this.rows.filter((r) => r.tenantId === tenantId);
  }

  async find(id: string): Promise<Project | undefined> {
    const tenantId = currentTenantId();
    return this.rows.find((r) => r.id === id && r.tenantId === tenantId);
  }

  async create(input: Omit<Project, 'id' | 'tenantId' | 'createdAt'>): Promise<Project> {
    const tenantId = currentTenantId();

    const project: Project = {
      ...input,
      id: crypto.randomUUID(),
      tenantId,
      createdAt: new Date(),
    };

    this.rows.push(project);
    return project;
  }

  async count(): Promise<number> {
    const tenantId = currentTenantId();
    return this.rows.filter((r) => r.tenantId === tenantId).length;
  }

  /**
   * Deliberately NOT tenant-scoped: bypasses isolation entirely.
   * Named so that any use is obvious in review, and only used by tests
   * to prove isolation holds.
   */
  async dangerouslyCountAllTenants(): Promise<number> {
    return this.rows.length;
  }
}
