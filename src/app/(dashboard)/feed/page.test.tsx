import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SocialFeedPage from "./page";
import { apiClient } from "@/lib/api-client";

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("SocialFeedPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("surfaces error state with retry button instead of fake items when API fails", async () => {
    vi.mocked(apiClient.get).mockRejectedValueOnce(new Error("Network error"));

    renderWithQuery(<SocialFeedPage />);

    await waitFor(() => {
      expect(screen.getByText("Unable to Load Social Feed")).toBeInTheDocument();
    });
    expect(screen.queryByText(/Git Titan/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("paginates feed results via Next and Previous controls", async () => {
    vi.mocked(apiClient.get)
      .mockResolvedValueOnce({
        data: {
          followingCount: 2,
          total: 20,
          items: [
            {
              id: "item-1",
              type: "ACHIEVEMENT",
              title: "Page 1 Event",
              description: "First page item",
              createdAt: new Date().toISOString(),
              user: { id: "u1", username: "alice", name: "Alice", avatar: "https://github.com/alice.png" },
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: {
          followingCount: 2,
          total: 20,
          items: [
            {
              id: "item-2",
              type: "ACHIEVEMENT",
              title: "Page 2 Event",
              description: "Second page item",
              createdAt: new Date().toISOString(),
              user: { id: "u2", username: "bob", name: "Bob", avatar: "https://github.com/bob.png" },
            },
          ],
        },
      });

    renderWithQuery(<SocialFeedPage />);

    await waitFor(() => {
      expect(screen.getByText("Page 1 Event")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => {
      expect(screen.getByText("Page 2 Event")).toBeInTheDocument();
    });
    expect(apiClient.get).toHaveBeenLastCalledWith("/friends/feed?limit=15&offset=15");
  });
});
