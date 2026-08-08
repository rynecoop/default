# ADR-0001: Authentication provider for Phase 0

**Status:** Proposed (awaiting sign-off)
**Date:** 2026-08-08

## Context

We need user accounts, login, password reset, and MFA for the customer portal and
the internal ops console. The sovereign brand raises a fair question: shouldn't the
login layer also run on tribal infrastructure?

## Decision

Use **Clerk** (a hosted identity provider) for Phase 0, wrapped behind a thin
`IdentityProvider` interface in our code so the implementation can be swapped
without touching the rest of the app.

## Why

- **Auth is liability, not differentiation, early on.** Password storage, MFA,
  session management, and account-recovery flows are a large attack surface and a
  maintenance burden with no product upside while we are proving demand. Clerk
  gets accounts + MFA + SSO working in an afternoon.
- **The sovereignty story lives elsewhere.** What makes this offering sovereign is
  where the *machines*, the *access plane* (self-hosted Headscale), and the
  *customer data* live — on tribal trust land. Where the login form is hosted is
  not the crux, and no customer chooses us for that reason.
- **We keep a clean exit.** Everything auth-related goes through one interface
  (`identity.getUser`, `identity.requireSession`, …). When self-hosting the login
  layer becomes worth the operating cost, we implement the same interface against
  **Keycloak** or **Ory** and cut over with no changes to portal/console logic.

## Revisit when

- We take on a customer whose contract or governance policy requires the identity
  system itself to be self-hosted, **or**
- We reach a scale where Clerk's per-user pricing exceeds the cost of operating
  Keycloak, **or**
- We want SSO federation with a tribal or partner directory that is easier to run
  ourselves.

## Consequences

- Fastest path to a working, paid product.
- A small, deliberate dependency on a US SaaS vendor for the login layer only —
  documented, and isolated behind the `IdentityProvider` seam so it is reversible.
