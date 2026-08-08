import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MachineState as S, MachineEvent as E, Action as A } from '../src/domain/states.js';
import { transition, canTransition, allowedEvents } from '../src/domain/lifecycle.js';
import { toMachineEvent } from '../src/domain/stripe-events.js';

test('happy path: intake → available → provisioning → leased', () => {
  assert.equal(transition(S.INTAKE, E.IMAGED).to, S.AVAILABLE);
  assert.equal(transition(S.AVAILABLE, E.LEASE_STARTED).to, S.PROVISIONING);
  const leased = transition(S.PROVISIONING, E.PROVISION_COMPLETE);
  assert.equal(leased.to, S.LEASED);
  assert.deepEqual(leased.actions, [A.PULL_MODELS, A.GRANT_ACCESS, A.EMAIL_MACHINE_READY]);
});

test('non-payment path: leased → past_due → suspended → wiping → available', () => {
  assert.equal(transition(S.LEASED, E.PAYMENT_FAILED).to, S.PAST_DUE);
  const suspended = transition(S.PAST_DUE, E.GRACE_ELAPSED);
  assert.equal(suspended.to, S.SUSPENDED);
  assert.ok(suspended.actions.includes(A.REVOKE_ACCESS));
  assert.equal(transition(S.SUSPENDED, E.SUBSCRIPTION_CANCELED).to, S.WIPING);
  const pooled = transition(S.WIPING, E.WIPE_COMPLETE);
  assert.equal(pooled.to, S.AVAILABLE);
  assert.ok(pooled.actions.includes(A.ROTATE_OVERLAY_IDENTITY));
});

test('recovery within grace restores the lease without a wipe', () => {
  const r = transition(S.PAST_DUE, E.PAYMENT_RECOVERED);
  assert.equal(r.to, S.LEASED);
});

test('reactivation after suspension restores access', () => {
  const r = transition(S.SUSPENDED, E.REACTIVATED);
  assert.equal(r.to, S.LEASED);
  assert.ok(r.actions.includes(A.RESTORE_ACCESS));
});

test('cancellation is legal from leased, past_due, and suspended', () => {
  for (const from of [S.LEASED, S.PAST_DUE, S.SUSPENDED]) {
    assert.equal(transition(from, E.SUBSCRIPTION_CANCELED).to, S.WIPING, `from ${from}`);
  }
});

test('illegal transitions are rejected, not silently allowed', () => {
  const r = transition(S.AVAILABLE, E.PAYMENT_FAILED);
  assert.equal(r.ok, false);
  assert.match(r.error, /illegal transition/);
  assert.equal(canTransition(S.LEASED, E.IMAGED), false);
});

test('an unknown state is reported explicitly', () => {
  const r = transition('BANANA', E.IMAGED);
  assert.equal(r.ok, false);
  assert.match(r.error, /unknown state/);
});

test('a machine cannot be leased twice (LEASE_STARTED only from AVAILABLE)', () => {
  assert.equal(canTransition(S.LEASED, E.LEASE_STARTED), false);
  assert.equal(canTransition(S.PROVISIONING, E.LEASE_STARTED), false);
});

test('retired is terminal', () => {
  assert.deepEqual(allowedEvents(S.RETIRED), []);
});

test('actions are copies — callers cannot mutate the transition table', () => {
  const a = transition(S.PROVISIONING, E.PROVISION_COMPLETE);
  a.actions.push('tampered');
  const b = transition(S.PROVISIONING, E.PROVISION_COMPLETE);
  assert.equal(b.actions.includes('tampered'), false);
});

// --- Stripe translation is state-aware ---

test('a successful payment means different things by state', () => {
  assert.equal(toMachineEvent('invoice.payment_succeeded', S.LEASED), null); // routine renewal
  assert.equal(toMachineEvent('invoice.payment_succeeded', S.PAST_DUE), E.PAYMENT_RECOVERED);
  assert.equal(toMachineEvent('invoice.payment_succeeded', S.SUSPENDED), E.REACTIVATED);
});

test('payment_failed only matters on a healthy lease', () => {
  assert.equal(toMachineEvent('invoice.payment_failed', S.LEASED), E.PAYMENT_FAILED);
  assert.equal(toMachineEvent('invoice.payment_failed', S.SUSPENDED), null);
});

test('cancellation maps only from active-ish states', () => {
  assert.equal(toMachineEvent('customer.subscription.deleted', S.LEASED), E.SUBSCRIPTION_CANCELED);
  assert.equal(toMachineEvent('customer.subscription.deleted', S.AVAILABLE), null);
});

test('unrelated stripe events are ignored', () => {
  assert.equal(toMachineEvent('customer.updated', S.LEASED), null);
});
