// The machine lifecycle state machine — the spine of the whole platform.
//
// Pure and total: given a state and an event it either returns the next state
// plus the actions that move implies, or an explicit rejection. Nothing here
// touches a database, Stripe, or the network. That is what makes it testable
// and what makes "cut off access on non-payment" the *same* mechanism as every
// other transition rather than a bolt-on.

import { MachineState as S, MachineEvent as E, Action as A } from './states.js';

/**
 * from-state -> event -> { to, actions }
 * If a (state, event) pair is absent, the transition is illegal.
 */
const TRANSITIONS = Object.freeze({
  [S.INTAKE]: {
    [E.IMAGED]: { to: S.AVAILABLE, actions: [] },
  },
  [S.AVAILABLE]: {
    [E.LEASE_STARTED]: { to: S.PROVISIONING, actions: [A.RESERVE_OVERLAY_IDENTITY] },
    [E.RETIRE]: { to: S.RETIRED, actions: [] },
  },
  [S.PROVISIONING]: {
    [E.PROVISION_COMPLETE]: {
      to: S.LEASED,
      actions: [A.PULL_MODELS, A.GRANT_ACCESS, A.EMAIL_MACHINE_READY],
    },
  },
  [S.LEASED]: {
    [E.PAYMENT_FAILED]: { to: S.PAST_DUE, actions: [A.EMAIL_PAYMENT_FAILED] },
    [E.SUBSCRIPTION_CANCELED]: { to: S.WIPING, actions: [A.REVOKE_ACCESS, A.SCHEDULE_WIPE] },
  },
  [S.PAST_DUE]: {
    [E.PAYMENT_RECOVERED]: { to: S.LEASED, actions: [A.EMAIL_PAYMENT_RECOVERED] },
    [E.GRACE_ELAPSED]: { to: S.SUSPENDED, actions: [A.REVOKE_ACCESS, A.EMAIL_SUSPENDED] },
    [E.SUBSCRIPTION_CANCELED]: { to: S.WIPING, actions: [A.REVOKE_ACCESS, A.SCHEDULE_WIPE] },
  },
  [S.SUSPENDED]: {
    [E.REACTIVATED]: { to: S.LEASED, actions: [A.RESTORE_ACCESS, A.EMAIL_RESTORED] },
    [E.SUBSCRIPTION_CANCELED]: { to: S.WIPING, actions: [A.SCHEDULE_WIPE] },
  },
  [S.WIPING]: {
    [E.WIPE_COMPLETE]: { to: S.AVAILABLE, actions: [A.ROTATE_OVERLAY_IDENTITY, A.RELEASE_TO_POOL] },
  },
  [S.RETIRED]: {},
});

/** @returns {boolean} whether `event` is legal from `state`. */
export function canTransition(state, event) {
  return Boolean(TRANSITIONS[state] && TRANSITIONS[state][event]);
}

/**
 * Compute the result of applying `event` to `state`.
 * @returns {{ok:true, from:string, to:string, event:string, actions:string[]}
 *          | {ok:false, error:string}}
 */
export function transition(state, event) {
  const row = TRANSITIONS[state];
  if (!row) return { ok: false, error: `unknown state: ${state}` };
  const next = row[event];
  if (!next) return { ok: false, error: `illegal transition: ${event} from ${state}` };
  return { ok: true, from: state, to: next.to, event, actions: [...next.actions] };
}

/** @returns {string[]} the events currently legal from `state`. */
export function allowedEvents(state) {
  return Object.keys(TRANSITIONS[state] ?? {});
}

export { TRANSITIONS };
