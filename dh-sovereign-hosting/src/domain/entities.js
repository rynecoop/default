// Entity factories. Plain data plus a little validation — no ORM, no framework.
// These shapes mirror db/schema.sql so the in-memory repo and the Postgres repo
// hold the same records.

import { MachineState } from './states.js';

/**
 * @typedef {Object} Machine
 * @property {string} id
 * @property {string} model           human label, e.g. "Framework Desktop"
 * @property {string} tier            rentable class, e.g. "framework-desktop"
 * @property {string} serial          physical serial / asset tag
 * @property {string|null} cabinet    e.g. "3"
 * @property {string|null} slot       e.g. "R3-S04"
 * @property {string} state           a MachineState value
 * @property {string|null} tenantId   current tenant, when leased
 * @property {string|null} leaseId    current lease, when leased
 * @property {string|null} subscriptionId  Stripe subscription id, when leased
 */

/**
 * Build a machine record in INTAKE. A serial is required — everything else the
 * intake wizard fills in.
 * @returns {Machine}
 */
export function makeMachine({
  id,
  serial,
  model = 'Framework Desktop',
  tier = 'framework-desktop',
  cabinet = null,
  slot = null,
  state = MachineState.INTAKE,
} = {}) {
  if (!serial || typeof serial !== 'string') {
    throw new Error('makeMachine: a string `serial` is required');
  }
  return {
    id: id ?? `m_${serial}`,
    model,
    tier,
    serial,
    cabinet,
    slot,
    state,
    tenantId: null,
    leaseId: null,
    subscriptionId: null,
  };
}

/**
 * @typedef {Object} Tenant
 * @property {string} id
 * @property {string} email
 * @property {string} name
 * @property {string|null} hubspotContactId
 */

export function makeTenant({ id, email, name = '', hubspotContactId = null } = {}) {
  if (!email || typeof email !== 'string') {
    throw new Error('makeTenant: a string `email` is required');
  }
  return { id, email, name, hubspotContactId };
}

/**
 * @typedef {Object} Lease
 * @property {string} id
 * @property {string} tenantId
 * @property {string} machineId
 * @property {string} subscriptionId  Stripe subscription id
 * @property {string} tier
 */

export function makeLease({ id, tenantId, machineId, subscriptionId, tier } = {}) {
  if (!tenantId || !machineId) {
    throw new Error('makeLease: `tenantId` and `machineId` are required');
  }
  return { id, tenantId, machineId, subscriptionId: subscriptionId ?? null, tier: tier ?? null };
}
