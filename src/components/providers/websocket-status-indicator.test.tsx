import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { WebSocketStatusIndicator } from "./websocket-status-indicator";

vi.mock("@/components/providers/battle-socket-provider", () => ({
  useBattleSocketStatus: () => ({
    status: "connected",
    attempt: 0,
    retry: vi.fn(),
  }),
}));

describe("WebSocketStatusIndicator - Ping Latency & Signal Bars", () => {
  it("renders ping latency badge when connected", () => {
    render(<WebSocketStatusIndicator simulatedPing={32} />);

    expect(screen.getByTestId("ping-latency-badge")).toBeInTheDocument();
    expect(screen.getByText("32ms")).toBeInTheDocument();
  });

  it("renders 4 signal bars", () => {
    render(<WebSocketStatusIndicator simulatedPing={25} />);

    const signalBars = screen.getByTestId("signal-bars");
    expect(signalBars).toBeInTheDocument();
    expect(signalBars.children.length).toBe(4);
  });

  it("renders correct title and label for excellent latency", () => {
    render(<WebSocketStatusIndicator simulatedPing={20} />);
    const signalBars = screen.getByTestId("signal-bars");
    expect(signalBars).toHaveAttribute("title", "Signal quality: Excellent (20ms)");
  });

  it("renders correct title and label for high ping latency and updates immediately when simulatedPing changes", () => {
    const { rerender } = render(<WebSocketStatusIndicator simulatedPing={20} />);
    expect(screen.getByTestId("signal-bars")).toHaveAttribute(
      "title",
      "Signal quality: Excellent (20ms)"
    );

    rerender(<WebSocketStatusIndicator simulatedPing={195} />);
    const signalBars = screen.getByTestId("signal-bars");
    expect(signalBars).toHaveAttribute("title", "Signal quality: Poor (195ms)");
    expect(screen.getByText("195ms")).toBeInTheDocument();
  });
});
