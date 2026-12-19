export interface CalendarEventInput {
  id: string;
  title: string;
  startIso: string;
  endIso: string;
  url: string;
  description?: string;
}

function formatIcsUtc(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function isUpcomingEvent(startIso: string, nowMs: number = Date.now()): boolean {
  const startMs = Date.parse(startIso);
  return Number.isFinite(startMs) && startMs > nowMs;
}

export function buildIcsEvent(event: CalendarEventInput, nowMs: number = Date.now()): string {
  const start = new Date(event.startIso);
  const end = new Date(event.endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new Error('Invalid event start or end timestamp');
  }
  if (end.getTime() <= start.getTime()) {
    throw new RangeError('Event end time must be after start time');
  }

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CodePulse//Calendar Export//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(event.id)}@codepulse.dev`,
    `DTSTAMP:${formatIcsUtc(new Date(nowMs))}`,
    `DTSTART:${formatIcsUtc(start)}`,
    `DTEND:${formatIcsUtc(end)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `DESCRIPTION:${escapeIcsText(event.description ?? `View on CodePulse: ${event.url}`)}`,
    `URL:${event.url}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return lines.join('\r\n');
}

export function buildGoogleCalendarUrl(event: CalendarEventInput): string {
  const start = new Date(event.startIso);
  const end = new Date(event.endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new Error('Invalid event start or end timestamp');
  }

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${formatIcsUtc(start)}/${formatIcsUtc(end)}`,
    details: event.description ?? `View on CodePulse: ${event.url}`,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
