-- Postgres schema for the fleet control plane (Phase 0).
--
-- The in-memory repo (src/adapters/memory-repo.js) holds these same shapes so
-- the demo and tests need no database. This file is the production backing; a
-- thin pg-repo.js implementing adapters/repo.js maps 1:1 onto these tables.
--
-- Design notes:
--   * `machines.state` is guarded by a CHECK to the exact lifecycle states, so
--     a bad write is rejected at the database, not just in app code.
--   * `machine_events` is an append-only audit log — the paper trail behind
--     every access grant, suspension, and wipe (matters for the sovereign AUP).
--   * A machine's tenant/subscription bindings are nulled when it returns to the
--     pool; the app enforces this, the schema allows it.

CREATE TABLE tenants (
    id                 TEXT PRIMARY KEY,
    email              TEXT NOT NULL UNIQUE,
    name               TEXT NOT NULL DEFAULT '',
    hubspot_contact_id TEXT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE machines (
    id              TEXT PRIMARY KEY,
    model           TEXT NOT NULL,
    tier            TEXT NOT NULL,
    serial          TEXT NOT NULL UNIQUE,
    cabinet         TEXT,
    slot            TEXT,
    state           TEXT NOT NULL DEFAULT 'INTAKE'
                    CHECK (state IN ('INTAKE','AVAILABLE','PROVISIONING','LEASED',
                                     'PAST_DUE','SUSPENDED','WIPING','RETIRED')),
    tenant_id       TEXT REFERENCES tenants(id),
    lease_id        TEXT,
    subscription_id TEXT UNIQUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX machines_state_tier_idx ON machines (state, tier);
CREATE INDEX machines_subscription_idx ON machines (subscription_id);

CREATE TABLE leases (
    id              TEXT PRIMARY KEY,
    tenant_id       TEXT NOT NULL REFERENCES tenants(id),
    machine_id      TEXT NOT NULL REFERENCES machines(id),
    subscription_id TEXT NOT NULL,
    tier            TEXT NOT NULL,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at        TIMESTAMPTZ
);

CREATE INDEX leases_tenant_idx ON leases (tenant_id);
CREATE INDEX leases_machine_idx ON leases (machine_id);

-- Append-only. Never UPDATE or DELETE rows here.
CREATE TABLE machine_events (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    machine_id  TEXT NOT NULL REFERENCES machines(id),
    event       TEXT NOT NULL,
    from_state  TEXT NOT NULL,
    to_state    TEXT NOT NULL,
    at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
