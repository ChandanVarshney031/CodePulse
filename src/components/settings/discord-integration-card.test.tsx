import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { DiscordIntegrationCard } from "./discord-integration-card";

const mutateStartMock = vi.fn();
const mutateRevokeMock = vi.fn();

const hookState = {
  linked: false,
  discordUsername: undefined as string | undefined,
  discordGlobalName: undefined as string | undefined,
  isLoading: false,
};

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/hooks/api/use-auth", () => ({
  useHasAuthToken: () => true,
}));

vi.mock("@/hooks/api/use-discord-integration", () => ({
  useDiscordIntegrationStatus: () => ({
    data: hookState.linked
      ? {
          linked: true,
          discordUserId: "123456789012345678",
          discordUsername: hookState.discordUsername,
          discordGlobalName: hookState.discordGlobalName,
        }
      : { linked: false },
    isLoading: hookState.isLoading,
  }),
  useStartDiscordOAuth: () => ({
    mutateAsync: mutateStartMock,
    isPending: false,
  }),
  useRevokeDiscordIntegration: () => ({
    mutateAsync: mutateRevokeMock,
    isPending: false,
  }),
}));

describe("DiscordIntegrationCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hookState.linked = false;
    hookState.discordUsername = undefined;
    hookState.discordGlobalName = undefined;
    hookState.isLoading = false;
  });

  it("renders Connect Discord button when unlinked and starts OAuth flow", async () => {
    const assignMock = vi.fn();
    Object.defineProperty(window, "location", {
      writable: true,
      value: { ...window.location, assign: assignMock },
    });

    mutateStartMock.mockResolvedValueOnce({
      authorizeUrl: "https://discord.com/oauth2/authorize?client_id=123",
      state: "state-1",
      expiresIn: 300,
    });

    render(<DiscordIntegrationCard />);

    const connectBtn = screen.getByRole("button", { name: /Connect Discord/i });
    fireEvent.click(connectBtn);

    await waitFor(() => {
      expect(mutateStartMock).toHaveBeenCalledTimes(1);
      expect(assignMock).toHaveBeenCalledWith(
        "https://discord.com/oauth2/authorize?client_id=123",
      );
    });
  });

  it("shows linked Discord handle and revokes linking when Disconnect is clicked", async () => {
    hookState.linked = true;
    hookState.discordUsername = "octodev";
    hookState.discordGlobalName = "Octo Dev";
    mutateRevokeMock.mockResolvedValueOnce({ linked: false, revoked: true });

    render(<DiscordIntegrationCard />);

    expect(screen.getByText(/Octo Dev \(@octodev\)/i)).toBeInTheDocument();
    const disconnectBtn = screen.getByRole("button", { name: /Disconnect/i });
    fireEvent.click(disconnectBtn);

    await waitFor(() => {
      expect(mutateRevokeMock).toHaveBeenCalledTimes(1);
    });
  });
});
