// Translate Stripe webhook events into domain lifecycle events.
//
// The same Stripe event can mean different things depending on where the machine
// currently is (a successful payment is a no-op on a healthy lease, a *recovery*
// on a past-due one, and a *reactivation* on a suspended one). So translation is
// a function of both the Stripe event type and the machine's current state.

import { MachineState as S, MachineEvent as E } from './states.js';

/**
 * @param {string} stripeType  e.g. 'invoice.payment_failed'
 * @param {string} currentState a MachineState value
 * @returns {string|null} a MachineEvent, or null if the event is irrelevant here
 */
export function toMachineEvent(stripeType, currentState) {
  switch (stripeType) {
    // A new subscription starts a lease — but only against a machine that is
    // still in the pool. (The lease-start path reserves a fresh machine; see
    // orchestrator.startLease. This mapping guards the state precondition.)
    case 'checkout.session.completed':
    case 'customer.subscription.created':
      return currentState === S.AVAILABLE ? E.LEASE_STARTED : null;

    case 'invoice.payment_failed':
      return currentState === S.LEASED ? E.PAYMENT_FAILED : null;

    case 'invoice.payment_succeeded':
      if (currentState === S.PAST_DUE) return E.PAYMENT_RECOVERED;
      if (currentState === S.SUSPENDED) return E.REACTIVATED;
      return null; // routine renewal on a healthy lease — nothing to do

    case 'customer.subscription.deleted':
      return [S.LEASED, S.PAST_DUE, S.SUSPENDED].includes(currentState)
        ? E.SUBSCRIPTION_CANCELED
        : null;

    default:
      return null;
  }
}
