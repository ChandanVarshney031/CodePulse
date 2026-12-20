import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import AdminFailedQueuesPage from "./page";

const retryMutateMock = vi.fn();
const removeMutateMock = vi.fn();
const refetchMock = vi.fn();

const mockUseCurrentUser = vi.fn();
const mockUseAdminFailedJobs = vi.fn();

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/hooks/api/use-auth", () => ({
  useCurrentUser: () => mockUseCurrentUser(),
}));

vi.mock("@/hooks/api/use-admin", () => ({
  useAdminFailedJobs: (queue: string | undefined, enabled: boolean) =>
    mockUseAdminFailedJobs(queue, enabled),
  useRetryFailedJob: () => ({
    mutate: retryMutateMock,
    isPending: false,
    variables: undefined,
  }),
  useRemoveFailedJob: () => ({
    mutate: removeMutateMock,
    isPending: false,
    variables: undefined,
  }),
}));

describe("AdminFailedQueuesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseCurrentUser.mockReturnValue({
      data: { id: "admin-1", role: "ADMIN" },
      isLoading: false,
    });
    mockUseAdminFailedJobs.mockReturnValue({
      data: {
        queues: ["github-sync", "queue-notifications-push"],
        total: 1,
        jobs: [
          {
            id: "job-42",
            queue: "github-sync",
            category: "sync",
            name: "sync-user",
            error: "Upstream timeout",
            attempts: 3,
            maxAttempts: 3,
            failedAt: "2026-12-19T12:00:00.000Z",
            idempotencyKey: "sync:github-sync:abc123",
            payloadSummary: '{"userId":"u1","accessToken":"[REDACTED]"}',
            payloadTruncated: false,
          },
        ],
      },
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: refetchMock,
    });
  });

  it("denies access to non-admin users", () => {
    mockUseCurrentUser.mockReturnValue({
      data: { id: "user-1", role: "USER" },
      isLoading: false,
    });

    render(<AdminFailedQueuesPage />);
    expect(screen.getByText("Access Denied")).toBeInTheDocument();
  });

  it("renders failed job details with masked payload and dispatches retry and remove", () => {
    render(<AdminFailedQueuesPage />);

    expect(screen.getByText("Failed Background Jobs")).toBeInTheDocument();
    expect(screen.getByText("Upstream timeout")).toBeInTheDocument();
    expect(screen.getByText(/\[REDACTED\]/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(retryMutateMock).toHaveBeenCalledWith({
      queue: "github-sync",
      jobId: "job-42",
    });

    fireEvent.click(screen.getByRole("button", { name: /Remove/i }));
    expect(removeMutateMock).toHaveBeenCalledWith({
      queue: "github-sync",
      jobId: "job-42",
    });
  });
});
