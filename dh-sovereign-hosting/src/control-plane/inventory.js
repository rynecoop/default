// Inventory operations that don't themselves change machine state — just the
// question "which machine should this lease land on?". Kept separate from the
// orchestrator so the pick policy (currently: oldest available in the tier) is
// easy to find and evolve (e.g. bin-pack by cabinet, prefer newest, honor
// affinity) without touching the state machine.

/**
 * @returns {{ok:true, machine:object} | {ok:false, error:string}}
 */
export function reserveAvailableMachine(repo, tier) {
  const machine = repo.findAvailableByTier(tier);
  if (!machine) {
    return { ok: false, error: `no AVAILABLE machine in tier "${tier}"` };
  }
  return { ok: true, machine };
}

/** Small helpers for the ops console / dashboards. */
export function fleetSummary(repo) {
  const byState = {};
  for (const m of repo.all()) byState[m.state] = (byState[m.state] ?? 0) + 1;
  return byState;
}

/** Fill rate = leased / (deployable machines), the KPI the brief says drives everything. */
export function fillRate(repo) {
  const all = repo.all();
  const deployable = all.filter((m) => m.state !== 'RETIRED' && m.state !== 'INTAKE');
  if (deployable.length === 0) return 0;
  const earning = deployable.filter((m) =>
    ['LEASED', 'PAST_DUE', 'PROVISIONING'].includes(m.state)
  );
  return earning.length / deployable.length;
}
