import { describe, expect, it } from 'vitest';
import { nextSourceHealth, type SourceHealth } from './sourceHealth';

const NOW = new Date('2026-12-07T08:00:00Z');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000);

const healthy: SourceHealth = { failuresInRow: 0, failingSince: null, lastSuccessAt: hoursAgo(1), lastError: null, alertedAt: null };

describe('nextSourceHealth', () => {
  it('counts a first failure without alerting', () => {
    const { health, alert } = nextSourceHealth(healthy, { ok: false, error: 'HTTP 503' }, NOW);
    expect(health).toMatchObject({ failuresInRow: 1, failingSince: NOW, lastError: 'HTTP 503', alertedAt: null });
    expect(alert).toBe(false);
  });

  it('treats a source it has never seen like a healthy one', () => {
    expect(nextSourceHealth(null, { ok: false, error: 'timeout' }, NOW)).toMatchObject({ alert: false, health: { failuresInRow: 1 } });
    expect(nextSourceHealth(null, { ok: true }, NOW).health).toMatchObject({ failuresInRow: 0, lastSuccessAt: NOW });
  });

  it('keeps quiet while a source has been failing for under 3 days', () => {
    const failing = { ...healthy, failuresInRow: 70, failingSince: hoursAgo(71) };
    expect(nextSourceHealth(failing, { ok: false, error: 'HTTP 404' }, NOW).alert).toBe(false);
  });

  it('does not alert a moment before 3 days', () => {
    const failing = { ...healthy, failuresInRow: 71, failingSince: new Date(NOW.getTime() - 72 * 3600_000 + 1) };
    expect(nextSourceHealth(failing, { ok: false, error: 'HTTP 404' }, NOW).alert).toBe(false);
  });

  it('alerts once a source has been failing for 3 days, and only once', () => {
    const failing = { ...healthy, failuresInRow: 72, failingSince: hoursAgo(72) };
    const first = nextSourceHealth(failing, { ok: false, error: 'HTTP 404' }, NOW);
    expect(first.alert).toBe(true);
    expect(first.health).toMatchObject({ failuresInRow: 73, failingSince: hoursAgo(72), alertedAt: NOW });

    const later = new Date(NOW.getTime() + 3600_000);
    expect(nextSourceHealth(first.health, { ok: false, error: 'HTTP 404' }, later).alert).toBe(false);
  });

  it('resets when the source works again, so a new outage alerts again', () => {
    const alerted = { ...healthy, failuresInRow: 80, failingSince: hoursAgo(80), alertedAt: hoursAgo(8), lastError: 'HTTP 404' };
    const { health, alert } = nextSourceHealth(alerted, { ok: true }, NOW);
    expect(alert).toBe(false);
    expect(health).toEqual({ failuresInRow: 0, failingSince: null, lastSuccessAt: NOW, lastError: null, alertedAt: null });
  });
});
