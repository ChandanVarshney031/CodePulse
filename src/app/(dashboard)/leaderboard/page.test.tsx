import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import LeaderboardPage from "./page";

const { mockFollow, mockUnfollow, mockUseFollowStatus } = vi.hoisted(() => {
  const mockFollow = vi.fn();
  const mockUnfollow = vi.fn();
  const mockUseFollowStatus = vi.fn(() => ({
    isFollowing: false,
    followersCount: 10,
    follow: mockFollow,
    unfollow: mockUnfollow,
    isPending: false,
  }));
  return { mockFollow, mockUnfollow, mockUseFollowStatus };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("react-intersection-observer", () => ({
  useInView: () => ({ ref: vi.fn(), inView: false }),
}));

vi.mock("motion/react", () => {
  const Div = ({
    children,
    initial: _i,
    animate: _a,
    exit: _e,
    transition: _t,
    layout: _l,
    ...rest
  }: React.HTMLAttributes<HTMLDivElement> & Record<string, unknown>) => <div {...rest}>{children}</div>;
  return {
    motion: { div: Div },
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  };
});

vi.mock("@/hooks/api/use-leaderboard", () => ({
  useLeaderboardInfinite: (category: string) => ({
    data: {
      pages: [
        {
          data:
            category === "trending"
              ? [
                  {
                    id: "dev-trend-1",
                    username: "rising_dev",
                    name: "Rising Developer",
                    followers: 24,
                    weeklyXpGain: 1250,
                    rankChange: 14,
                    totalStars: 80,
                    primaryLanguage: "Rust",
                  },
                ]
              : [
                  {
                    id: "dev-2",
                    username: "bob_dev",
                    name: "Bob Developer",
                    followers: 10,
                    rating: { overall: 1900, tier: "Diamond", rank: 4 },
                    stats: { streak: 9, totalStars: 120, totalCommits: 800 },
                    primaryLanguage: "TypeScript",
                  },
                ],
        },
      ],
    },
    isLoading: false,
    isError: false,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
  }),
  useUserProfileSearch: () => ({ data: null, isLoading: false }),
}));

vi.mock("@/hooks/api/use-auth", () => ({
  useCurrentUser: () => ({ data: { username: "alice_viewer" } }),
}));

vi.mock("@/hooks/api/use-friends", () => ({
  useFollowStatus: mockUseFollowStatus,
}));

vi.mock("@/components/leaderboard/leaderboard-podium", () => ({
  LeaderboardPodium: () => <div data-testid="podium" />,
}));

vi.mock("@/components/ui/back-to-top", () => ({
  BackToTop: () => null,
}));

describe("LeaderboardPage FollowButton race condition and error rollback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseFollowStatus.mockReturnValue({
      isFollowing: false,
      followersCount: 10,
      follow: mockFollow,
      unfollow: mockUnfollow,
      isPending: false,
    });
  });

  function openDeveloperModal() {
    render(<LeaderboardPage />);
    fireEvent.click(screen.getByText("Bob Developer"));
  }

  it("ignores rapid duplicate clicks while follow request is in flight", () => {
    openDeveloperModal();

    const followBtn = screen.getByRole("button", { name: /^Follow$/i });
    fireEvent.click(followBtn);
    fireEvent.click(followBtn);

    expect(mockFollow).toHaveBeenCalledTimes(1);
    expect(screen.getByText("11 followers")).toBeInTheDocument();
  });

  it("rolls back optimistic follow state and follower count when mutation fails", () => {
    openDeveloperModal();

    const followBtn = screen.getByRole("button", { name: /^Follow$/i });
    fireEvent.click(followBtn);

    expect(screen.getByText("Following")).toBeInTheDocument();
    expect(screen.getByText("11 followers")).toBeInTheDocument();

    const options = mockFollow.mock.calls[0][1] as { onError?: () => void; onSettled?: () => void };
    act(() => {
      options.onError?.();
      options.onSettled?.();
    });

    expect(screen.getByText("Follow")).toBeInTheDocument();
    expect(screen.getByText("10 followers")).toBeInTheDocument();
  });

  it("exposes accessible dialog semantics and closes on Escape", () => {
    openDeveloperModal();

    const dialog = screen.getByRole("dialog", { name: "Bob Developer" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("button", { name: "Close modal" })).toHaveFocus();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("switches to the Trending tab and shows weekly XP and rank change", () => {
    render(<LeaderboardPage />);

    const trendingTab = screen.getByRole("tab", { name: /Trending/i });
    fireEvent.click(trendingTab);

    expect(screen.getByText("Rising Developer")).toBeInTheDocument();
    expect(screen.getByTestId("trending-xp-gain")).toHaveTextContent("+1,250 XP");
    expect(screen.getByTestId("trending-rank-change")).toHaveTextContent("▲ +14");
  });
});
