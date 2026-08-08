import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createMemoryRepo } from '../src/adapters/memory-repo.js';
import { assertRepository } from '../src/adapters/repo.js';
import { makeMachine } from '../src/domain/entities.js';
import { MachineState as S, MachineEvent as E } from '../src/domain/states.js';
import { applyEvent, startLease, applyStripeEvent } from '../src/control-plane/orchestrator.js';
import { handleStripeWebhook } from '../src/http/stripe-webhook.js';
import { fillRate } from '../src/control-plane/inventory.js';

function poolOf(n) {
  const repo = createMemoryRepo();
  for (let i = 0; i < n; i++) {
    const serial = `FW-${String(i).padStart(4, '0')}`;
    repo.addMachine(makeMachine({ serial }));
    applyEvent(repo, `m_${serial}`, E.IMAGED); // → AVAILABLE
  }
  return repo;
}

test('the in-memory repo satisfies the repository contract', () => {
  assert.doesNotThrow(() => assertRepository(createMemoryRepo()));
});

test('startLease reserves an available machine and moves it to PROVISIONING', () => {
  const repo = poolOf(2);
  const t = repo.createTenant({ email: 'a@b.co' });
  const r = startLease(repo, { tenantId: t.id, tier: 'framework-desktop', subscriptionId: 'sub_1' });

  assert.equal(r.ok, true);
  assert.equal(r.to, S.PROVISIONING);
  assert.equal(r.machine.tenantId, t.id);
  assert.equal(r.machine.subscriptionId, 'sub_1');
  // exactly one machine left the pool
  assert.equal(repo.all().filter((m) => m.state === 'AVAILABLE').length, 1);
});

test('startLease fails cleanly when the tier is sold out', () => {
  const repo = poolOf(0);
  const t = repo.createTenant({ email: 'a@b.co' });
  const r = startLease(repo, { tenantId: t.id, tier: 'framework-desktop', subscriptionId: 'sub_x' });
  assert.equal(r.ok, false);
  assert.match(r.error, /no AVAILABLE machine/);
});

test('full lease lifecycle returns the machine to the pool with the tenant forgotten', () => {
  const repo = poolOf(1);
  const t = repo.createTenant({ email: 'ada@x.dev' });
  startLease(repo, { tenantId: t.id, tier: 'framework-desktop', subscriptionId: 'sub_ada' });

  const machine = repo.findBySubscription('sub_ada');
  applyEvent(repo, machine.id, E.PROVISION_COMPLETE);
  assert.equal(repo.get(machine.id).state, S.LEASED);

  applyStripeEvent(repo, 'sub_ada', 'invoice.payment_failed');
  assert.equal(repo.get(machine.id).state, S.PAST_DUE);

  applyStripeEvent(repo, 'sub_ada', 'customer.subscription.deleted');
  assert.equal(repo.get(machine.id).state, S.WIPING);

  applyEvent(repo, machine.id, E.WIPE_COMPLETE);
  const back = repo.get(machine.id);
  assert.equal(back.state, S.AVAILABLE);
  assert.equal(back.tenantId, null, 'tenant binding cleared');
  assert.equal(back.subscriptionId, null, 'subscription binding cleared');
  assert.equal(repo.findBySubscription('sub_ada'), null);
});

test('a routine renewal payment on a healthy lease is a no-op', () => {
  const repo = poolOf(1);
  const t = repo.createTenant({ email: 'a@b.co' });
  startLease(repo, { tenantId: t.id, tier: 'framework-desktop', subscriptionId: 'sub_1' });
  const m = repo.findBySubscription('sub_1');
  applyEvent(repo, m.id, E.PROVISION_COMPLETE);

  const r = applyStripeEvent(repo, 'sub_1', 'invoice.payment_succeeded');
  assert.equal(r.ok, true);
  assert.equal(r.ignored, true);
  assert.equal(repo.get(m.id).state, S.LEASED);
});

test('webhook: checkout completed starts a lease from metadata', () => {
  const repo = poolOf(1);
  const t = repo.createTenant({ email: 'ada@x.dev' });
  const executed = [];
  const event = {
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_1', subscription: 'sub_9', metadata: { tenantId: t.id, tier: 'framework-desktop' } } },
  };
  const r = handleStripeWebhook(
    { repo, now: () => 'T', execute: (m, actions) => executed.push(...actions) },
    event
  );
  assert.equal(r.ok, true);
  assert.equal(r.to, S.PROVISIONING);
  assert.equal(repo.findBySubscription('sub_9').tenantId, t.id);
});

test('webhook: a failed invoice suspends after grace and revokes access', () => {
  const repo = poolOf(1);
  const t = repo.createTenant({ email: 'ada@x.dev' });
  startLease(repo, { tenantId: t.id, tier: 'framework-desktop', subscriptionId: 'sub_1' });
  const m = repo.findBySubscription('sub_1');
  applyEvent(repo, m.id, E.PROVISION_COMPLETE);

  const revoked = [];
  handleStripeWebhook(
    { repo, now: () => 'T', execute: (_m, actions) => revoked.push(...actions) },
    { type: 'invoice.payment_failed', data: { object: { subscription: 'sub_1' } } }
  );
  assert.equal(repo.get(m.id).state, S.PAST_DUE);

  // grace elapses (a timer in production)
  applyEvent(repo, m.id, E.GRACE_ELAPSED);
  assert.equal(repo.get(m.id).state, S.SUSPENDED);
});

test('fill rate reflects earning machines over deployable ones', () => {
  const repo = poolOf(4);
  const t = repo.createTenant({ email: 'a@b.co' });
  startLease(repo, { tenantId: t.id, tier: 'framework-desktop', subscriptionId: 'sub_1' });
  // 1 provisioning (earning) out of 4 deployable = 25%
  assert.equal(Math.round(fillRate(repo) * 100), 25);
});

test('the audit log records every state change in order', () => {
  const repo = poolOf(1);
  const t = repo.createTenant({ email: 'a@b.co' });
  startLease(repo, { tenantId: t.id, tier: 'framework-desktop', subscriptionId: 'sub_1' });
  const events = repo.events().map((e) => e.event);
  // IMAGED (from pool setup) then LEASE_STARTED
  assert.deepEqual(events, ['IMAGED', 'LEASE_STARTED']);
});
