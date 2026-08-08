// Domain vocabulary for the fleet control plane.
//
// This module is deliberately dependency-free and side-effect-free so it can be
// unit-tested and ported into the TypeScript apps (portal / ops console) later
// without dragging any infrastructure along. It is the single source of truth
// for what states a machine can be in, what events move it, and what real-world
// actions those moves imply.

/** The lifecycle states a physical machine can occupy. */
export const MachineState = Object.freeze({
  INTAKE: 'INTAKE',             // unboxed, registered, not yet imaged
  AVAILABLE: 'AVAILABLE',       // imaged and rentable, in the pool
  PROVISIONING: 'PROVISIONING', // reserved for a tenant, being prepared
  LEASED: 'LEASED',             // a paying tenant has access
  PAST_DUE: 'PAST_DUE',         // payment failed; still has access during grace
  SUSPENDED: 'SUSPENDED',       // access revoked; data preserved, not yet wiped
  WIPING: 'WIPING',             // being wiped + re-imaged between tenants
  RETIRED: 'RETIRED',           // end of life; leaves the pool
});

/**
 * Events that move a machine between states. Some come from Stripe (billing),
 * some from the on-machine agent (imaged, wiped), and some from timers (grace).
 */
export const MachineEvent = Object.freeze({
  IMAGED: 'IMAGED',                             // agent: base image applied
  LEASE_STARTED: 'LEASE_STARTED',               // billing: checkout paid
  PROVISION_COMPLETE: 'PROVISION_COMPLETE',     // agent: models loaded, ready
  PAYMENT_FAILED: 'PAYMENT_FAILED',             // billing: invoice failed
  PAYMENT_RECOVERED: 'PAYMENT_RECOVERED',       // billing: paid within grace
  GRACE_ELAPSED: 'GRACE_ELAPSED',               // timer: grace window expired
  REACTIVATED: 'REACTIVATED',                   // billing: paid after suspension
  SUBSCRIPTION_CANCELED: 'SUBSCRIPTION_CANCELED', // billing: true cancellation
  WIPE_COMPLETE: 'WIPE_COMPLETE',               // agent: wiped + re-imaged
  RETIRE: 'RETIRE',                             // ops: take out of service
});

/**
 * Side effects the orchestrator emits on a transition. The domain only *names*
 * these; adapters (email, overlay network, agent) actually perform them. This
 * keeps "decide" and "do" cleanly separated.
 */
export const Action = Object.freeze({
  RESERVE_OVERLAY_IDENTITY: 'reserve_overlay_identity',
  PULL_MODELS: 'pull_models',
  GRANT_ACCESS: 'grant_access',
  REVOKE_ACCESS: 'revoke_access',
  RESTORE_ACCESS: 'restore_access',
  SCHEDULE_WIPE: 'schedule_wipe',
  ROTATE_OVERLAY_IDENTITY: 'rotate_overlay_identity',
  RELEASE_TO_POOL: 'release_to_pool',
  EMAIL_MACHINE_READY: 'email_machine_ready',
  EMAIL_PAYMENT_FAILED: 'email_payment_failed',
  EMAIL_PAYMENT_RECOVERED: 'email_payment_recovered',
  EMAIL_SUSPENDED: 'email_suspended',
  EMAIL_RESTORED: 'email_restored',
});
