import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ComparePage from "./page";
import {
  buildMultiCompareUrlSearch,
  parseMultiCompareQueryParams,
} from "./compare-url";
import type { RadarDeveloperData } from "@/components/charts/radar-compare-chart";

const searchParamsState = vi.hoisted(() => ({
  query: "",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(searchParamsState.query),
}));

vi.mock("motion/react", () => ({
  motion: {
    div: ({ children, ...rest }: React.HTMLAttributes<HTMLDivElement>) => (
      <div {...rest}>{children}</div>
    ),
  },
}));

vi.mock("@/hooks/api/use-auth", () => ({
  useCurrentUser: () => ({ data: { username: "alice" }, isLoading: false }),
}));

vi.mock("@/lib/api-client", () => ({
  apiClient: { get: vi.fn().mockResolvedValue({ data: null }) },
  extractData: (r: { data: unknown }) => r.data,
}));

vi.mock("@/components/charts/radar-compare-chart", () => ({
  RadarCompareChart: ({ developers }: { developers: RadarDeveloperData[] }) => (
    <div data-testid="radar-compare">
      {developers.map((d) => d.name).join(",")}
    </div>
  ),
}));

vi.mock("@/components/compare/head-to-head-card", () => ({
  HeadToHeadCard: () => <div data-testid="head-to-head" />,
}));

vi.mock("@/components/compare/compare-share-card", () => ({
  CompareShareCard: () => null,
}));

vi.mock("@/components/compare/radar-export-modal", () => ({
  RadarExportModal: () => null,
}));

function makeDev(
  id: string,
  username: string,
  name: string,
  overrides: Partial<{
    score: number;
    totalCommits: number;
    totalPRs: number;
    totalIssues: number;
    totalStars: number;
    followers: number;
    streak: number;
    repos: number;
  }> = {},
) {
  return {
    id,
    username,
    name,
    avatar: `https://example.com/${username}.png`,
    bio: `${name} bio`,
    location: "Earth",
    joinedAt: "2020",
    score: overrides.score ?? 80,
    persona: { title: "Consistent Coder", iconName: "Star", type: "emerald" },
    habit: { title: "Night Owl", iconName: "Moon" },
    globalRank: { title: "Top 10%", percentile: 10, color: "text-emerald-400" },
    frameworks: { React: 10, NextJS: 8, Node: 6 },
    topLanguages: [{ name: "TypeScript", count: 12 }],
    stats: {
      totalCommits: overrides.totalCommits ?? 500,
      totalPRs: overrides.totalPRs ?? 20,
      totalReviews: 10,
      totalIssues: overrides.totalIssues ?? 10,
      totalStars: overrides.totalStars ?? 100,
      followers: overrides.followers ?? 50,
      streak: overrides.streak ?? 7,
      repos: overrides.repos ?? 15,
      peakStreak: 21,
      linesAdded: 5000,
      linesDeleted: 1000,
    },
  };
}

const DEVS: Record<string, ReturnType<typeof makeDev>> = {
  alice: makeDev("1", "alice", "Alice Smith", { score: 82, totalCommits: 1100, totalStars: 200 }),
  bob: makeDev("2", "bob", "Bob Jones", { score: 75, totalCommits: 600, totalStars: 150 }),
  carol: makeDev("3", "carol", "Carol Diaz", { score: 95, totalCommits: 900, totalStars: 1800, streak: 42 }),
  dave: makeDev("4", "dave", "Dave Lin", { score: 70, totalCommits: 1500, totalStars: 90, followers: 600 }),
};

describe("ComparePage 2-to-4 Developer Support (#8419)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    searchParamsState.query = "";
    window.history.replaceState = vi.fn();

    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "http://localhost");
      const username = url.searchParams.get("username")?.toLowerCase() || "";
      if (DEVS[username]) {
        return new Response(JSON.stringify(DEVS[username]), { status: 200 });
      }
      return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
    });
  });

  it("parses and builds multi-developer shareable URLs (2 to 4 users)", () => {
    expect(
      parseMultiCompareQueryParams(
        new URLSearchParams("user1=alice&user2=bob&user3=carol&user4=dave"),
      ),
    ).toEqual({
      usernames: ["alice", "bob", "carol", "dave"],
      invalidUsernames: [],
    });

    expect(
      parseMultiCompareQueryParams(new URLSearchParams("users=alice,bob,carol")),
    ).toEqual({
      usernames: ["alice", "bob", "carol"],
      invalidUsernames: [],
    });

    expect(
      buildMultiCompareUrlSearch("", ["alice", "bob", "carol", "dave"]),
    ).toBe("?user1=alice&user2=bob&user3=carol&user4=dave");

    expect(buildMultiCompareUrlSearch("", ["alice", "bob"])).toBe(
      "?user1=alice&user2=bob",
    );
  });

  it("restores 4 developers from URL, renders adaptive grid, combined radar, and leader-highlighted table", async () => {
    searchParamsState.query = "user1=alice&user2=bob&user3=carol&user4=dave";

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <ComparePage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("multi-profile-cards-grid")).toBeInTheDocument();
    });

    expect(screen.getByTestId("multi-profile-cards-grid").className).toContain("lg:grid-cols-4");
    expect(screen.getByText("Alice Smith")).toBeInTheDocument();
    expect(screen.getByText("Bob Jones")).toBeInTheDocument();
    expect(screen.getByText("Carol Diaz")).toBeInTheDocument();
    expect(screen.getByText("Dave Lin")).toBeInTheDocument();

    // Combined Radar receives all 4 developers
    const radar = screen.getAllByTestId("radar-compare")[0];
    expect(radar).toHaveTextContent("alice,bob,carol,dave");

    // Multi-developer metrics table highlights leaders per metric
    const table = screen.getByTestId("multi-comparison-table");
    expect(table).toHaveTextContent("Side-by-Side Metrics (4 Developers)");
    expect(screen.getByLabelText("carol leads Stars Earned")).toBeInTheDocument();
    expect(screen.getByLabelText("dave leads Total Commits")).toBeInTheDocument();
    expect(screen.getByLabelText("carol leads Dev Score")).toBeInTheDocument();
  });

  it("shows an inline error for an unknown added developer without clearing already loaded developers", async () => {
    searchParamsState.query = "user1=alice&user2=bob";

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <ComparePage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Alice Smith")).toBeInTheDocument();
      expect(screen.getByText("Bob Jones")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Add Developer \(2\/4\)/i }));
    const input3 = screen.getByPlaceholderText("GitHub username #3");
    fireEvent.change(input3, { target: { value: "ghostuser999" } });
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));

    await waitFor(() => {
      expect(
        screen.getByText(/Could not find GitHub user "ghostuser999"/i),
      ).toBeInTheDocument();
    });

    // Existing valid developers remain visible
    expect(screen.getByText("Alice Smith")).toBeInTheDocument();
    expect(screen.getByText("Bob Jones")).toBeInTheDocument();
  });
});
