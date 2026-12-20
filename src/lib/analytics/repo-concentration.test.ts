import { describe, expect, it } from "vitest";
import {
  BALANCED_THRESHOLD,
  CONCENTRATION_THRESHOLD_DOCS,
  MIN_CONCENTRATION_CONTRIBUTIONS,
  SPECIALIST_THRESHOLD,
  classifyConcentrationLabel,
  computeRepositoryConcentration,
} from "./repo-concentration";

describe("computeRepositoryConcentration (#8719)", () => {
  it("requires at least 10 contributions and surfaces top repos cleanly", () => {
    const empty = computeRepositoryConcentration([]);
    expect(empty.hasSufficientData).toBe(false);
    expect(empty.minimumRequired).toBe(MIN_CONCENTRATION_CONTRIBUTIONS);
    expect(empty.normalizedScore).toBeNull();
    expect(empty.label).toBeNull();

    const belowThreshold = computeRepositoryConcentration([
      { name: "repo-a", commits: 6 },
      { name: "repo-b", commits: 3 },
    ]);
    expect(belowThreshold.totalContributions).toBe(9);
    expect(belowThreshold.hasSufficientData).toBe(false);
    expect(belowThreshold.label).toBeNull();

    // Exactly 10 contributions passes threshold
    const atThreshold = computeRepositoryConcentration([
      { name: "repo-a", commits: 10 },
    ]);
    expect(atThreshold.hasSufficientData).toBe(true);
    expect(atThreshold.normalizedScore).toBe(1);
    expect(atThreshold.label).toBe("Specialist");
  });

  it("classifies Specialist, Balanced, and Explorer deterministically across edge cases", () => {
    // Specialist: single repo (N=1) -> H* = 1.0
    const singleRepo = computeRepositoryConcentration([{ name: "core", commits: 45 }]);
    expect(singleRepo.normalizedScore).toBe(1);
    expect(singleRepo.percentScore).toBe(100);
    expect(singleRepo.label).toBe("Specialist");
    expect(singleRepo.topRepositories).toEqual([
      { name: "core", fullName: "core", contributions: 45, sharePercent: 100 },
    ]);

    // Specialist: strongly concentrated multi-repo [90, 10] -> H* = (0.82 - 0.5) / 0.5 = 0.64 >= 0.60
    const dominated = computeRepositoryConcentration([
      { name: "main", commits: 90 },
      { name: "side", commits: 10 },
    ]);
    expect(dominated.normalizedScore).toBe(0.64);
    expect(dominated.label).toBe("Specialist");

    // Balanced: [15, 3, 2] -> T=20 -> HHI = 0.5625 + 0.0225 + 0.01 = 0.595 -> H* = (0.595 - 0.3333)/0.6667 = 0.393
    const balanced = computeRepositoryConcentration([
      { name: "core", commits: 15 },
      { name: "docs", commits: 3 },
      { name: "scripts", commits: 2 },
    ]);
    expect(balanced.normalizedScore).toBeGreaterThanOrEqual(BALANCED_THRESHOLD);
    expect(balanced.normalizedScore).toBeLessThan(SPECIALIST_THRESHOLD);
    expect(balanced.label).toBe("Balanced");

    // Explorer: completely even split across 4 repos [10, 10, 10, 10] -> H* = 0
    const uniform = computeRepositoryConcentration([
      { name: "r4", commits: 10 },
      { name: "r1", commits: 10 },
      { name: "r3", commits: 10 },
      { name: "r2", commits: 10 },
    ]);
    expect(uniform.normalizedScore).toBe(0);
    expect(uniform.percentScore).toBe(0);
    expect(uniform.label).toBe("Explorer");
    // Ties sorted alphabetically for deterministic output
    expect(uniform.topRepositories.map((r) => r.name)).toEqual(["r1", "r2", "r3", "r4"]);
  });

  it("merges duplicate repo entries and ignores zero/negative repositories", () => {
    const res = computeRepositoryConcentration([
      { name: "Core", fullName: "dev/core", commits: 20, pullRequests: 5 },
      { name: "core", fullName: "dev/core", commits: 15 },
      { name: "empty", commits: 0 },
      { name: "utils", commits: 10 },
    ]);

    expect(res.totalContributions).toBe(50);
    expect(res.activeRepositories).toBe(2);
    expect(res.topRepositories).toEqual([
      { name: "Core", fullName: "dev/core", contributions: 40, sharePercent: 80 },
      { name: "utils", fullName: "utils", contributions: 10, sharePercent: 20 },
    ]);
    expect(CONCENTRATION_THRESHOLD_DOCS).toHaveLength(3);
    expect(classifyConcentrationLabel(0.6).label).toBe("Specialist");
    expect(classifyConcentrationLabel(0.25).label).toBe("Balanced");
    expect(classifyConcentrationLabel(0.24).label).toBe("Explorer");
  });
});
