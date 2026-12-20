import { describe, expect, it } from "vitest";
import {
  PRIVATE_CONTRIBUTION_MIN_CALENDAR_TOTAL,
  PRIVATE_CONTRIBUTION_MIN_GAP,
  PRIVATE_CONTRIBUTION_RATIO_THRESHOLD,
  detectPrivateContributionMismatch,
  findPrivateContributionMismatches,
} from "./private-contributions";

describe("detectPrivateContributionMismatch (#8651)", () => {
  it("flags a mismatch when calendar contributions exceed all documented thresholds", () => {
    const result = detectPrivateContributionMismatch({
      username: "private-dev",
      calendarContributions: 540,
      publicEventsCount: 6,
      stats: {
        totalCommits: 40,
        totalPRs: 5,
        totalIssues: 5,
      },
    });

    expect(result.hasMismatch).toBe(true);
    expect(result.calendarTotal).toBe(540);
    expect(result.publicActivityTotal).toBe(50);
    expect(result.gap).toBe(490);
    expect(result.ratio).toBe(10.8);
    expect(result.calendarTotal).toBeGreaterThanOrEqual(
      PRIVATE_CONTRIBUTION_MIN_CALENDAR_TOTAL,
    );
    expect(result.gap).toBeGreaterThanOrEqual(PRIVATE_CONTRIBUTION_MIN_GAP);
    expect(result.ratio).toBeGreaterThanOrEqual(
      PRIVATE_CONTRIBUTION_RATIO_THRESHOLD,
    );
  });

  it("flags profiles with zero public activity when calendar reaches minimum total", () => {
    const result = detectPrivateContributionMismatch({
      username: "stealth-builder",
      calendarContributions: 120,
      publicEventsCount: 0,
      stats: { totalCommits: 0, totalPRs: 0, totalIssues: 0 },
    });

    expect(result.hasMismatch).toBe(true);
    expect(result.gap).toBe(120);
    expect(result.ratio).toBeNull();
  });

  it("does not trigger when public activity matches calendar or totals are below thresholds", () => {
    // Public-first contributor (450 calendar vs 420 public)
    expect(
      detectPrivateContributionMismatch({
        username: "oss-dev",
        calendarContributions: 450,
        publicEventsCount: 25,
        stats: { totalCommits: 380, totalPRs: 30, totalIssues: 10 },
      }).hasMismatch,
    ).toBe(false);

    // Small / new account below 100 calendar contributions threshold
    expect(
      detectPrivateContributionMismatch({
        username: "new-dev",
        calendarContributions: 45,
        publicEventsCount: 0,
        stats: { totalCommits: 5, totalPRs: 0, totalIssues: 0 },
      }).hasMismatch,
    ).toBe(false);

    // Ratio below 3x threshold (200 calendar vs 100 public = 2.0x)
    expect(
      detectPrivateContributionMismatch({
        username: "balanced-dev",
        calendarContributions: 200,
        publicEventsCount: 15,
        stats: { totalCommits: 90, totalPRs: 5, totalIssues: 5 },
      }).hasMismatch,
    ).toBe(false);

    expect(
      findPrivateContributionMismatches([
        { username: "oss-dev", calendarContributions: 450, stats: { totalCommits: 400 } },
        { username: "private-dev", calendarContributions: 400, stats: { totalCommits: 20 } },
      ]).map((r) => r.username),
    ).toEqual(["private-dev"]);
  });
});
