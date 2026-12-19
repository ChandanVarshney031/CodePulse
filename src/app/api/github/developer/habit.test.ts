import { describe, it, expect, afterEach } from "vitest";
import {
  detectCodingHabit,
  filterHumanEvents,
  getLocalHourInTimeZone,
  isBotActorLogin,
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

  const originalBotEnv = process.env.GITHUB_BOT_ACTORS;
  afterEach(() => {
    if (originalBotEnv !== undefined) process.env.GITHUB_BOT_ACTORS = originalBotEnv;
    else delete process.env.GITHUB_BOT_ACTORS;
  });

  it("excludes [bot] and configured bot actor events while leaving human events intact", () => {
    process.env.GITHUB_BOT_ACTORS = "custom-release-bot";

    expect(isBotActorLogin("dependabot[bot]")).toBe(true);
    expect(isBotActorLogin("Renovate")).toBe(true);
    expect(isBotActorLogin("custom-release-bot")).toBe(true);
    expect(isBotActorLogin("robotnik")).toBe(false);

    // Without bot filtering, 4 midnight dependabot/renovate runs would override 3 morning human commits
    const mixedEvents = [
      { type: "PushEvent", created_at: "2026-06-01T02:00:00Z", actor: { login: "dependabot[bot]" } },
      { type: "PushEvent", created_at: "2026-06-02T02:15:00Z", actor: { login: "github-actions[bot]" } },
      { type: "CreateEvent", created_at: "2026-06-03T01:30:00Z", actor: { login: "renovate" } },
      { type: "PushEvent", created_at: "2026-06-04T03:00:00Z", actor: { login: "custom-release-bot" } },
      { type: "PushEvent", created_at: "2026-06-05T08:00:00Z", actor: { login: "alice" } },
      { type: "PushEvent", created_at: "2026-06-06T09:00:00Z", actor: { login: "alice" } },
      { type: "CreateEvent", created_at: "2026-06-07T10:00:00Z", actor: { login: "alice" } },
    ];

    const filtered = filterHumanEvents(mixedEvents);
    expect(filtered).toHaveLength(3);
    expect(filtered.every((ev) => ev.actor?.login === "alice")).toBe(true);

    const habit = detectCodingHabit(mixedEvents, { timeZone: "UTC" });
    expect(habit).toEqual({ title: "Early Bird", iconName: "Sun" });
  });
});
