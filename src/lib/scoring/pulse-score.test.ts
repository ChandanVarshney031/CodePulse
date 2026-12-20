import { describe, it, expect } from "vitest";
import {
  PULSE_SCORE_FACTORS,
  calculatePulseScore,
  evaluatePulseProfile,
  explainScoreDifference,
} from "./pulse-score";

describe("Pulse Score documented worked examples", () => {
  it("reproduces Example A (Early-Career Contributor)", () => {
    expect(
      evaluatePulseProfile({
        totalCommits: 400,
        totalPRs: 12,
        totalStars: 8,
        followers: 10,
      }),
    ).toEqual({
      score: 23,
      personaTitle: "Weekend Warrior",
      rankTitle: "Top 50% Worldwide",
      percentile: 50,
      tier: "BRONZE",
    });
  });

  it("reproduces Example B (Active Maintainer)", () => {
    expect(
      evaluatePulseProfile({
        totalCommits: 1500,
        totalPRs: 40,
        totalStars: 35,
        followers: 24,
      }),
    ).toEqual({
      score: 82,
      personaTitle: "Open Source Hero",
      rankTitle: "Top 1% Worldwide",
      percentile: 1,
      tier: "DIAMOND",
    });
  });

  it("ranks the top three score contributors using the exact formula weights", () => {
    const devA = {
      username: "alice",
      stats: { totalCommits: 1000, totalPRs: 50, totalStars: 30, followers: 10 },
    };
    const devB = {
      username: "bob",
      stats: { totalCommits: 200, totalPRs: 10, totalStars: 15, followers: 10 },
    };

    // weighted diffs:
    // totalPRs: |50 - 10| * 0.5 = 20
    // totalStars: |30 - 15| * 1 = 15
    // totalCommits: |1000 - 200| * 0.01 = 8
    // followers: |10 - 10| * 0.5 = 0
    const breakdown = explainScoreDifference(
      { ...devA, score: calculatePulseScore(devA.stats) },
      { ...devB, score: calculatePulseScore(devB.stats) },
    );

    expect(breakdown.outcome).toBe("decisive");
    expect(breakdown.topContributors.map((c) => c.key)).toEqual([
      "totalPRs",
      "totalStars",
      "totalCommits",
    ]);

    const weightByKey = Object.fromEntries(
      PULSE_SCORE_FACTORS.map((f) => [f.key, f.weight]),
    );
    for (const c of breakdown.topContributors) {
      expect(c.weight).toBe(weightByKey[c.key]);
    }
    expect(breakdown.topContributors[0].absPointDiff).toBe(20);
    expect(breakdown.topContributors[1].absPointDiff).toBe(15);
    expect(breakdown.topContributors[2].absPointDiff).toBe(8);
  });

  it("describes exact ties and very close scores neutrally", () => {
    const statsA = { totalCommits: 400, totalPRs: 12, totalStars: 8, followers: 10 }; // score 23
    const statsClose = { totalCommits: 400, totalPRs: 14, totalStars: 9, followers: 10 }; // score 25 (diff 2)

    const tied = explainScoreDifference(
      { username: "dev1", stats: statsA, score: calculatePulseScore(statsA) },
      { username: "dev2", stats: statsA, score: calculatePulseScore(statsA) },
    );
    expect(tied.outcome).toBe("tied");
    expect(tied.summary).toMatch(/tie|evenly matched/i);
    expect(tied.summary).not.toMatch(/wins|dominates/i);
    expect(tied.topContributors[0].sentence).toMatch(/tied/i);

    const close = explainScoreDifference(
      { username: "dev1", stats: statsA, score: calculatePulseScore(statsA) },
      { username: "dev2", stats: statsClose, score: calculatePulseScore(statsClose) },
    );
    expect(close.outcome).toBe("close");
    expect(close.scoreGap).toBe(2);
    expect(close.summary).toMatch(/very close result/i);
    expect(close.summary).not.toMatch(/wins|dominates/i);
  });
});
