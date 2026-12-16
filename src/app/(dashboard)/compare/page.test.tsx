import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ComparePage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("user1=alice&user2=bob"),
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
