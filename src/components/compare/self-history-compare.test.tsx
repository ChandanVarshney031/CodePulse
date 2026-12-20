import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SelfHistoryCompare } from "./self-history-compare";
import {
  computeSnapshotMetricDeltas,
  formatSnapshotDelta,
  type SnapshotComparisonResponse,
} from "./snapshot-deltas";

const mockGet = vi.fn();
const mockPut = vi.fn();
const mockPost = vi.fn();
const mockDelete = vi.fn();
let mockUser: { id: string; username: string } | null = {
  id: "u1",
  username: "octocat",
};

vi.mock("echarts-for-react", () => ({
  default: ({ option }: { option: { xAxis?: { data?: string[] }; series?: { name?: string; data?: number[] }[] } }) => (
    <div
      data-testid="mock-echarts"
      data-series-name={option?.series?.[0]?.name ?? ""}
      data-points={JSON.stringify(option?.series?.[0]?.data ?? [])}
      data-dates={JSON.stringify(option?.xAxis?.data ?? [])}
    />
  ),
}));

vi.mock("@/hooks/api/use-auth", () => ({
  useCurrentUser: () => ({ data: mockUser, isLoading: false }),
}));

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    get: (...args: unknown[]) => mockGet(...args),
    put: (...args: unknown[]) => mockPut(...args),
    post: (...args: unknown[]) => mockPost(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
  extractData: <T,>(res: { data?: { data?: T } }) => (res?.data?.data ?? res?.data) as T,
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
}));

const sampleComparison = (overrides: Partial<SnapshotComparisonResponse> = {}): SnapshotComparisonResponse => ({
  enabled: true,
  hasCapturedToday: false,
  periodDays: 30,
  baselineSnapshot: {
    id: "snap_1",
    userId: "u1",
    snapshotDay: "2026-11-20",
    version: 1,
    score: 70,
    totalCommits: 120,
    totalPRs: 10,
    totalIssues: 4,
    totalReviews: 8,
    totalStars: 25,
    totalRepos: 6,
    followers: 15,
    streak: 3,
    peakStreak: 12,
    xp: 1200,
    rank: 20,
    capturedAt: "2026-11-20T01:00:00.000Z",
  },
  latestSnapshot: {
    id: "snap_2",
    userId: "u1",
    snapshotDay: "2026-12-10",
    version: 1,
    score: 84,
    totalCommits: 180,
    totalPRs: 16,
    totalIssues: 6,
    totalReviews: 14,
    totalStars: 40,
    totalRepos: 8,
    followers: 21,
    streak: 10,
    peakStreak: 12,
    xp: 1800,
    rank: 8,
    capturedAt: "2026-12-10T01:00:00.000Z",
  },
  currentMetrics: {
    score: 84,
    totalCommits: 180,
    totalPRs: 16,
    totalIssues: 6,
    totalReviews: 14,
    totalStars: 40,
    totalRepos: 8,
    followers: 21,
    streak: 10,
    peakStreak: 12,
    xp: 1800,
    rank: 8,
  },
  deltas: computeSnapshotMetricDeltas(
    {
      score: 84,
      totalCommits: 180,
      totalPRs: 16,
      totalIssues: 6,
      totalReviews: 14,
      totalStars: 40,
      totalRepos: 8,
      followers: 21,
      streak: 10,
      peakStreak: 12,
      xp: 1800,
      rank: 8,
    },
    {
      score: 70,
      totalCommits: 120,
      totalPRs: 10,
      totalIssues: 4,
      totalReviews: 8,
      totalStars: 25,
      totalRepos: 6,
      followers: 15,
      streak: 3,
      peakStreak: 12,
      xp: 1200,
      rank: 20,
    },
  ),
  series: [
    {
      id: "snap_1",
      userId: "u1",
      snapshotDay: "2026-11-20",
      version: 1,
      score: 70,
      totalCommits: 120,
      totalPRs: 10,
      totalIssues: 4,
      totalReviews: 8,
      totalStars: 25,
      totalRepos: 6,
      followers: 15,
      streak: 3,
      peakStreak: 12,
      xp: 1200,
      rank: 20,
      capturedAt: "2026-11-20T01:00:00.000Z",
    },
    {
      id: "snap_2",
      userId: "u1",
      snapshotDay: "2026-12-10",
      version: 1,
      score: 84,
      totalCommits: 180,
      totalPRs: 16,
      totalIssues: 6,
      totalReviews: 14,
      totalStars: 40,
      totalRepos: 8,
      followers: 21,
      streak: 10,
      peakStreak: 12,
      xp: 1800,
      rank: 8,
      capturedAt: "2026-12-10T01:00:00.000Z",
    },
  ],
  ...overrides,
});

describe("SelfHistoryCompare & snapshot-deltas (#8658)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: "u1", username: "octocat" };
    mockGet.mockResolvedValue({ data: { data: sampleComparison() } });
    mockPut.mockResolvedValue({ data: { data: { enabled: false } } });
    mockPost.mockResolvedValue({
      data: { data: { created: true, alreadyExistsToday: false } },
    });
    mockDelete.mockResolvedValue({ data: { data: { deleted: true, deletedCount: 2 } } });
  });

  it("formats rank improvements (lower numeric rank) as positive progress", () => {
    const rankFmt = formatSnapshotDelta(
      { current: 8, baseline: 20, delta: -12, percentChange: -60 },
      { lowerIsBetter: true },
    );
    expect(rankFmt.isImprovement).toBe(true);
    expect(rankFmt.deltaText).toBe("-12");
    expect(rankFmt.percentText).toBe("-60%");
  });

  it("shows sign-in notice when visitor is not authenticated", () => {
    mockUser = null;
    render(<SelfHistoryCompare />);
    expect(screen.getByText(/Track Your Personal Progress/i)).toBeInTheDocument();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("renders metric deltas, trend chart, and allows switching period windows", async () => {
    render(<SelfHistoryCompare />);

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith("/users/snapshots/compare?days=30");
    });

    expect(screen.getByTestId("delta-card-score")).toHaveTextContent("+14 (+20%)");
    expect(screen.getByTestId("delta-card-totalCommits")).toHaveTextContent("+60 (+50%)");
    expect(screen.getByTestId("snapshot-trend-chart")).toBeInTheDocument();

    const chartEl = screen.getByTestId("mock-echarts");
    expect(chartEl.getAttribute("data-dates")).toBe('["2026-11-20","2026-12-10"]');
    expect(chartEl.getAttribute("data-points")).toBe("[70,84]");

    fireEvent.click(screen.getByRole("button", { name: "90 Days" }));
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith("/users/snapshots/compare?days=90");
    });
  });

  it("supports capturing today snapshot and disables duplicate captures when captured today", async () => {
    mockGet
      .mockResolvedValueOnce({ data: { data: sampleComparison({ hasCapturedToday: false }) } })
      .mockResolvedValueOnce({ data: { data: sampleComparison({ hasCapturedToday: true }) } });

    render(<SelfHistoryCompare />);

    const captureBtn = await screen.findByRole("button", {
      name: /Capture Today's Snapshot/i,
    });
    expect(captureBtn).not.toBeDisabled();

    fireEvent.click(captureBtn);
    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith("/users/snapshots");
    });

    const capturedBtn = await screen.findByRole("button", {
      name: /Captured Today/i,
    });
    expect(capturedBtn).toBeDisabled();
  });

  it("allows deleting individual snapshots and bulk deleting all snapshots", async () => {
    render(<SelfHistoryCompare />);

    const deleteSingleBtn = await screen.findByRole("button", {
      name: "Delete snapshot 2026-11-20",
    });
    fireEvent.click(deleteSingleBtn);

    await waitFor(() => {
      expect(mockDelete).toHaveBeenCalledWith("/users/snapshots/snap_1");
    });

    fireEvent.click(screen.getByRole("button", { name: /Delete All Snapshots/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm Delete All/i }));

    await waitFor(() => {
      expect(mockDelete).toHaveBeenCalledWith("/users/snapshots");
    });
  });
});
