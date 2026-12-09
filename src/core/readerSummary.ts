import { hourLabel } from './subscribeInput';

// A reader's schedule in their own words, for the welcome email and sign-up.

export interface Schedule {
  frequency: string;
  preferredSendTime: string;
  dayOfWeek?: string;
  dayOfMonth?: number;
  timezone?: string;
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

// Briefs go out on the hour (the job runs hourly), so a time saved with
// minutes is shown as the hour it really goes out.
function clock(hhmm: string): string {
  const h = Number(hhmm.split(':')[0]);
  if (!/^\d{1,2}:\d{2}$/.test(hhmm) || h > 23) return hhmm;
  return hourLabel(h);
}

// "Every Monday at 8:00 AM (New York time)"
export function describeSchedule(d: Schedule): string {
  const at = `at ${clock(d.preferredSendTime)}`;
  const when =
    d.frequency === 'weekly'
      ? `Every ${d.dayOfWeek ?? 'Monday'} ${at}`
      : d.frequency === 'monthly'
        ? `On the ${ordinal(d.dayOfMonth ?? 1)} of each month ${at}`
        : `Every day ${at}`;
  const zone = d.timezone && d.timezone !== 'UTC' ? `${d.timezone.split('/').pop()!.replace(/_/g, ' ')} time` : 'UTC';
  return `${when} (${zone})`;
}
