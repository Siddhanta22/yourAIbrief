import { isPaused } from './readerPrefs';
// User.preferredSendTime is stored as 24-hour "HH:MM" (that's what the native
// <input type="time"> in SubscriptionForm produces, and what /api/subscribe
// stores as-is). The 12-hour "HH:MM AM/PM" fallback below only exists for any
// older rows that predate the switch to the native time input.
export function parsePreferredHour(userTime: string | null | undefined): number | null {
  if (!userTime) return null;

  const h24 = userTime.match(/^(\d{1,2}):(\d{2})$/);
  if (h24) {
    const hour = parseInt(h24[1], 10);
    return hour >= 0 && hour <= 23 ? hour : null;
  }

  const h12 = userTime.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (h12) {
    let hour = parseInt(h12[1], 10);
    const ampm = h12[3].toUpperCase();
    if (ampm === 'PM' && hour !== 12) hour += 12;
    else if (ampm === 'AM' && hour === 12) hour = 0;
    return hour;
  }

  return null;
}

export interface DeliverySchedule {
  preferredSendTime: string | null;
  timezone?: string | null;
  preferences?: unknown;
}

// The user's wall-clock hour and date in their own timezone. An unknown zone falls back to UTC.
function localParts(now: Date, timezone: string) {
  const opts: Intl.DateTimeFormatOptions = { hour: 'numeric', hourCycle: 'h23', weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' };
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat('en-US', { ...opts, timeZone: timezone });
  } catch {
    fmt = new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' });
  }
  const parts = fmt.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    hour: Number(get('hour')),
    weekday: get('weekday').toLowerCase(),
    day: Number(get('day')),
    daysInMonth: new Date(Date.UTC(Number(get('year')), Number(get('month')), 0)).getUTCDate(),
  };
}

function readPreferences(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

const HOUR_MS = 60 * 60 * 1000;

// The reader's current hour (0-23) in their own timezone.
export function localHour(now: Date, timezone: string | null | undefined): number {
  return localParts(now, timezone || 'UTC').hour;
}

// Called by the scheduler once an hour. A user is due when their slot (chosen
// hour, and day for weekly/monthly, in their own timezone) is this hour or the
// previous one, so a late or skipped run still delivers. The caller's
// once-per-period claim stops the second hour from sending again.
export function isUserDue(user: DeliverySchedule, now: Date): { due: boolean; reason: string } {
  if (isPaused(user.preferences, now)) return { due: false, reason: 'paused' };
  const current = matchesSlot(user, now);
  if (current.due) return current;
  const late = matchesSlot(user, new Date(now.getTime() - HOUR_MS));
  return late.due ? { due: true, reason: 'due (late run)' } : current;
}

function matchesSlot(user: DeliverySchedule, at: Date): { due: boolean; reason: string } {
  const preferredHour = parsePreferredHour(user.preferredSendTime);
  if (preferredHour === null) return { due: false, reason: 'invalid send time' };

  const local = localParts(at, user.timezone || 'UTC');
  if (local.hour !== preferredHour) {
    return { due: false, reason: `local hour ${local.hour} != preferred ${preferredHour}` };
  }

  const prefs = readPreferences(user.preferences);
  const frequency = prefs.frequency ?? 'daily';

  if (frequency === 'weekly') {
    const day = typeof prefs.dayOfWeek === 'string' && prefs.dayOfWeek ? prefs.dayOfWeek : 'Monday';
    if (local.weekday !== day.toLowerCase()) {
      return { due: false, reason: `weekly on ${day}, today is ${local.weekday}` };
    }
  }

  if (frequency === 'monthly') {
    const chosen = parseInt(String(prefs.dayOfMonth ?? '1'), 10);
    const day = Math.min(Number.isFinite(chosen) && chosen >= 1 ? chosen : 1, local.daysInMonth);
    if (local.day !== day) {
      return { due: false, reason: `monthly on day ${day}, today is ${local.day}` };
    }
  }

  return { due: true, reason: 'due' };
}

const STEP_MS = 15 * 60 * 1000; // fine enough for timezones that are a half or quarter hour off UTC

// When the reader's next brief goes out: the start of their next slot, or of
// the current one if it is under way (the hourly run still sends it).
export function nextBriefAt(user: DeliverySchedule, now: Date): Date | null {
  if (parsePreferredHour(user.preferredSendTime) === null) return null;
  const inSlot = (t: number) => matchesSlot(user, new Date(t)).due;
  let t = Math.floor(now.getTime() / STEP_MS) * STEP_MS;
  if (inSlot(t)) {
    while (inSlot(t - STEP_MS)) t -= STEP_MS;
    return new Date(t);
  }
  const limit = t + 32 * 24 * HOUR_MS;
  for (t += STEP_MS; t <= limit; t += STEP_MS) if (inSlot(t)) return new Date(t);
  return null;
}
