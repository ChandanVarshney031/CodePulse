import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ComparePage from "./page";
import {
  buildCompareUrlSearch,
  parseCompareQueryParams,
  reconcileRecentComparisons,
} from "./compare-url";

const searchParamsState = vi.hoisted(() => ({
  query: "user1=alice&user2=bob",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(searchParamsState.query),
}));

vi.mock("motion/react", () => ({
  motion: {
    div: ({
      children,
      animate,
      ...rest
    }: React.HTMLAttributes<HTMLDivElement> & {
      initial?: unknown;
      animate?: { flexGrow?: number; width?: string };
      transition?: unknown;
    }) => {
      const domProps = { ...rest };
      delete domProps.initial;
      delete domProps.transition;
      return (
        <div
          data-animate-flex-grow={
            typeof animate?.flexGrow === "number" ? String(animate.flexGrow) : undefined
          }
          data-animate-width={animate?.width}
          {...domProps}
        >
          {children}
        </div>
      );
    },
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
  RadarCompareChart: () => <div data-testid="radar-compare" />,
}));
vi.mock("@/components/compare/head-to-head-card", () => ({
  HeadToHeadCard: () => <div data-testid="head-to-head" />,
}));
vi.mock("@/components/compare/comparison-metrics-table", () => ({
  ComparisonMetricsTable: () => <div data-testid="metrics-table" />,
}));
vi.mock("@/components/compare/compare-share-card", () => ({
  CompareShareCard: () => null,
}));
vi.mock("@/components/compare/radar-export-modal", () => ({
  RadarExportModal: () => null,
}));

const alicePayload = {
  id: "1",
  username: "alice",
  name: "Alice Smith",
  avatar: "https://example.com/alice.png",
  bio: "Building tools",
  location: "NYC",
  joinedAt: "2020",
  score: 92,
  persona: { title: "Night Owl", iconName: "Moon", type: "emerald" },
  habit: { title: "Midnight Committer", iconName: "Moon" },
  globalRank: { title: "Top 1%", percentile: 99, color: "text-emerald-400" },
  frameworks: { React: 80 },
  topLanguages: [{ name: "TypeScript", count: 40 }],
  stats: {
    totalCommits: 1200,
    totalPRs: 90,
    totalReviews: 30,
    totalIssues: 25,
    totalStars: 500,
    followers: 300,
    streak: 14,
    repos: 35,
    peakStreak: 45,
    linesAdded: 10000,
    linesDeleted: 2000,
  },
};

const bobPayload = {
  ...alicePayload,
  id: "2",
  username: "bob",
  name: "Bob Jones",
  avatar: "https://example.com/bob.png",
  score: 75,
  stats: {
    totalCommits: 400,
    totalPRs: 20,
    totalReviews: 10,
    totalIssues: 5,
    totalStars: 120,
    followers: 80,
    streak: 5,
    repos: 12,
    peakStreak: 18,
    linesAdded: 4000,
    linesDeleted: 900,
  },
};

describe("ComparePage hoisted ProfileCard & StatBar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    searchParamsState.query = "user1=alice&user2=bob";
    window.history.replaceState = vi.fn();
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes("username=bob") ? bobPayload : alicePayload;
      return new Response(JSON.stringify(body), { status: 200 });
    });
  });

  it("renders comparison cards and keeps ProfileCard DOM nodes mounted across parent input updates", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <ComparePage />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Alice Smith")).toBeInTheDocument();
      expect(screen.getByText("Bob Jones")).toBeInTheDocument();
    });

    expect(screen.getByText("Stats Showdown")).toBeInTheDocument();
    const aliceHeadingBefore = screen.getByText("Alice Smith");

    const input1 = screen.getByPlaceholderText("GitHub username #1");
    fireEvent.change(input1, { target: { value: "alice-updated" } });

    // Hoisted ProfileCard preserves the exact DOM element across parent re-renders
    expect(screen.getByText("Alice Smith")).toBe(aliceHeadingBefore);
  });

  it("clamps StatBar percentages and keeps min-w-[4px] neutral 50/50 track when values are 0 or skewed", async () => {
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes("username=bob")
        ? {
            ...bobPayload,
            stats: {
              ...bobPayload.stats,
              streak: 0,
              totalIssues: 0,
              totalStars: 500000,
            },
          }
        : {
            ...alicePayload,
            stats: {
              ...alicePayload.stats,
              streak: 0,
              totalIssues: -10,
              totalStars: 0,
            },
          };
      return new Response(JSON.stringify(body), { status: 200 });
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <ComparePage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Current Streak")).toBeInTheDocument();
    });

    const zeroBar = container.querySelector('[data-stat-bar="Current Streak"]');
    const zeroSegments = zeroBar?.querySelectorAll("[data-pct]");
    expect(zeroSegments?.[0]?.getAttribute("data-pct")).toBe("50");
    expect(zeroSegments?.[1]?.getAttribute("data-pct")).toBe("50");
    expect(zeroSegments?.[0]?.getAttribute("data-animate-flex-grow")).toBe("50");
    expect(zeroSegments?.[1]?.getAttribute("data-animate-flex-grow")).toBe("50");
    expect(zeroSegments?.[0]?.getAttribute("data-animate-width")).toBeNull();
    expect(zeroSegments?.[0]?.getAttribute("style")).toBeNull();
    expect(zeroSegments?.[0]?.className).toContain("min-w-[4px]");
    expect(zeroSegments?.[0]?.className).toContain("basis-0");

    const skewedBar = container.querySelector('[data-stat-bar="Stars"]');
    const skewedSegments = skewedBar?.querySelectorAll("[data-pct]");
    expect(skewedSegments?.[0]?.getAttribute("data-pct")).toBe("0");
    expect(skewedSegments?.[1]?.getAttribute("data-pct")).toBe("100");
    expect(skewedSegments?.[0]?.getAttribute("data-animate-flex-grow")).toBe("0");
    expect(skewedSegments?.[1]?.getAttribute("data-animate-flex-grow")).toBe("100");
    expect(skewedSegments?.[0]?.getAttribute("data-animate-width")).toBeNull();
    expect(skewedSegments?.[0]?.className).toContain("min-w-[4px]");

    const negativeBar = container.querySelector('[data-stat-bar="Issues"]');
    const negativeSegments = negativeBar?.querySelectorAll("[data-pct]");
    expect(negativeSegments?.[0]?.getAttribute("data-pct")).toBe("50");
    expect(negativeSegments?.[1]?.getAttribute("data-pct")).toBe("50");
    expect(negativeSegments?.[0]?.getAttribute("data-animate-flex-grow")).toBe("50");
    expect(negativeSegments?.[1]?.getAttribute("data-animate-flex-grow")).toBe("50");
  });
});

describe("ComparePage URL query params, validation & Recent Comparisons (#7823)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    searchParamsState.query = "";
    window.history.replaceState = vi.fn();
  });

  it("parses and builds canonical ?user1=&user2= URLs while validating usernames", () => {
    expect(
      parseCompareQueryParams(new URLSearchParams("user1=alice&user2=bob")),
    ).toEqual({
      user1: "alice",
      user2: "bob",
      invalidUsernames: [],
    });

    expect(
      parseCompareQueryParams(new URLSearchParams("user1=../bad&user2=-nope")),
    ).toEqual({
      user1: "../bad",
      user2: "-nope",
      invalidUsernames: ["../bad", "-nope"],
    });

    expect(
      buildCompareUrlSearch("tab=stats&dev1=old1&u2=old2", "carol", "dave"),
    ).toBe("?tab=stats&user1=carol&user2=dave");
  });

  it("updates URL without reload when changing users, swapping, or selecting Recent Comparisons", async () => {
    searchParamsState.query = "user1=alice&user2=bob";
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("username=carol")) {
        return new Response(
          JSON.stringify({ ...alicePayload, id: "3", username: "carol", name: "Carol Diaz" }),
          { status: 200 },
        );
      }
      const body = url.includes("username=bob") ? bobPayload : alicePayload;
      return new Response(JSON.stringify(body), { status: 200 });
    });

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

    // Recent Comparisons was populated
    expect(screen.getByText("Recent Comparisons")).toBeInTheDocument();
    expect(window.history.replaceState).toHaveBeenCalledWith(
      null,
      "",
      "?user1=alice&user2=bob",
    );

    // Swap developers updates URL without full reload
    fireEvent.click(
      screen.getByRole("button", { name: "Swap Developer 1 and Developer 2" }),
    );
    expect(window.history.replaceState).toHaveBeenLastCalledWith(
      null,
      "",
      "?user1=bob&user2=alice",
    );

    // Change user #1 and click Compare -> fetches carol and updates URL
    const input1 = screen.getByPlaceholderText("GitHub username #1");
    fireEvent.change(input1, { target: { value: "carol" } });
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));

    await waitFor(() => {
      expect(screen.getByText("Carol Diaz")).toBeInTheDocument();
    });
    expect(window.history.replaceState).toHaveBeenLastCalledWith(
      null,
      "",
      "?user1=carol&user2=alice",
    );

    // Clicking a Recent Comparison entry restores it and updates URL
    const recentBtn = screen.getAllByRole("button").find(
      (btn) => btn.textContent?.trim() === "alice vs bob",
    );
    expect(recentBtn).toBeDefined();
    fireEvent.click(recentBtn!);

    await waitFor(() => {
      expect(screen.getByText("Alice Smith")).toBeInTheDocument();
      expect(screen.getByText("Bob Jones")).toBeInTheDocument();
    });
    expect(window.history.replaceState).toHaveBeenLastCalledWith(
      null,
      "",
      "?user1=alice&user2=bob",
    );
  });

  it("shows a clear message when URL contains invalid usernames without calling API", async () => {
    searchParamsState.query = "user1=../evil&user2=bob";
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy;

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <ComparePage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Invalid GitHub username in URL: "\.\.\/evil"/i),
      ).toBeInTheDocument();
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows a clear message naming missing GitHub usernames when API returns 404", async () => {
    searchParamsState.query = "user1=alice&user2=ghostuser999";
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("username=ghostuser999")) {
        return new Response(JSON.stringify({ error: "Not found" }), {
          status: 404,
        });
      }
      return new Response(JSON.stringify(alicePayload), { status: 200 });
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <ComparePage />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Could not find GitHub user "ghostuser999"/i),
      ).toBeInTheDocument();
    });
  });

  it("displays excluded repository count and lets users toggle including forks & archived repos (#8649)", async () => {
    searchParamsState.query = "user1=alice&user2=bob";
    const seenUrls: string[] = [];

    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      seenUrls.push(url);
      const includeExcluded = url.includes("includeExcluded=true");
      const base = url.includes("username=bob") ? bobPayload : alicePayload;

      return new Response(
        JSON.stringify({
          ...base,
          stats: {
            ...base.stats,
            repos: includeExcluded ? 20 : 12,
          },
          repoFilter: {
            excludedCount: includeExcluded ? 0 : 2,
            excludedBreakdown: includeExcluded
              ? { forks: 0, archived: 0, templates: 0 }
              : { forks: 1, archived: 1, templates: 0 },
            includeForks: includeExcluded,
            includeArchived: includeExcluded,
            includeTemplates: includeExcluded,
          },
        }),
        { status: 200 },
      );
  it("lazily updates recent comparisons when a renamed account redirects or prunes 404 entries (#8653)", async () => {
    expect(
      reconcileRecentComparisons(
        [
          { u1: "old-alice", u2: "bob" },
          { u1: "old-alice", u2: "carol" },
          { u1: "vanished", u2: "bob" },
        ],
        {
          renames: { "old-alice": "new-alice" },
          removed: ["vanished"],
          prepend: { u1: "new-alice", u2: "bob" },
        },
      ),
    ).toEqual([
      { u1: "new-alice", u2: "bob" },
      { u1: "new-alice", u2: "carol" },
    ]);

    localStorage.setItem(
      "codepulse_recent_comparisons",
      JSON.stringify([
        { u1: "old-alice", u2: "bob" },
        { u1: "old-alice", u2: "carol" },
      ]),
    );
    searchParamsState.query = "";

    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("username=old-alice")) {
        return new Response(
          JSON.stringify({ ...alicePayload, username: "new-alice", name: "Alice Renamed" }),
          { status: 200 },
        );
      }
      if (url.includes("username=vanished")) {
        return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
      }
      return new Response(JSON.stringify(bobPayload), { status: 200 });
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <ComparePage />
      </QueryClientProvider>,
    );

    const banner = await screen.findByTestId("repo-filter-banner");
    expect(banner).toHaveTextContent(
      "4 forked, archived, or template repositories excluded from totals.",
    );

    const toggle = screen.getByRole("switch", {
      name: /Include forks & archived/i,
    });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(seenUrls.some((u) => u.includes("includeExcluded=true"))).toBe(true);
    });

    const updatedToggle = screen.getByRole("switch", {
      name: /Exclude forks & archived/i,
    });
    expect(updatedToggle).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("repo-filter-banner")).toHaveTextContent(
      "Including forks, archived, and template repositories in totals.",
    const recentBtn = screen.getAllByRole("button").find(
      (btn) => btn.textContent?.trim() === "old-alice vs bob",
    );
    expect(recentBtn).toBeDefined();
    fireEvent.click(recentBtn!);

    await waitFor(() => {
      expect(screen.getByText("Alice Renamed")).toBeInTheDocument();
    });

    // Both stored entries referencing old-alice were lazily updated to new-alice
    const stored = JSON.parse(localStorage.getItem("codepulse_recent_comparisons") || "[]");
    expect(stored).toEqual([
      { u1: "new-alice", u2: "bob" },
      { u1: "new-alice", u2: "carol" },
    ]);
    expect(window.history.replaceState).toHaveBeenLastCalledWith(
      null,
      "",
      "?user1=new-alice&user2=bob",
    );
  });
});
