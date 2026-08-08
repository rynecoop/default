// In-memory Repository implementation. Zero dependencies, so the demo and the
// unit tests run with a bare `node` — no database, no Docker, no build step.
// It implements the same contract (adapters/repo.js) that the Postgres repo will,
// so the control plane cannot tell them apart.

const copy = (o) => (o ? { ...o } : o);

export function createMemoryRepo() {
  /** @type {Map<string, object>} */
  const machines = new Map();
  const tenants = new Map();
  const leases = new Map();
  const log = [];
  let seq = 0;
  const nextId = (prefix) => `${prefix}_${++seq}`;

  return {
    addMachine(machine) {
      if (machines.has(machine.id)) throw new Error(`duplicate machine id: ${machine.id}`);
      machines.set(machine.id, { ...machine });
      return copy(machine);
    },

    get(id) {
      return copy(machines.get(id) ?? null);
    },

    save(machine) {
      if (!machines.has(machine.id)) throw new Error(`unknown machine id: ${machine.id}`);
      machines.set(machine.id, { ...machine });
      return copy(machine);
    },

    all() {
      return [...machines.values()].map(copy);
    },

    // "Oldest first" so the pool drains evenly; insertion order in a Map is stable.
    findAvailableByTier(tier) {
      for (const m of machines.values()) {
        if (m.state === 'AVAILABLE' && m.tier === tier) return copy(m);
      }
      return null;
    },

    findBySubscription(subscriptionId) {
      if (!subscriptionId) return null;
      for (const m of machines.values()) {
        if (m.subscriptionId === subscriptionId) return copy(m);
      }
      return null;
    },

    createTenant(tenant) {
      const rec = { id: tenant.id ?? nextId('t'), ...tenant };
      tenants.set(rec.id, rec);
      return copy(rec);
    },

    createLease(lease) {
      const rec = { id: lease.id ?? nextId('l'), ...lease };
      leases.set(rec.id, rec);
      return copy(rec);
    },

    appendEvent(record) {
      log.push({ ...record });
    },

    events() {
      return log.map(copy);
    },
  };
}
