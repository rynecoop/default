// The Repository interface the control plane depends on.
//
// This is a contract, not an implementation. The control plane never talks to a
// database directly — it talks to something shaped like this. That lets the same
// orchestrator run against the in-memory repo (tests, demo) and Postgres
// (production) with no changes. See memory-repo.js for a reference implementation
// and db/schema.sql for the Postgres backing.
//
// A repository MUST provide:
//
//   addMachine(machine)            -> Machine        persist a new machine
//   get(machineId)                 -> Machine|null   fetch one machine (a copy)
//   save(machine)                  -> Machine        persist an updated machine
//   all()                          -> Machine[]      the whole fleet (copies)
//   findAvailableByTier(tier)      -> Machine|null   oldest AVAILABLE machine in a tier
//   findBySubscription(subId)      -> Machine|null   machine bound to a Stripe sub
//   createTenant(tenant)           -> Tenant         persist a tenant, assign id
//   createLease(lease)             -> Lease          persist a lease, assign id
//   appendEvent(transitionRecord)  -> void           audit log of state changes
//   events()                       -> object[]       the audit log (copies)
//
// Keeping this list short is intentional: the surface the control plane needs is
// small, which is what makes swapping the backing store cheap.

export const REPOSITORY_METHODS = Object.freeze([
  'addMachine',
  'get',
  'save',
  'all',
  'findAvailableByTier',
  'findBySubscription',
  'createTenant',
  'createLease',
  'appendEvent',
  'events',
]);

/** Throws if `repo` is missing any required method. Handy in wiring/bootstrap. */
export function assertRepository(repo) {
  const missing = REPOSITORY_METHODS.filter((m) => typeof repo?.[m] !== 'function');
  if (missing.length) {
    throw new Error(`repository is missing methods: ${missing.join(', ')}`);
  }
  return repo;
}
