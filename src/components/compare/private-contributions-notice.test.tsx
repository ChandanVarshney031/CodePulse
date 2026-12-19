import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PrivateContributionsNotice } from "./private-contributions-notice";
import { GITHUB_CONTRIBUTION_SETTINGS_URL } from "@/lib/analytics/private-contributions";

describe("PrivateContributionsNotice (#8651)", () => {
  it("renders nothing when no profile crosses the mismatch threshold", () => {
    const { container } = render(
      <PrivateContributionsNotice
        profiles={[
          {
            username: "public-dev",
            calendarContributions: 400,
            publicEventsCount: 20,
            stats: { totalCommits: 350, totalPRs: 15, totalIssues: 5 },
          },
        ]}
      />,
    );

    expect(container.firstChild).toBeNull();
    expect(screen.queryByTestId("private-contributions-notice")).not.toBeInTheDocument();
  });

  it("renders a neutral dismissible explanation with GitHub settings link on mismatch", () => {
    render(
      <PrivateContributionsNotice
        profiles={[
          {
            username: "corp-dev",
            calendarContributions: 620,
            publicEventsCount: 8,
            stats: { totalCommits: 25, totalPRs: 3, totalIssues: 2 },
          },
        ]}
      />,
    );

    const notice = screen.getByTestId("private-contributions-notice");
    expect(notice).toHaveTextContent("@corp-dev");
    expect(notice).toHaveTextContent("620");
    expect(notice).toHaveTextContent("30");
    expect(notice).not.toHaveTextContent(/bug|broken|wrong/i);

    const link = screen.getByRole("link", {
      name: /GitHub contribution visibility settings/i,
    });
    expect(link).toHaveAttribute("href", GITHUB_CONTRIBUTION_SETTINGS_URL);
    expect(link).toHaveAttribute("target", "_blank");

    fireEvent.click(
      screen.getByRole("button", { name: /Dismiss contribution visibility notice/i }),
    );
    expect(screen.queryByTestId("private-contributions-notice")).not.toBeInTheDocument();
  });
});
