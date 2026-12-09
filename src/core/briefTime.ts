// When a brief lands, in the reader's own time zone, as the edition's bar and
// the Your brief page say it: "today at 8:00 AM", "tomorrow at 8:00 AM",
// "Friday at 8:00 AM" within the week, else "Dec 15 at 8:00 AM".

// The browser may not know a zone the server does: fall back to its own.
export function knownHere(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function briefWhen(iso: string, zone: string, now = new Date()): string {
  const timeZone = knownHere(zone) ? zone : undefined;
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' });
  const date = (x: Date) => x.toLocaleDateString('en-CA', { timeZone });
  if (date(d) === date(now)) return `today at ${time}`;
  if (date(d) === date(new Date(now.getTime() + 24 * 3600 * 1000))) return `tomorrow at ${time}`;
  const soon = d.getTime() - now.getTime() < 6 * 24 * 3600 * 1000;
  const day = d.toLocaleDateString('en-US', soon ? { timeZone, weekday: 'long' } : { timeZone, month: 'short', day: 'numeric' });
  return `${day} at ${time}`;
}

// "Dec 20"
export function briefDay(iso: string, zone: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: knownHere(zone) ? zone : undefined });
}
