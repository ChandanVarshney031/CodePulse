import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { DeveloperReplayModal } from "./developer-replay-modal";

describe("DeveloperReplayModal", () => {
  const stats = {
    totalCommits: 420,
    streak: 18,
    commitActivity: [1, 2, 3],
  };

  const languages = [
    { name: "TypeScript", count: 14 },
    { name: "Rust", count: 5 },
  ];

  it("renders typed stats and navigates and resets slides across open/close cycles", async () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <DeveloperReplayModal
        isOpen={true}
        onClose={onClose}
        stats={stats}
        languages={languages}
      />
    );

    expect(screen.getByText("Your Year in Code")).toBeTruthy();
    expect(screen.getByText("420 Total Commits")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Next slide" }));
    await waitFor(() => {
      expect(screen.getByText("TypeScript Specialist")).toBeTruthy();
    });

    rerender(
      <DeveloperReplayModal
        isOpen={false}
        onClose={onClose}
        stats={stats}
        languages={languages}
      />
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    rerender(
      <DeveloperReplayModal
        isOpen={true}
        onClose={onClose}
        stats={stats}
        languages={languages}
      />
    );
    await waitFor(() => {
      expect(screen.getByText("Your Year in Code")).toBeTruthy();
    });
  });

  it("closes on Escape key press", () => {
    const onClose = vi.fn();
    render(
      <DeveloperReplayModal
        isOpen={true}
        onClose={onClose}
        stats={stats}
        languages={languages}
      />
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
