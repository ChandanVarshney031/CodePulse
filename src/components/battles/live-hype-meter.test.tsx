import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { LiveHypeMeter } from "./live-hype-meter";

describe("LiveHypeMeter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("spawns floating particles with unique monotonic ids and cleans up after 1200ms", () => {
    const onReact = vi.fn();
    render(<LiveHypeMeter battleId="battle-1" initialHypeIndex={40} onReact={onReact} />);

    const fireBtn = screen.getByTitle("React 🔥");
    fireEvent.click(fireBtn);
    fireEvent.click(fireBtn);

    expect(onReact).toHaveBeenCalledTimes(2);
    expect(onReact).toHaveBeenCalledWith("🔥");
    expect(screen.getAllByText("🔥")).toHaveLength(3); // 1 button + 2 floating particles

    act(() => {
      vi.advanceTimersByTime(1250);
    });

    expect(screen.getAllByText("🔥")).toHaveLength(1); // Only the trigger button remains
  });

  it("clears pending particle timeouts cleanly on unmount", () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");
    const { unmount } = render(<LiveHypeMeter battleId="battle-2" />);

    fireEvent.click(screen.getByTitle("React 🚀"));
    unmount();

    expect(clearTimeoutSpy).toHaveBeenCalled();
  });

  it("increments hypeIndex and activates storm at >= 90 on reaction bursts", () => {
    render(<LiveHypeMeter battleId="battle-storm-1" initialHypeIndex={80} />);

    const root = screen.getByTestId("live-hype-meter");
    expect(root).toHaveAttribute("data-battle-id", "battle-storm-1");
    expect(root).toHaveAttribute("data-storm-active", "false");

    fireEvent.click(screen.getByTitle("React 🔥"));
    expect(screen.getByText("90")).toBeInTheDocument();
    expect(root).toHaveAttribute("data-storm-active", "true");
  });
});
