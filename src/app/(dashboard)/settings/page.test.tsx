import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import SettingsPage from "./page";
import { buildUserDataExport, downloadUserDataExport } from "@/lib/data-export";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({
    resolvedTheme: "dark",
    setTheme: vi.fn(),
  }),
}));

vi.mock("@/lib/data-export", () => ({
  buildUserDataExport: vi.fn(() => ({ exportDate: "2026-12-17", schemaVersion: "1.0.0" })),
  downloadUserDataExport: vi.fn(() => ({ filename: "export.json", fileSize: 100, formattedSize: "100 B" })),
}));

vi.mock("@/components/settings/sound-settings-card", () => ({
  SoundSettingsCard: () => <div />,
}));
vi.mock("@/components/settings/webhook-dashboard", () => ({
  WebhookDashboardSection: () => <div />,
}));
vi.mock("@/components/settings/active-sessions-table", () => ({
  ActiveSessionsTable: () => <div />,
}));
vi.mock("@/components/settings/database-preferences-tab", () => ({
  DatabasePreferencesTab: () => <div />,
}));
vi.mock("@/components/settings/discord-integration-card", () => ({
  DiscordIntegrationCard: () => <div data-testid="discord-integration-card" />,
}));

vi.mock("@/hooks/api/use-auth", () => ({
  useCurrentUser: () => ({
    data: {
      id: "u1",
      username: "settings-dev",
      name: "Settings Dev",
      avatar: null,
      bio: null,
      rating: { overall: 1420 },
      stats: { totalCommits: 88, totalStars: 15 },
      repositories: [],
    },
    isLoading: false,
  }),
}));

vi.mock("@/hooks/api/use-settings", () => ({
  useUpdateProfile: () => ({ mutate: vi.fn(), isPending: false }),
  useUserPreferences: () => ({
    preferences: {
      appearance: {
        theme: "dark",
        accentColor: "purple",
        colorVision: "normal",
        developerTheme: "default",
        customAccentHex: null,
        compactMode: false,
        reducedMotion: false,
      },
      notifications: {
        battleChallenges: true,
        streakReminders: true,
        achievements: true,
        leaderboardUpdates: false,
        weeklyDigest: true,
      },
      privacy: {
        publicProfile: true,
        showRating: true,
        showActivity: true,
      },
      defaultLandingTab: "dashboard",
    },
    isLoaded: true,
    lastSaved: null,
    updateAppearance: vi.fn(),
    updateNotifications: vi.fn(),
    resetToDefaults: vi.fn(),
  }),
  DEFAULT_APPEARANCE_PREFERENCES: {},
  DEFAULT_NOTIFICATION_PREFERENCES: {},
}));

describe("SettingsPage (#7837)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("normalizes partial UserRatingSummary and DeveloperStats before calling buildUserDataExport", async () => {
    render(<SettingsPage />);

    fireEvent.click(screen.getByRole("tab", { name: /Privacy & Security/i }));
    fireEvent.click(screen.getByRole("button", { name: /Export All My Data/i }));

    await waitFor(() => {
      expect(buildUserDataExport).toHaveBeenCalledWith(
        expect.objectContaining({
          rating: expect.objectContaining({
            overall: 1420,
            level: 1,
            tier: "Bronze",
            growthScore: 0,
          }),
          stats: expect.objectContaining({
            totalCommits: 88,
            totalStars: 15,
            totalPRs: 0,
            streak: 0,
          }),
        }),
      );
      expect(downloadUserDataExport).toHaveBeenCalled();
    });
  });
});
