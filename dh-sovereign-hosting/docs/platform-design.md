# Sovereign AI Hosting — Platform Design

Companion to the *Sovereign AI Hosting* strategy brief. This is the machinery
underneath the strategy: the system that turns a rack of Framework Desktops into
a product a customer can buy, provision, reach, and pay for — and that lets a
non-technical teammate bring a new machine online in minutes.

A rendered, shareable version of this design is published as an artifact:
**https://claude.ai/code/artifact/bbc9bd43-816e-4513-bf8b-fb90a8546125**

---

## 1. One idea organizes the whole platform

Every machine is a small **state machine**, and its state is what everything else
reads from. A customer's Stripe subscription is the signal that **drives** those
states. Get this one loop right and provisioning, access, cut-off, and re-use all
fall out of it.

```
INTAKE → AVAILABLE → PROVISIONING → LEASED → PAST_DUE → SUSPENDED → WIPING → AVAILABLE → RETIRED
```

- **PAST_DUE → LEASED** — card fixed during grace: access restored, no wipe.
- **SUSPENDED → LEASED** — reactivated after suspension: access restored.
- Only a true cancellation sends a machine to **WIPING** and back to **AVAILABLE**.
- **RETIRED** — end of life; redeploys to the innovation center.

Because Stripe drives the state, "how does access get cut off when someone stops
paying?" is not a feature to build later — it is the same webhook that already
moves the machine between states. **One mechanism, not four.**

## 2. Architecture at a glance

- **What people touch (build):** customer portal; internal ops console.
- **The heart (build):** control plane — fleet inventory + state machine +
  orchestrator; the source of operational truth.
- **Rented services (buy):** Stripe (billing), identity/login, transactional
  email, HubSpot (CRM/marketing).
- **The physical fleet:** on-machine **agent** (build) on each box; per-tenant
  **overlay** (Headscale, buy/self-host); isolated VLAN air-gapped from DH's ISP
  and colo traffic.

## 3. What we build vs. what we rent

Don't build auth, billing, or email — commodity, and someone maintains them for
you. Do build the fleet inventory, the lifecycle, the ops console, and the
on-machine agent, because **nothing off the shelf models "one physical mini-PC,
one tenant, wiped between."** That is the IP.

| Capability | Decision | Choice |
| --- | --- | --- |
| Payments & subscriptions | buy | Stripe Billing |
| Accounts & login | buy | Clerk → self-host later (ADR-0001) |
| Transactional email | buy | Postmark / Resend |
| CRM, marketing, CAC | buy | HubSpot |
| Remote access & cut-off | buy | Headscale (self-hosted Tailscale) |
| Fleet inventory & state | **build** | control plane |
| Provisioning & orchestration | **build** | orchestrator + agent |
| Internal ops console | **build** | ops console |
| Customer dashboard | **build** | portal |

## 4. The four workflows

**4.1 Bringing a machine online (non-technical staff).** Unbox & power on →
machine registers itself and appears as `NEW` → scan QR, pick cabinet + slot from
a dropdown → automated burn-in + base image → one click to mark `AVAILABLE`.

**4.2 A customer signs up & gets access (self-serve).** Pick a tier & check out
(Stripe) → webhook reserves an `AVAILABLE` machine and moves it to `PROVISIONING`
→ agent loads chosen models, overlay access created for that tenant only →
"your machine is ready" email + portal → `LEASED`.

**4.3 The payment stops (automatic).** Card fails → `PAST_DUE` (access still on,
grace) → reminders → grace elapses → overlay ACL revoked, `SUSPENDED` (data
preserved) → pay → restored instantly; or cancel → workflow 4.4.

**4.4 A customer leaves; the box goes back to work.** Lease ends → `WIPING` →
disk wiped + golden image re-applied → overlay identity rotated → `AVAILABLE`
again (or a lower price tier if aging); at end of life → `RETIRED`.

## 5. How access actually works

- **Isolated, air-gapped network** — each rented machine on its own VLAN,
  separated from DH's ISP and colo traffic (the brief's legal/security posture).
- **Per-tenant overlay, not port-forwards** — each machine runs a Headscale node;
  a customer is granted access to *only their machine* via an ACL. Cut-off is a
  single revoke. Self-hosting keeps the access plane on tribal infrastructure.
- **A model catalog, loaded on demand** — customers pick models; the agent pulls
  them (Ollama / vLLM). A local weight mirror makes this near-zero bandwidth.
- **Cut-off is a revoke, not a scramble** — reversible instantly on payment,
  permanent (with wipe) on cancellation, fully auditable.

The **agent** is the hands of the control plane: register on arrival, heartbeat
health/power, pull models, enforce access state, wipe-and-reimage on command.

## 6. The internal console — built for non-technical hands

A status board plus guided wizards. Intake is a five-tap flow (scan, place,
confirm, watch progress, mark available) — no command line, no network config.
Status reads at a glance via color + plain-language chips. Dangerous actions
(wipe, repurpose) require confirmation and the right role; a `LEASED` machine
can't be wiped without an explicit release.

## 7. Where HubSpot fits — and where it doesn't

**HubSpot runs the funnel; the control plane runs the fleet.** HubSpot owns
leads, lifecycle, CAC, and nurture. The control plane owns which machine belongs
to which customer and its live state, provisioning, and entitlement (via Stripe).
A thin one-way sync keeps HubSpot informed (signup → contact/deal; subscription
events → lifecycle stage + retention plays). **HubSpot never gates access.**

## 8. The numbers the platform protects

Fill rate drives everything (per the brief). The platform minimizes idle time
between tenants and instruments: **fill rate** (leased ÷ deployable), **idle
days** between tenants, **churn**, **time-to-provision**, and **CAC** (from
HubSpot) — on one dashboard, because these decide whether to buy more machines.

Illustrative per-machine economics from the brief: ~$299/mo rent, ~$265/mo net
before CAC, ~12-month hardware payback at full utilization, 40–60 machines per
cabinet (~$15k/cabinet/month gross at the low end).

## 9. Build sequence — matched to "fake it until we make it"

- **Phase 0 — fake it, credibly.** Marketing site + Stripe Checkout live; control
  plane records real machines and states; provisioning is done by hand but the
  customer experience already looks finished. Goal: prove demand, learn the human
  time per machine.
- **Phase 1 — the console & the agent.** Intake wizard + status board; on-machine
  agent; automatic suspend/restore on Stripe webhooks; HubSpot sync.
- **Phase 2 — self-serve provisioning.** End-to-end automated provisioning and
  re-imaging; customer model catalog; fleet-wide KPI dashboard; hooks for
  DGX Spark / Mac Studio tiers.

## 10. Recommended stack

| Layer | Recommendation |
| --- | --- |
| Web apps (portal + console) | Next.js / React + TypeScript |
| Control plane / API | TypeScript or Python + PostgreSQL |
| Billing | Stripe Billing + webhooks |
| Auth | Clerk (Phase 0) → Ory / Keycloak self-host (ADR-0001) |
| Access overlay | Headscale (self-hosted Tailscale) |
| On-machine agent | Go or Python daemon |
| Model runtime | Ollama / vLLM + local weight mirror |
| Transactional email | Postmark or Resend |
| CRM / marketing | HubSpot (existing) |

All of it can run on infrastructure DH owns — itself part of the pitch.
