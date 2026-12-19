import { describe, it, expect } from "vitest";
import { evaluatePulseProfile } from "./pulse-score";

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
});
