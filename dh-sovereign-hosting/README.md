# DH Sovereign AI Hosting — control plane

The operating system for a fleet of single-tenant AI machines. This repo is the
software that turns a rack of Framework Desktops into a product a customer can
**buy, provision, reach, and pay for** — and that lets a non-technical teammate
bring a new machine online in minutes.

It is the companion build to the *Sovereign AI Hosting* strategy brief. For the
full platform design — architecture, workflows, build-vs-buy, and the phased plan
— see [`docs/platform-design.md`](docs/platform-design.md).

> **Status: Phase 0 spine.** What's here is the **core of the system**: the
> machine lifecycle state machine and the Stripe-checkout-to-inventory flow, with
> an in-memory backing so it runs with zero setup. The web apps (portal, ops
> console) and the live integrations come next — see [Roadmap](#roadmap).

---

## The one idea

Every machine is a small **state machine**, and a customer's **Stripe
subscription drives the transitions**:

```
INTAKE → AVAILABLE → PROVISIONING → LEASED → PAST_DUE → SUSPENDED → WIPING → AVAILABLE
                                       ↑__________|            (recover)      (re-imaged,
                                       (reactivate)                            tenant forgotten)
```

Get this loop right and provisioning, access, cut-off, and re-use stop being four
separate problems — they're one mechanism. "Cut off access when someone stops
paying" is the *same* code path that moves a machine between any two states.

## Run it

No database, no Stripe account, no build step. Just Node ≥ 18.

```bash
npm run demo    # watch one machine move through its entire lifecycle
npm test        # 23 unit tests over the state machine + control plane
```

`npm run demo` intakes a small fleet, takes a payment, provisions a machine,
fails a payment, suspends, recovers, cancels, wipes, and returns the machine to
the pool — printing the board and the emitted actions at every step.

## How it's organized

```
src/
  domain/            # pure, dependency-free — the portable core
    states.js        #   states, events, and the actions transitions emit
    lifecycle.js     #   the state machine: transition(state, event) -> {to, actions}
    stripe-events.js #   translate Stripe webhooks -> domain events (state-aware)
    entities.js      #   Machine / Tenant / Lease shapes + validation
  control-plane/
    inventory.js     #   which machine a lease lands on; fleet KPIs (fill rate)
    orchestrator.js  #   events -> persisted state change + actions to perform
  adapters/
    repo.js          #   the Repository contract the control plane depends on
    memory-repo.js   #   in-memory implementation (demo + tests)
  http/
    stripe-webhook.js#   the webhook front door (framework-agnostic)
db/
  schema.sql         # Postgres backing for the same shapes (production)
demo/walkthrough.js  # the runnable lifecycle tour
test/                # node --test unit tests
docs/                # platform design + architecture decision records
```

### Design rules this repo follows

- **The domain core is pure and has zero dependencies.** No database, no Stripe,
  no framework in `src/domain`. That's what makes it testable in milliseconds and
  portable into the TypeScript apps later.
- **Decide, then do.** The state machine only *names* the side effects a
  transition implies (`revoke_access`, `pull_models`, `email_suspended`).
  Adapters actually perform them. Swapping email or overlay providers touches one
  adapter, not the core.
- **The repository is an interface.** The control plane talks to `repo.js`, not to
  Postgres. The same orchestrator runs against the in-memory repo (here) and
  Postgres (production) unchanged.

## Build vs. buy (the short version)

| Rent (commodity) | Build (our IP) |
| --- | --- |
| Stripe — billing & dunning | Fleet inventory + lifecycle (this repo) |
| Clerk — accounts/login ([ADR-0001](docs/adr-0001-auth.md)) | Orchestrator + on-machine agent |
| Postmark/Resend — transactional email | Internal ops console |
| HubSpot — CRM, marketing, CAC | Customer portal |
| Headscale — per-tenant access overlay | Isolated fleet network |

HubSpot runs the **funnel**; this control plane runs the **fleet**. HubSpot never
gates machine access — only Stripe + the control plane do.

## Roadmap

- **Phase 0 (this) — the spine.** Lifecycle + checkout-to-inventory, in-memory.
  Next: Postgres repo (`db/schema.sql` is ready), a real Stripe Checkout session,
  and the webhook route.
- **Phase 1 — console & agent.** The intake wizard + fleet status board for
  non-technical staff; the on-machine agent (register / heartbeat / pull-models /
  wipe); automatic suspend/restore on Stripe events; HubSpot sync.
- **Phase 2 — self-serve.** End-to-end automated provisioning and re-imaging, a
  customer model catalog, and the fill-rate / churn / CAC dashboard. Platform
  hooks for DGX Spark / Mac Studio tiers.

## Note on where this lives

This project was scaffolded on a feature branch in `rynecoop/default` because the
session couldn't create a new repository (GitHub permissions). It is fully
self-contained under this directory and designed to move: to lift it into its own
`dh-sovereign-hosting` repo, `git subtree split` (or just copy this folder into a
fresh repo) — nothing here depends on anything else in `rynecoop/default`.
