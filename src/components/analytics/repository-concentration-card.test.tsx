import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { RepositoryConcentrationCard } from "./repository-concentration-card";

describe("RepositoryConcentrationCard (#8719)", () => {
  it("shows a minimum-data message when fewer than 10 contributions exist", () => {
    render(
      <RepositoryConcentrationCard
        repos={[
          { name: "starter", commits: 4 },
          { name: "notes", commits: 3 },
        ]}
      />,
    );

    const minBox = screen.getByTestId("concentration-minimum-data");
    expect(minBox).toHaveTextContent(/At least 10 recent contributions/i);
    expect(minBox).toHaveTextContent("7 recorded so far");
    expect(screen.queryByTestId("concentration-label-badge")).not.toBeInTheDocument();
  });

  it("displays concentration label, top repositories by share, and documented formula tooltip", () => {
    render(
      <RepositoryConcentrationCard
        repos={[
          { name: "main-engine", commits: 85 },
          { name: "cli-tools", commits: 10 },
          { name: "docs-site", commits: 5 },
        ]}
      />,
    );

    expect(screen.getByTestId("concentration-label-badge")).toHaveTextContent("Specialist");
    expect(screen.getByTestId("concentration-score-value")).toHaveTextContent("60%");

    expect(screen.getByTestId("concentration-repo-main-engine")).toHaveTextContent("85 (85%)");
    expect(screen.getByTestId("concentration-repo-cli-tools")).toHaveTextContent("10 (10%)");
    expect(screen.getByTestId("concentration-repo-docs-site")).toHaveTextContent("5 (5%)");

    // Formula tooltip toggles cleanly on button interaction and documents H* + thresholds
    const infoBtn = screen.getByRole("button", { name: /Concentration formula details/i });
    expect(screen.queryByTestId("concentration-formula-tooltip")).not.toBeInTheDocument();

    fireEvent.click(infoBtn);
    const tooltip = screen.getByTestId("concentration-formula-tooltip");
    expect(tooltip).toBeInTheDocument();
    expect(tooltip).toHaveTextContent(/Normalized HHI/i);
    expect(tooltip).toHaveTextContent(/>= 0.60/);
    expect(tooltip).toHaveTextContent(/0.25 – 0.59/);
    expect(tooltip).toHaveTextContent(/< 0.25/);
  });
});
