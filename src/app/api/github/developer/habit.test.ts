import { describe, it, expect } from "vitest";
import {
  detectCodingHabit,
  getLocalHourInTimeZone,
  resolveDeveloperTimeZone,
} from "./habit";

describe("detectCodingHabit", () => {
  it("returns Unknown when fewer than minimum events are provided", () => {
    const habit = detectCodingHabit(
      [
        { type: "PushEvent", created_at: "2026-12-01T16:30:00Z" },
        { type: "PushEvent", created_at: "2026-12-02T16:30:00Z" },
      ],
      { timeZone: "Asia/Kolkata" },
    );
    expect(habit).toEqual({ title: "Unknown", iconName: "HelpCircle" });
  });

  it("produces different habits for different timezones on the same UTC timestamps", () => {
    // 18:00 UTC = 23:30 IST (Night Owl) vs 18:00 UTC (Evening Coder) vs 13:00 EST (Afternoon Coder)
    const events = [
      { type: "PushEvent", created_at: "2026-01-15T18:00:00Z" },
      { type: "PushEvent", created_at: "2026-01-16T18:00:00Z" },
      { type: "CreateEvent", created_at: "2026-01-17T18:00:00Z" },
    ];

    expect(detectCodingHabit(events, { timeZone: "Asia/Kolkata" }).title).toBe(
      "Night Owl",
    );
    expect(detectCodingHabit(events, { timeZone: "UTC" }).title).toBe(
      "Evening Coder",
    );
    expect(
      detectCodingHabit(events, { timeZone: "America/New_York" }).title,
    ).toBe("Afternoon Coder");
  });

  it("handles hour boundaries and DST transitions accurately", () => {
    // 2026-01-15T10:00:00Z -> EST (UTC-5) = 05:00 local (Early Bird boundary)
    // 2026-07-15T09:00:00Z -> EDT (UTC-4) = 05:00 local (Early Bird boundary)
    expect(
      getLocalHourInTimeZone("2026-01-15T10:00:00Z", "America/New_York"),
    ).toBe(5);
    expect(
      getLocalHourInTimeZone("2026-07-15T09:00:00Z", "America/New_York"),
    ).toBe(5);

    const dstEvents = [
      { type: "PushEvent", created_at: "2026-01-15T10:00:00Z" },
      { type: "PushEvent", created_at: "2026-07-15T09:00:00Z" },
      { type: "PushEvent", created_at: "2026-07-16T09:30:00Z" },
    ];
    expect(
      detectCodingHabit(dstEvents, { timeZone: "America/New_York" }).title,
    ).toBe("Early Bird");
  });

  it("resolves explicit IANA timezone or falls back to location hints / UTC", () => {
    expect(resolveDeveloperTimeZone("Asia/Tokyo", "London, UK")).toBe(
      "Asia/Tokyo",
    );
    expect(resolveDeveloperTimeZone("Invalid/Zone", "Bengaluru, India")).toBe(
      "Asia/Kolkata",
    );
    expect(resolveDeveloperTimeZone(undefined, undefined)).toBe("UTC");
  });
});
