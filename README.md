# Multi-Tenant SaaS Skeleton

Tenant resolution, scoped data access, and membership checks — with tests that
prove **tenant A cannot read tenant B's data**.

## The problem

Multi-tenancy is easy to claim and easy to get wrong. The classic failure is a
single unscoped query: `SELECT * FROM projects WHERE id = ?` returns another
customer's row, and nobody notices until a support ticket says "I can see
someone else's data". At that point it is a breach notification, not a bug.

This skeleton makes the insecure version **hard to write**.

## The two guarantees

**1. Data access cannot be unscoped.**
`InMemoryTenantStore` reads the tenant from context. There is no `findById(id)`
that returns unfiltered rows. Calling `store.all()` outside a tenant context
throws instead of returning everything.

**2. Tenant resolution is not authorisation.**
Knowing the tenant slug (`acme.example.com`) does not grant access.
`MembershipStore.assertAtLeast()` verifies the authenticated user actually
belongs to that tenant with a sufficient role before any data is touched.

## Modules

| File | Responsibility |
|---|---|
| `tenant-context.ts` | `AsyncLocalStorage`-based tenant propagation, concurrency-safe |
| `tenant-resolver.ts` | Subdomain/header resolution + verification |
| `membership.ts` | Per-tenant roles (owner/admin/member) |
| `tenant-scoped-store.ts` | Data access that has no unscoped entry point |

## Run it

```bash
npm install
npm test
```

```
✔ 13 tests, 0 failures
```

## Usage

```ts
import {
  runWithTenant,
  MembershipStore,
  InMemoryTenantStore,
} from './dist/index.js';

const projects = new InMemoryTenantStore();
const memberships = new MembershipStore();

// Per request:
app.use(async (req, res, next) => {
  const tenant = await resolveTenantFromHost(req.headers.host, 'example.com', tenants);
  if (!tenant) return res.status(404).end();

  // Authorise BEFORE entering the tenant context.
  memberships.assertAtLeast(req.user.id, tenant.id, 'member');

  runWithTenant(tenant, () => next());
});

// Anywhere deeper in the call stack:
const rows = await projects.all(); // automatically scoped
```

## Design decisions worth defending

**`AsyncLocalStorage`, not a module-level variable.** Two requests for two
tenants can be in flight in the same process. A shared mutable field leaks one
tenant's context into the other's query — the test
`contexts do not leak between concurrent requests` exists to catch exactly that
regression if someone "simplifies" it later.

**`currentTenant()` throws.** A default of `null` or `""` would make unscoped
queries silently succeed. Failing loudly is the whole point.

**The store has no `findAllTenants()` for application code.** The one method
that crosses tenants is named `dangerouslyCountAllTenants()` so that any use
shows up in code review.

**Membership is checked before context is set.** Authorising inside the tenant
context is a trap: by then the code already believes it is inside the tenant.

## Licence

MIT
