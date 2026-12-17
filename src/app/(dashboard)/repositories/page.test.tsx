import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import RepositoriesPage from "./page";
import { useCurrentUser } from "@/hooks/api/use-auth";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/hooks/api/use-auth", () => ({
  useCurrentUser: vi.fn(),
}));

vi.mock("@/components/modals/repo-quick-view", () => ({
  RepoQuickView: () => null,
}));

vi.mock("@/components/repositories/copy-clone-command", () => ({
  CopyCloneCommand: () => null,
}));

describe("RepositoriesPage (#7852)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("recovers safely from corrupted pinnedRepos storage and renders repositories", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    localStorage.setItem("pinnedRepos", "{invalid-json");

    (useCurrentUser as ReturnType<typeof vi.fn>).mockReturnValue({
      isLoading: false,
      data: {
        repositories: [
          {
            id: "r1",
            name: "alpha-engine",
            description: "Core engine",
            url: "https://github.com/org/alpha-engine",
            stars: 42,
            forks: 5,
            commits: 20,
            updatedAt: "2026-10-01T00:00:00Z",
            language: "TypeScript",
          },
        ],
      },
    });

    render(<RepositoriesPage />);

    expect(screen.getByText("alpha-engine")).toBeInTheDocument();
    expect(warnSpy).toHaveBeenCalled();

    warnSpy.mockRestore();
  });

  it("shares repository using noopener,noreferrer window flags", () => {
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);

    (useCurrentUser as ReturnType<typeof vi.fn>).mockReturnValue({
      isLoading: false,
      data: {
        repositories: [
          {
            id: "r1",
            name: "alpha-engine",
            description: "Core engine",
            url: "https://github.com/org/alpha-engine",
            stars: 42,
            forks: 5,
            commits: 20,
            updatedAt: "2026-10-01T00:00:00Z",
            language: "TypeScript",
          },
        ],
      },
    });

    render(<RepositoriesPage />);
    fireEvent.click(screen.getByTitle("Share Repo"));

    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining("https://twitter.com/intent/tweet"),
      "_blank",
      "noopener,noreferrer"
    );
    openSpy.mockRestore();
  });
});
