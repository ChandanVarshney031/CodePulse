import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveBattleArena } from "./live-battle-arena";

describe("LiveBattleArena", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("wires onMatchComplete when all three rounds finish", () => {
    vi.useFakeTimers();
    const onMatchComplete = vi.fn();

    render(
      <LiveBattleArena
        roomId="room-7880"
        currentUser={{ username: "dipak" }}
        opponent={{ username: "rival" }}
        onMatchComplete={onMatchComplete}
      />
    );

    for (let round = 0; round < 3; round++) {
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      if (round === 0) {
        const option = screen.getByRole("button", { name: /pull_request\.synchronize/i });
        fireEvent.click(option);
      }
      act(() => {
        vi.advanceTimersByTime(15000);
      });
    }

    expect(screen.getByText(/Victory Achieved!|Defeated in Battle!/i)).toBeInTheDocument();
    expect(onMatchComplete).toHaveBeenCalledTimes(1);
    expect(onMatchComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        roomId: "room-7880",
        p2Score: 225,
      })
    );
  });
});
