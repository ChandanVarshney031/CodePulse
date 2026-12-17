import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import AdminHealthPage from "./page";
import { useCurrentUser } from "@/hooks/api/use-auth";

vi.mock("@/hooks/api/use-auth", () => ({
  useCurrentUser: vi.fn(),
}));

describe("AdminHealthPage (#7831)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders loading skeleton while current user is loading", () => {
    vi.mocked(useCurrentUser).mockReturnValue({
      data: undefined,
      isLoading: true,
    } as ReturnType<typeof useCurrentUser>);

    render(<AdminHealthPage />);
    expect(screen.getByTestId("admin-loading")).toBeDefined();
    expect(screen.queryByText("System Health & Operations")).toBeNull();
  });

  it("blocks non-admin users with Access Denied guard", () => {
    vi.mocked(useCurrentUser).mockReturnValue({
      data: {
        id: "u1",
        username: "admin",
        role: "USER",
        name: "Regular User",
        avatar: null,
        bio: null,
      },
      isLoading: false,
    } as ReturnType<typeof useCurrentUser>);

    render(<AdminHealthPage />);
    expect(screen.getByText("Access Denied")).toBeDefined();
    expect(screen.queryByText("System Health & Operations")).toBeNull();
  });

  it("renders System Health & Operations dashboard for ADMIN role", () => {
    vi.mocked(useCurrentUser).mockReturnValue({
      data: {
        id: "u2",
        username: "ops-lead",
        role: "ADMIN",
        name: "Ops Lead",
        avatar: null,
        bio: null,
      },
      isLoading: false,
    } as ReturnType<typeof useCurrentUser>);

    render(<AdminHealthPage />);
    expect(screen.getByText("System Health & Operations")).toBeDefined();
    expect(screen.queryByText("Access Denied")).toBeNull();
  });
});
