import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BattleQueueDialog } from "./battle-queue-dialog";

describe("BattleQueueDialog", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("finds a match after 5 seconds and resets state when closed and reopened", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    const onMatchFound = vi.fn();

    const { rerender } = render(
      <BattleQueueDialog
        isOpen={true}
        onClose={onClose}
        currentUser={{ username: "dipak" }}
        onMatchFound={onMatchFound}
      />
    );

    expect(screen.getByText("Matchmaking Queue")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByText("Opponent Found!")).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(onMatchFound).toHaveBeenCalledWith(
      expect.objectContaining({
        username: "alexdev99",
        tier: "DIAMOND",
      })
    );

    rerender(
      <BattleQueueDialog
        isOpen={false}
        onClose={onClose}
        currentUser={{ username: "dipak" }}
        onMatchFound={onMatchFound}
      />
    );

    rerender(
      <BattleQueueDialog
        isOpen={true}
        onClose={onClose}
        currentUser={{ username: "dipak" }}
        onMatchFound={onMatchFound}
      />
    );
    expect(screen.getByText("Matchmaking Queue")).toBeTruthy();
    expect(screen.getByText("00:00")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Cancel Matchmaking" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
