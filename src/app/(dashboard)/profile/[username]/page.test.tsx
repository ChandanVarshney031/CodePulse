import { Suspense } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import PublicProfilePage from "./page";

const mockPush = vi.fn();
const mockUsePublicUserProfile = vi.fn();
const mockUseCurrentUser = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("motion/react", () => ({
  motion: {
    div: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
      <div {...props}>{children}</div>
    ),
  },
}));

vi.mock("@/hooks/api/use-user-profile", () => ({
  usePublicUserProfile: (username: string) => mockUsePublicUserProfile(username),
}));

vi.mock("@/hooks/api/use-auth", () => ({
  useCurrentUser: () => mockUseCurrentUser(),
}));

vi.mock("@/components/animations/animated-counter", () => ({
  AnimatedCounter: ({ value }: { value: number }) => <span>{value}</span>,
  AnimatedProgress: () => <div />,
}));

vi.mock("@/components/animations/page-transition", () => ({
  StaggerContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  StaggerItem: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/charts/language-distribution", () => ({
  LanguageDistribution: () => <div data-testid="language-distribution" />,
}));

vi.mock("@/components/charts/contribution-heatmap", () => ({
  ContributionHeatmap: () => <div data-testid="contribution-heatmap" />,
}));

vi.mock("@/components/profile/follow-button", () => ({
  FollowButton: ({
    initialFollowersCount,
    onFollowChange,
  }: {
    initialFollowersCount: number;
    onFollowChange?: (following: boolean, count: number) => void;
  }) => (
    <button
      type="button"
      data-testid="follow-toggle"
      onClick={() => onFollowChange?.(true, initialFollowersCount + 1)}
    >
      Follow
    </button>
  ),
}));

function makeFulfilledPromise<T>(value: T): Promise<T> {
  const promise = Promise.resolve(value) as Promise<T> & { status?: string; value?: T };
  promise.status = "fulfilled";
  promise.value = value;
  return promise;
}

describe("PublicProfilePage hook order and follower count state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseCurrentUser.mockReturnValue({ data: { username: "viewer" } });
  });

  it("maintains consistent hook order across loading, not-found, and loaded transitions", () => {
    const params = makeFulfilledPromise({ username: "alice" });

    mockUsePublicUserProfile.mockReturnValue({ data: undefined, isLoading: true });
    const { rerender } = render(
      <Suspense fallback={<div>loading-fallback</div>}>
        <PublicProfilePage params={params} />
      </Suspense>
    );

    mockUsePublicUserProfile.mockReturnValue({ data: null, isLoading: false });
    rerender(
      <Suspense fallback={<div>loading-fallback</div>}>
        <PublicProfilePage params={params} />
      </Suspense>
    );
    expect(screen.getByText("Developer Not Found")).toBeInTheDocument();

    mockUsePublicUserProfile.mockReturnValue({
      isLoading: false,
      data: {
        id: "u1",
        username: "alice",
        name: "Alice Dev",
        stats: { followers: 42 },
        rating: { overall: 1850, tier: "Gold" },
      },
    });
    rerender(
      <Suspense fallback={<div>loading-fallback</div>}>
        <PublicProfilePage params={params} />
      </Suspense>
    );

    expect(screen.getByText("Alice Dev")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
  });

  it("scopes follower count updates to the active username without leaking across profile switches", () => {
    const aliceParams = makeFulfilledPromise({ username: "alice" });
    mockUsePublicUserProfile.mockReturnValue({
      isLoading: false,
      data: {
        id: "u1",
        username: "alice",
        name: "Alice Dev",
        stats: { followers: 10 },
        rating: { overall: 1500, tier: "Silver" },
      },
    });

    const { rerender } = render(
      <Suspense fallback={<div>loading-fallback</div>}>
        <PublicProfilePage params={aliceParams} />
      </Suspense>
    );

    fireEvent.click(screen.getByTestId("follow-toggle"));
    expect(screen.getByText("11")).toBeInTheDocument();

    const bobParams = makeFulfilledPromise({ username: "bob" });
    mockUsePublicUserProfile.mockReturnValue({
      isLoading: false,
      data: {
        id: "u2",
        username: "bob",
        name: "Bob Dev",
        stats: { followers: 25 },
        rating: { overall: 1600, tier: "Gold" },
      },
    });

    rerender(
      <Suspense fallback={<div>loading-fallback</div>}>
        <PublicProfilePage params={bobParams} />
      </Suspense>
    );

    expect(screen.getByText("Bob Dev")).toBeInTheDocument();
    expect(screen.getByText("25")).toBeInTheDocument();
  });

  it("coalesces missing overall rating to 0 and renders contribution heatmap safely (#7835)", () => {
    const charlieParams = makeFulfilledPromise({ username: "charlie" });
    mockUsePublicUserProfile.mockReturnValue({
      isLoading: false,
      data: {
        id: "u3",
        username: "charlie",
        name: "Charlie Dev",
        stats: {
          followers: 5,
          contributionData: [{ date: "2026-12-01", count: 4, level: 2 }],
        },
        rating: { tier: "Bronze" },
      },
    });

    render(
      <Suspense fallback={<div>loading-fallback</div>}>
        <PublicProfilePage params={charlieParams} />
      </Suspense>
    );

    expect(screen.getByText("Charlie Dev")).toBeInTheDocument();
    expect(screen.getByTestId("contribution-heatmap")).toBeInTheDocument();
    expect(screen.getAllByText("0").length).toBeGreaterThan(0);
  });
});
