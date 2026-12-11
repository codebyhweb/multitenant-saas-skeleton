/**
 * The tests that justify this project's existence.
 *
 * Anyone can write "multi-tenant". These tests prove that tenant A cannot
 * read, write, or enumerate tenant B's data — which is the only claim that
 * matters to a buyer.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  runWithTenant,
  currentTenant,
  TenantContextError,
} from '../dist/tenant-context.js';
import type { Tenant } from '../dist/tenant-context.js';
import {
  slugFromHost,
  InMemoryTenantRepository,
  resolveTenantFromHost,
} from '../dist/tenant-resolver.js';
import { MembershipStore, NotAMemberError } from '../dist/membership.js';
import { InMemoryTenantStore } from '../dist/tenant-scoped-store.js';

const acme: Tenant = { id: 't_acme', slug: 'acme', name: 'Acme Ltd', plan: 'pro' };
const globex: Tenant = { id: 't_globex', slug: 'globex', name: 'Globex', plan: 'free' };

describe('tenant context', () => {
  test('throws when no tenant is in context', () => {
    assert.throws(() => currentTenant(), TenantContextError);
  });

  test('provides the tenant inside the context', () => {
    runWithTenant(acme, () => {
      assert.equal(currentTenant().id, 't_acme');
    });
  });

  test('contexts do not leak between concurrent requests', async () => {
    const results: string[] = [];

    const request = (tenant: Tenant, delayMs: number) =>
      runWithTenant(tenant, async () => {
        await new Promise((r) => setTimeout(r, delayMs));
        results.push(currentTenant().id);
      });

    // Interleave: acme starts first but finishes last.
    await Promise.all([request(acme, 30), request(globex, 5)]);

    assert.equal(results.length, 2);
    assert.ok(results.includes('t_acme'));
    assert.ok(results.includes('t_globex'));
  });
});

describe('tenant resolution', () => {
  test('extracts the subdomain', () => {
    assert.equal(slugFromHost('acme.example.com', 'example.com'), 'acme');
    assert.equal(slugFromHost('ACME.example.com:3000', 'example.com'), 'acme');
  });

  test('returns null on the apex domain', () => {
    assert.equal(slugFromHost('example.com', 'example.com'), null);
  });

  test('returns null for an unrelated host', () => {
    assert.equal(slugFromHost('evil.com', 'example.com'), null);
  });

  test('resolves from the repository', async () => {
    const repo = new InMemoryTenantRepository();
    repo.add(acme);
    repo.add(globex);

    const found = await resolveTenantFromHost('globex.example.com', 'example.com', repo);
    assert.equal(found?.id, 't_globex');

    const missing = await resolveTenantFromHost('unknown.example.com', 'example.com', repo);
    assert.equal(missing, undefined);
  });
});

describe('membership', () => {
  test('rejects a non-member', () => {
    const store = new MembershipStore();
    assert.throws(() => store.assertAtLeast('u_1', 't_acme', 'member'), NotAMemberError);
  });

  test('rejects a member below the required role', () => {
    const store = new MembershipStore();
    store.add({ userId: 'u_1', tenantId: 't_acme', role: 'member' });

    assert.throws(() => store.assertAtLeast('u_1', 't_acme', 'admin'), NotAMemberError);
    assert.doesNotThrow(() => store.assertAtLeast('u_1', 't_acme', 'member'));
  });
});

describe('data isolation', () => {
  test('a tenant only sees its own records', async () => {
    const store = new InMemoryTenantStore();

    await runWithTenant(acme, async () => {
      await store.create({ name: 'Acme Website', ownerUserId: 'u_1' });
      await store.create({ name: 'Acme App', ownerUserId: 'u_1' });
    });

    await runWithTenant(globex, async () => {
      await store.create({ name: 'Globex Internal', ownerUserId: 'u_2' });
    });

    const acmeProjects = await runWithTenant(acme, () => store.all());
    const globexProjects = await runWithTenant(globex, () => store.all());

    assert.equal(acmeProjects.length, 2);
    assert.equal(globexProjects.length, 1);
    assert.ok(acmeProjects.every((p) => p.tenantId === 't_acme'));
    assert.ok(globexProjects.every((p) => p.tenantId === 't_globex'));

    // And the store really does hold both tenants' rows.
    assert.equal(await store.dangerouslyCountAllTenants(), 3);
  });

  test('a tenant cannot fetch another tenant record by id', async () => {
    const store = new InMemoryTenantStore();

    const acmeProject = await runWithTenant(acme, () =>
      store.create({ name: 'Secret Acme Project', ownerUserId: 'u_1' }),
    );

    const stolen = await runWithTenant(globex, () => store.find(acmeProject.id));

    assert.equal(stolen, undefined, 'tenant B must not retrieve tenant A data by id');
  });

  test('counts are per tenant', async () => {
    const store = new InMemoryTenantStore();

    await runWithTenant(acme, async () => {
      await store.create({ name: 'a', ownerUserId: 'u' });
      await store.create({ name: 'b', ownerUserId: 'u' });
      await store.create({ name: 'c', ownerUserId: 'u' });
    });

    assert.equal(await runWithTenant(acme, () => store.count()), 3);
    assert.equal(await runWithTenant(globex, () => store.count()), 0);
  });

  test('querying outside a tenant context throws rather than returning everything', async () => {
    const store = new InMemoryTenantStore();

    await assert.rejects(() => store.all(), TenantContextError);
    await assert.rejects(() => store.count(), TenantContextError);
  });
});
