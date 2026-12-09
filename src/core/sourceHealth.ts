// Whether each news source is still working. A broken feed is skipped
// silently on every run, so without this nobody would notice one has been
// dead for weeks. One alert per outage, after it has lasted 3 days.

export interface SourceHealth {
  failuresInRow: number;
  failingSince: Date | null;
  lastSuccessAt: Date | null;
  lastError: string | null;
  alertedAt: Date | null;
}

export type FetchOutcome = { ok: true } | { ok: false; error: string };

const ALERT_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

export function nextSourceHealth(prev: SourceHealth | null, outcome: FetchOutcome, now: Date): { health: SourceHealth; alert: boolean } {
  if (outcome.ok) {
    return { health: { failuresInRow: 0, failingSince: null, lastSuccessAt: now, lastError: null, alertedAt: null }, alert: false };
  }
  const failingSince = prev?.failingSince ?? now;
  const alert = !prev?.alertedAt && now.getTime() - failingSince.getTime() >= ALERT_AFTER_MS;
  return {
    health: {
      failuresInRow: (prev?.failuresInRow ?? 0) + 1,
      failingSince,
      lastSuccessAt: prev?.lastSuccessAt ?? null,
      lastError: outcome.error,
      alertedAt: alert ? now : prev?.alertedAt ?? null,
    },
    alert,
  };
}
