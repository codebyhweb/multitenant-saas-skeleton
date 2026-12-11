/**
 * Tenant context.
 *
 * The single most important rule in a multi-tenant application: every query
 * must be scoped to a tenant, and the tenant must come from an authenticated
 * source, never from client input.
 *
 * This module uses AsyncLocalStorage so the tenant is available anywhere in
 * the async call chain without threading it through every function signature —
 * and, critically, without a module-level variable that would leak between
 * concurrent requests.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  plan: string;
}

export class TenantContextError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TenantContextError';
  }
}

const storage = new AsyncLocalStorage<Tenant>();

/**
 * Runs `fn` with `tenant` as the active tenant.
 *
 * Concurrency safety is the reason this is an AsyncLocalStorage and not a
 * class field: two requests for two different tenants can be in flight in the
 * same process, and a shared mutable field would hand one tenant's data to
 * the other.
 */
export function runWithTenant<T>(tenant: Tenant, fn: () => T): T {
  return storage.run(tenant, fn);
}

/**
 * Returns the active tenant, or throws.
 *
 * Throwing is deliberate. A silent "no tenant" default would return unscoped
 * data, which is the exact failure this whole module exists to prevent.
 */
export function currentTenant(): Tenant {
  const tenant = storage.getStore();

  if (!tenant) {
    throw new TenantContextError(
      'No tenant in context. Wrap the request in runWithTenant(), or you risk an unscoped query.',
    );
  }

  return tenant;
}

export function currentTenantId(): string {
  return currentTenant().id;
}

/** Non-throwing variant for optional checks. */
export function maybeTenant(): Tenant | undefined {
  return storage.getStore();
}
