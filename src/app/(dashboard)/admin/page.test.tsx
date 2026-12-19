import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import AdminHealthPage from "./page";

const refetchMock = vi.fn();
const mutateMock = vi.fn();

const mockUseCurrentUser = vi.fn();
const mockUseAdminHealth = vi.fn();
const mockUseAdminConfig = vi.fn();

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@/hooks/api/use-auth", () => ({
  useCurrentUser: () => mockUseCurrentUser(),
}));

vi.mock("@/hooks/api/use-admin", () => ({
  useAdminHealth: (enabled: boolean) => mockUseAdminHealth(enabled),
  useAdminConfig: (enabled: boolean) => mockUseAdminConfig(enabled),
  useToggleMaintenance: () => ({
    mutate: mutateMock,
    isPending: false,
  }),
}));

describe("AdminHealthPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    refetchMock.mockResolvedValue({ error: null });
    mockUseCurrentUser.mockReturnValue({
      data: { id: "u1", role: "ADMIN" },
      isLoading: false,
    });
    mockUseAdminHealth.mockReturnValue({
      data: {
        status: "HEALTHY",
        maintenanceMode: false,
        updatedAt: "2026-12-18T00:00:00.000Z",
        database: { status: "Connected", latencyMs: 6 },
        cache: { status: "Operational", detail: "Redis Cluster Ready" },
        memory: { usedMb: 128, totalMb: 512, percentUsed: 25 },
        api: { uptimeSeconds: 360, status: "Healthy" },
        services: [
          {
            name: "PostgreSQL Primary Database",
            status: "Healthy",
            detail: "6ms latency",
          },
        ],
      },
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: refetchMock,
    });
    mockUseAdminConfig.mockReturnValue({
      data: { ELO_K_FACTOR: 32 },
    });
  });

  it("renders real telemetry KPIs and triggers refresh and maintenance mutation", () => {
    render(<AdminHealthPage />);

    expect(screen.getByText("Connected • 6ms latency")).toBeInTheDocument();
    expect(screen.getByText("128 MB / 512 MB")).toBeInTheDocument();
    expect(screen.getByText("1 Dynamic Config Keys")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
    expect(refetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /enable maintenance/i }));
    expect(mutateMock).toHaveBeenCalledWith(true);
  });

  it("denies access to non-admin users", () => {
    mockUseCurrentUser.mockReturnValue({
      data: { id: "u2", role: "USER" },
      isLoading: false,
    });

    render(<AdminHealthPage />);
    expect(screen.getByText("Access Denied")).toBeInTheDocument();
  });
});
