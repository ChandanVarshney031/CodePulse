import { describe, expect, it } from 'vitest';
import {
  buildGoogleCalendarUrl,
  buildIcsEvent,
  isUpcomingEvent,
} from './ics-export';

describe('ics-export (#8410)', () => {
  const event = {
    id: 'battle-42',
    title: 'Weekly TypeScript Blitz, Round 1',
    startIso: '2026-12-25T15:30:00Z',
    endIso: '2026-12-25T16:30:00Z',
    url: 'https://codepulse.dev/battles/42',
  };

  it('generates RFC 5545 compliant ICS with CRLF endings and escaped commas', () => {
    const ics = buildIcsEvent(event, Date.parse('2026-12-20T00:00:00Z'));
    expect(ics).toContain('BEGIN:VCALENDAR\r\nVERSION:2.0');
    expect(ics).toContain('DTSTART:20261225T153000Z');
    expect(ics).toContain('DTEND:20261225T163000Z');
    expect(ics).toContain('SUMMARY:Weekly TypeScript Blitz\\, Round 1');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('builds a Google Calendar template URL and detects upcoming vs expired events', () => {
    const gcal = buildGoogleCalendarUrl(event);
    expect(gcal).toContain('https://calendar.google.com/calendar/render?');
    expect(gcal).toContain('dates=20261225T153000Z%2F20261225T163000Z');

    expect(isUpcomingEvent(event.startIso, Date.parse('2026-12-20T00:00:00Z'))).toBe(true);
    expect(isUpcomingEvent(event.startIso, Date.parse('2026-12-26T00:00:00Z'))).toBe(false);
  });
});
