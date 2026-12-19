import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { AdminDisputeDashboard, DEFAULT_DISPUTE_FRAMES } from "./dispute-client";

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    get: vi.fn().mockResolvedValue({ data: [] }),
    patch: vi.fn().mockResolvedValue({ data: {} }),
  },
  extractData: <T,>(res: { data?: T } | T): T =>
    res && typeof res === "object" && "data" in res ? (res.data as T) : (res as T),
}));

describe("AdminDisputeDashboard (Millisecond Scrubber, Diff Inspection & Override Rulings)", () => {
  it("synchronizes player snapshots at scrubbed millisecond timestamps and records override rulings", () => {
    render(<AdminDisputeDashboard frames={DEFAULT_DISPUTE_FRAMES} />);

    const scrubber = screen.getByTestId("timeline-scrubber");
    fireEvent.change(scrubber, { target: { value: "3500" } });

    expect(screen.getByTestId("scrubber-timestamp-ms").textContent).toContain("3500 ms");
    expect(screen.getByTestId("player-b-code").textContent).toContain("if (!a) return 0;");
    expect(screen.getByTestId("server-test-output").textContent).toContain("Compiler runner timeout");

    fireEvent.click(screen.getByTestId("ruling-AWARD_WIN_PLAYER_A"));
    expect(screen.getByTestId("adjudication-ruling-banner").textContent).toContain(
      "AWARD_WIN_PLAYER_A",
    );
  });
});
