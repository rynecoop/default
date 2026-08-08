// Stripe webhook entry point (framework-agnostic).
//
// This is the "front door" of the orchestrator: Stripe is the heartbeat that
// drives machine state. Wire it to one HTTPS route in Phase 0.
//
// SECURITY: in production you MUST verify the signature before trusting a
// payload — Stripe sends a `Stripe-Signature` header and you validate the raw
// request body with stripe.webhooks.constructEvent(rawBody, sig, endpointSecret).
// This module assumes it is handed an already-verified event object.

import { startLease, applyStripeEvent } from '../control-plane/orchestrator.js';

/**
 * @param {object} deps
 * @param {object} deps.repo
 * @param {(machine:object, actions:string[]) => void} [deps.execute]  runs the side effects
 * @param {() => string} [deps.now]  timestamp source (injected for testability)
 * @param {object} event  a verified Stripe event: { type, data: { object } }
 */
export function handleStripeWebhook({ repo, execute, now }, event) {
  const at = now ? now() : new Date().toISOString();
  const type = event?.type;

  let result;
  if (type === 'checkout.session.completed' || type === 'customer.subscription.created') {
    const ctx = extractLeaseContext(event);
    if (!ctx.tenantId || !ctx.tier || !ctx.subscriptionId) {
      return { ok: false, error: 'lease start requires tenantId, tier, and subscriptionId in metadata' };
    }
    result = startLease(repo, { ...ctx, at });
  } else {
    const subscriptionId = extractSubscriptionId(event);
    if (!subscriptionId) return { ok: true, ignored: true, reason: 'no subscription id on event' };
    result = applyStripeEvent(repo, subscriptionId, type, { at });
  }

  if (result.ok && !result.ignored && result.actions?.length && typeof execute === 'function') {
    execute(result.machine, result.actions);
  }
  return result;
}

// Checkout Sessions carry our own metadata (set when we create the session) plus
// the created subscription id. Tenants and tiers are our concepts, so we pass
// them through metadata rather than guessing.
function extractLeaseContext(event) {
  const obj = event?.data?.object ?? {};
  const meta = obj.metadata ?? {};
  return {
    tenantId: meta.tenantId ?? null,
    tier: meta.tier ?? null,
    subscriptionId: obj.subscription ?? obj.id ?? null,
  };
}

function extractSubscriptionId(event) {
  const obj = event?.data?.object ?? {};
  // invoice.* events reference the subscription; subscription.* events *are* it.
  return obj.subscription ?? (event?.type?.startsWith('customer.subscription') ? obj.id : null);
}
