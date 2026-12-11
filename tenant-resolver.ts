/**
 * Tenant resolution.
 *
 * Two supported strategies, both requiring the tenant to be verified,
 * not merely claimed:
 *
 *   - subdomain: acme.example.com -> slug "acme" (then looked up)
 *   - header:    X-Tenant-Id: <id> (then looked up AND checked against the user)
 *
 * A tenant id supplied by the client is a *hint*, never an authorisation.
 * The resolved tenant must then be checked against the authenticated user's
 * membership before any data is returned.
 */

import type { Tenant } from './tenant-context.js';

export interface TenantRepository {
  findById(id: string): Promise<Tenant | undefined>;
  findBySlug(slug: string): Promise<Tenant | undefined>;
}

export class InMemoryTenantRepository implements TenantRepository {
  private readonly byId = new Map<string, Tenant>();
  private readonly bySlug = new Map<string, Tenant>();

  add(tenant: Tenant): void {
    this.byId.set(tenant.id, tenant);
    this.bySlug.set(tenant.slug, tenant);
  }

  async findById(id: string): Promise<Tenant | undefined> {
    return this.byId.get(id);
  }

  async findBySlug(slug: string): Promise<Tenant | undefined> {
    return this.bySlug.get(slug);
  }
}

export class UnknownTenantError extends Error {
  constructor(public readonly hint: string) {
    super(`Unknown tenant: ${hint}`);
    this.name = 'UnknownTenantError';
  }
}

/** Extracts the tenant slug from a Host header: "acme.example.com" -> "acme". */
export function slugFromHost(host: string, baseDomain: string): string | null {
  const normalisedHost = host.split(':')[0]?.toLowerCase() ?? '';

  if (normalisedHost === baseDomain.toLowerCase()) {
    return null; // apex domain, no tenant
  }

  if (!normalisedHost.endsWith(`.${baseDomain.toLowerCase()}`)) {
    return null;
  }

  const slug = normalisedHost.slice(0, -(baseDomain.length + 1));
  return slug.length > 0 ? slug : null;
}

export async function resolveTenantFromHost(
  host: string,
  baseDomain: string,
  repo: TenantRepository,
): Promise<Tenant | undefined> {
  const slug = slugFromHost(host, baseDomain);

  if (slug === null) {
    return undefined;
  }

  return repo.findBySlug(slug);
}
