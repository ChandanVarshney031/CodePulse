import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import CompareRepositoriesPage from "./page";
import {
  buildRepoCompareUrlSearch,
  parseRepoCompareQueryParams,
} from "./repo-compare-url";

const searchParamsState = vi.hoisted(() => ({
  query: "",
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchParamsState.query),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const REPO_ALPHA = {
  fullName: "acme/alpha",
  description: "Fast UI engine",
  url: "https://github.com/acme/alpha",
  isPrivate: false,
  license: "MIT",
  stars: 12000,
  forks: 950,
  contributorsCount: 84,
  recentCommitsCount: 45,
  openPullRequests: 10,
  languages: [
    { language: "TypeScript", bytes: 8000, percentage: 80, color: "#3178c6" },
    { language: "CSS", bytes: 2000, percentage: 20, color: "#563d7c" },
  ],
  health: {
    hasReadme: true,
    hasLicense: true,
    hasContributing: true,
    hasCi: true,
    openIssues: 12,
    closedIssues: 88,
    lastCommitAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  },
  branches: ["main"],
};

const REPO_BETA = {
  fullName: "acme/beta",
  description: "Minimal runtime library",
  url: "https://github.com/acme/beta",
  isPrivate: false,
  license: null,
  stars: 4500,
  forks: 1400,
  contributorsCount: 22,
  recentCommitsCount: 12,
  openPullRequests: 3,
  languages: [
    { language: "JavaScript", bytes: 9000, percentage: 90, color: "#f1e05a" },
    { language: "Shell", bytes: 1000, percentage: 10, color: "#89e051" },
  ],
  health: {
    hasReadme: true,
    hasLicense: false,
    hasContributing: false,
    hasCi: true,
    openIssues: 40,
    closedIssues: 20,
    lastCommitAt: new Date(Date.now() - 45 * 86_400_000).toISOString(),
  },
  branches: ["main"],
};

describe("Repository Comparison View (#8420)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParamsState.query = "";
    window.history.replaceState({}, "", "/compare/repositories");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses and builds ?repo1=&repo2= URL params cleanly", () => {
    const valid = parseRepoCompareQueryParams(
      new URLSearchParams("repo1=facebook/react&repo2=vuejs/core"),
    );
    expect(valid).toEqual({
      repo1: "facebook/react",
      repo2: "vuejs/core",
      invalidRepos: [],
    });

    const invalid = parseRepoCompareQueryParams(
      new URLSearchParams("repo1=not-a-repo&repo2=../bad"),
    );
    expect(invalid.invalidRepos).toEqual(["not-a-repo", "../bad"]);

    expect(buildRepoCompareUrlSearch("tab=x", "acme/alpha", "acme/beta")).toBe(
      "?tab=x&repo1=acme%2Falpha&repo2=acme%2Fbeta",
    );
  });

  it("restores selection from URL, queries existing proxy, renders metrics and highlights stronger values", async () => {
    searchParamsState.query = "repo1=acme%2Falpha&repo2=acme%2Fbeta";
    const fetchSpy = vi.fn(async (input: string) => {
      expect(input).toContain("/api/github/repository-inspector?repo=");
      expect(input).not.toContain("api.github.com");
      const repo = new URL(input, "http://localhost").searchParams.get("repo");
      if (repo === "acme/alpha") return Response.json(REPO_ALPHA);
      if (repo === "acme/beta") return Response.json(REPO_BETA);
      return Response.json({ error: "Not found" }, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchSpy);

    render(<CompareRepositoriesPage />);

    expect(await screen.findByTestId("repo-compare-results")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Stars (alpha 12,000 > beta 4,500)
    expect(screen.getByTestId("metric-stars-left")).toHaveTextContent("12,000");
    expect(screen.getByTestId("metric-stars-right")).toHaveTextContent("4,500");
    expect(screen.getByTestId("winner-stars-left")).toBeInTheDocument();

    // Forks (beta 1,400 > alpha 950)
    expect(screen.getByTestId("metric-forks-left")).toHaveTextContent("950");
    expect(screen.getByTestId("metric-forks-right")).toHaveTextContent("1,400");
    expect(screen.getByTestId("winner-forks-right")).toBeInTheDocument();

    // Recent commits, open issues, contributors, health score, languages
    expect(screen.getByTestId("metric-recentCommits-left")).toHaveTextContent("45");
    expect(screen.getByTestId("winner-recentCommits-left")).toBeInTheDocument();
    expect(screen.getByTestId("metric-openIssues-left")).toHaveTextContent("12");
    expect(screen.getByTestId("winner-openIssues-left")).toBeInTheDocument();
    expect(screen.getByTestId("metric-contributors-left")).toHaveTextContent("84");
    expect(screen.getByTestId("metric-healthScore-left")).toHaveTextContent("100 / 100");
    expect(screen.getByTestId("winner-healthScore-left")).toBeInTheDocument();
    expect(screen.getByText("TypeScript")).toBeInTheDocument();
    expect(screen.getByText("JavaScript")).toBeInTheDocument();
  });

  it("shows a clear error when comparing an invalid or private repository and updates URL on submit", async () => {
    const fetchSpy = vi.fn(async () =>
      Response.json(
        { error: "Private repository inspection is unavailable." },
        { status: 403 },
      ),
    );
    vi.stubGlobal("fetch", fetchSpy);

    render(<CompareRepositoriesPage />);

    const input1 = screen.getByLabelText("Repository 1 (owner/name)");
    const input2 = screen.getByLabelText("Repository 2 (owner/name)");
    const submitBtn = screen.getByRole("button", { name: /^Compare$/i });

    // Invalid format stops locally before hitting proxy
    fireEvent.change(input1, { target: { value: "invalid-format" } });
    fireEvent.change(input2, { target: { value: "acme/beta" } });
    fireEvent.click(submitBtn);

    expect(await screen.findByTestId("repo-compare-error")).toHaveTextContent(
      "Invalid repository name: invalid-format",
    );
    expect(fetchSpy).not.toHaveBeenCalled();

    // Valid owner/name with private 403 response shows clear proxy error and syncs URL
    fireEvent.change(input1, { target: { value: "acme/private" } });
    fireEvent.change(input2, { target: { value: "acme/beta" } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByTestId("repo-compare-error")).toHaveTextContent(
        "Private repository inspection is unavailable.",
      );
    });
    expect(window.location.search).toContain("repo1=acme%2Fprivate");
    expect(window.location.search).toContain("repo2=acme%2Fbeta");
  });
});
