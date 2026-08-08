// A runnable tour of the whole machine lifecycle, using the real control plane
// against the in-memory repo. No database, no Stripe account, no network:
//
//   node demo/walkthrough.js   (or: npm run demo)
//
// It intakes a small fleet, takes a "payment", provisions a machine, fails a
// payment, suspends, recovers, cancels, wipes, and returns the machine to the
// pool — printing the board and the actions emitted at each step so you can
// literally watch a machine move through its states.

import { createMemoryRepo } from '../src/adapters/memory-repo.js';
import { makeMachine } from '../src/domain/entities.js';
import { applyEvent, startLease, applyStripeEvent } from '../src/control-plane/orchestrator.js';
import { MachineEvent } from '../src/domain/states.js';
import { fleetSummary, fillRate } from '../src/control-plane/inventory.js';

const repo = createMemoryRepo();

const line = (c = '─') => console.log(c.repeat(64));
const board = (title) => {
  line();
  console.log(`  ${title}`);
  console.log(`  fill rate: ${(fillRate(repo) * 100).toFixed(0)}%   ${JSON.stringify(fleetSummary(repo))}`);
  line('┄');
  for (const m of repo.all()) {
    const where = m.slot ? m.slot.padEnd(8) : '—'.padEnd(8);
    const who = m.tenantId ? `→ ${m.tenantId}` : '';
    console.log(`  ${m.serial.padEnd(9)} ${where} ${m.state.padEnd(13)} ${who}`);
  }
  console.log('');
};

const step = (label, result) => {
  if (!result.ok) {
    console.log(`  ✗ ${label}\n      error: ${result.error}\n`);
    return;
  }
  if (result.ignored) {
    console.log(`  · ${label}\n      ignored: ${result.reason}\n`);
    return;
  }
  const actions = result.actions?.length ? result.actions.join(', ') : '(none)';
  console.log(`  ✓ ${label}`);
  console.log(`      ${result.from} → ${result.to}`);
  console.log(`      actions: ${actions}\n`);
};

// 1. Intake three machines and image them into the pool.
for (const serial of ['FW-0312', 'FW-0318', 'FW-0327']) {
  repo.addMachine(makeMachine({ serial, cabinet: '3', slot: `R3-S${serial.slice(-2)}` }));
}
for (const m of repo.all()) applyEvent(repo, m.id, MachineEvent.IMAGED);
board('Fleet imaged — machines are AVAILABLE');

// 2. A customer checks out. Stripe metadata carries our tenant + tier.
const tenant = repo.createTenant({ email: 'ada@example.dev', name: 'Ada Dev' });
console.log(`  » ${tenant.name} <${tenant.email}> checks out a framework-desktop\n`);

step(
  'checkout.session.completed  → start lease + reserve a machine',
  startLease(repo, { tenantId: tenant.id, tier: 'framework-desktop', subscriptionId: 'sub_ada' })
);
board('One machine reserved and PROVISIONING');

// 3. The agent finishes preparing the box.
const leased = repo.all().find((m) => m.subscriptionId === 'sub_ada');
step('agent: models loaded, ready  → PROVISION_COMPLETE', applyEvent(repo, leased.id, MachineEvent.PROVISION_COMPLETE));

// 4. A payment fails, grace elapses, the machine is suspended.
step("invoice.payment_failed  → PAST_DUE (access still on, we're in grace)", applyStripeEvent(repo, 'sub_ada', 'invoice.payment_failed'));
step('timer: grace window elapsed  → SUSPENDED (access revoked)', applyEvent(repo, leased.id, MachineEvent.GRACE_ELAPSED));
board('Non-paying tenant suspended — data preserved, not wiped');

// 5. They fix their card: access is restored instantly, no re-provision.
step('invoice.payment_succeeded  → REACTIVATED (access restored)', applyStripeEvent(repo, 'sub_ada', 'invoice.payment_succeeded'));

// 6. Later they cancel for good: the machine is wiped and returns to the pool.
step('customer.subscription.deleted  → WIPING', applyStripeEvent(repo, 'sub_ada', 'customer.subscription.deleted'));
step('agent: wiped + re-imaged  → AVAILABLE (identity rotated, tenant forgotten)', applyEvent(repo, leased.id, MachineEvent.WIPE_COMPLETE));
board('Machine back in the pool, ready for the next tenant');

// The audit log is the paper trail behind every state change.
line();
console.log('  Audit log');
line('┄');
for (const e of repo.events()) {
  console.log(`  ${(e.machineId).padEnd(9)} ${e.event.padEnd(22)} ${e.from} → ${e.to}`);
}
line();
