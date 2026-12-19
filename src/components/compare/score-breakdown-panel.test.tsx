import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { ScoreBreakdownPanel } from "./score-breakdown-panel";
import { calculatePulseScore } from "@/lib/scoring/pulse-score";

describe("ScoreBreakdownPanel (#8657)", () => {
  it("renders top three contributors in descending weighted impact order with values, weights, and sentences", () => {
    const aliceStats = {
      totalCommits: 1000, // 10 pts
      totalPRs: 40,       // 20 pts
      totalStars: 50,     // 50 pts
      followers: 20,      // 10 pts -> total 90
    };
    const bobStats = {
      totalCommits: 400,  // 4 pts  (diff 6)
      totalPRs: 10,       // 5 pts  (diff 15)
      totalStars: 15,     // 15 pts (diff 35 -> #1)
      followers: 16,      // 8 pts  (diff 2 -> excluded #4)
    };

    render(
      <ScoreBreakdownPanel
        first={{
          username: "alice",
          score: calculatePulseScore(aliceStats),
          stats: aliceStats,
        }}
        second={{
          username: "bob",
          score: calculatePulseScore(bobStats),
          stats: bobStats,
        }}
      />,
    );

    expect(screen.getByTestId("score-breakdown-panel")).toBeInTheDocument();
    expect(screen.getByTestId("score-outcome-badge")).toHaveTextContent(
      "58 pt Pulse Score diff",
    );

    const listItems = screen.getAllByRole("listitem");
    expect(listItems).toHaveLength(3);

    // Order must be totalStars (35), totalPRs (15), totalCommits (6)
    expect(listItems[0]).toHaveAttribute("data-testid", "score-contributor-totalStars");
    expect(listItems[1]).toHaveAttribute("data-testid", "score-contributor-totalPRs");
    expect(listItems[2]).toHaveAttribute("data-testid", "score-contributor-totalCommits");

    expect(within(listItems[0]).getByTestId("contributor-weight-totalStars")).toHaveTextContent("Weight 1");
    expect(listItems[0]).toHaveTextContent("50");
    expect(listItems[0]).toHaveTextContent("15");
    expect(listItems[0]).toHaveTextContent("@alice leads @bob in Repository Stars");

    expect(within(listItems[1]).getByTestId("contributor-weight-totalPRs")).toHaveTextContent("Weight 0.5");
    expect(within(listItems[2]).getByTestId("contributor-weight-totalCommits")).toHaveTextContent("Weight 0.01");

    // 4th metric (followers) is not rendered in top 3
    expect(screen.queryByTestId("score-contributor-followers")).not.toBeInTheDocument();
  });

  it("renders neutral framing for ties and very close results", () => {
    const closeA = {
      totalCommits: 500, // 5
      totalPRs: 20,      // 10
      totalStars: 15,    // 15
      followers: 20,     // 10 -> 40
    };
    const closeB = {
      totalCommits: 500, // 5 (diff 0)
      totalPRs: 21,      // 10.5 (diff 0.5)
      totalStars: 16,    // 16 (diff 1)
      followers: 21,     // 10.5 (diff 0.5) -> 42
    };

    const { rerender } = render(
      <ScoreBreakdownPanel
        first={{ username: "devA", score: calculatePulseScore(closeA), stats: closeA }}
        second={{ username: "devB", score: calculatePulseScore(closeB), stats: closeB }}
      />,
    );

    expect(screen.getByTestId("score-outcome-badge")).toHaveTextContent("Close Margin · 2 pt diff");
    expect(screen.getByTestId("score-breakdown-summary")).toHaveTextContent(/Very close result/i);
    expect(screen.getByTestId("score-contributor-totalPRs")).toHaveTextContent(/nearly even/i);

    rerender(
      <ScoreBreakdownPanel
        first={{ username: "devA", score: calculatePulseScore(closeA), stats: closeA }}
        second={{ username: "devB", score: calculatePulseScore(closeA), stats: closeA }}
      />,
    );

    expect(screen.getByTestId("score-outcome-badge")).toHaveTextContent("Tied · 40 pts");
    expect(screen.getByTestId("score-breakdown-summary")).toHaveTextContent(/Pulse Score tie/i);
    expect(screen.getByTestId("score-contributor-totalStars")).toHaveTextContent(/tied on Repository Stars/i);
  });
});
