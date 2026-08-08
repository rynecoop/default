// The orchestrator: it turns events into (a) a persisted state change and
// (b) a list of actions for the adapters to carry out. It is the only place the
// state machine, the repository, and the billing translation meet — and it stays
// thin because each of those does its own job.

import { transition } from '../domain/lifecycle.js';
import { MachineState, MachineEvent } from '../domain/states.js';
import { toMachineEvent } from '../domain/stripe-events.js';
import { reserveAvailableMachine } from './inventory.js';

/**
 * Apply a domain event to a machine: validate the transition, persist the new
 * state, append to the audit log, and return the actions the move implies.
 *
 * @param {object} repo
 * @param {string} machineId
 * @param {string} event      a MachineEvent
 * @param {{patch?:object, at?:string}} [ctx]
 * @returns {{ok:true, machine:object, from:string, to:string, actions:string[]}
 *          | {ok:false, error:string}}
 */
export function applyEvent(repo, machineId, event, ctx = {}) {
  const machine = repo.get(machineId);
  if (!machine) return { ok: false, error: `no machine ${machineId}` };

  const t = transition(machine.state, event);
  if (!t.ok) return t;

  // Returning to the pool means the machine keeps no memory of the prior tenant —
  // the "wiped between tenants" promise, enforced in the data model too.
  const cleared =
    t.to === MachineState.AVAILABLE
      ? { tenantId: null, leaseId: null, subscriptionId: null }
      : {};

  const updated = { ...machine, state: t.to, ...cleared, ...(ctx.patch ?? {}) };
  repo.save(updated);
  repo.appendEvent({ machineId, from: t.from, to: t.to, event, at: ctx.at ?? null });

  return { ok: true, machine: updated, from: t.from, to: t.to, event, actions: t.actions };
}

/**
 * Start a lease: reserve an available machine in the requested tier, bind the
 * tenant + Stripe subscription to it, and move it to PROVISIONING. This is the
 * checkout-to-inventory flow the Phase 0 spine exists to prove.
 *
 * @param {object} repo
 * @param {{tenantId:string, tier:string, subscriptionId:string, at?:string}} p
 */
export function startLease(repo, { tenantId, tier, subscriptionId, at = null }) {
  const picked = reserveAvailableMachine(repo, tier);
  if (!picked.ok) return picked;

  const lease = repo.createLease({ tenantId, machineId: picked.machine.id, subscriptionId, tier });

  return applyEvent(repo, picked.machine.id, MachineEvent.LEASE_STARTED, {
    at,
    patch: { tenantId, leaseId: lease.id, subscriptionId },
  });
}

/**
 * Apply a Stripe billing event to whichever machine carries that subscription.
 * Used for the ongoing lifecycle (payment failed / recovered / canceled). Lease
 * *start* is handled by startLease, because at that moment no machine is bound to
 * the subscription yet.
 *
 * @returns transition result, or {ok:true, ignored:true, reason} when the Stripe
 *          event doesn't apply to the machine's current state.
 */
export function applyStripeEvent(repo, subscriptionId, stripeType, ctx = {}) {
  const machine = repo.findBySubscription(subscriptionId);
  if (!machine) return { ok: false, error: `no machine for subscription ${subscriptionId}` };

  const event = toMachineEvent(stripeType, machine.state);
  if (!event) {
    return { ok: true, ignored: true, reason: `stripe "${stripeType}" not relevant in ${machine.state}` };
  }
  return applyEvent(repo, machine.id, event, ctx);
}
