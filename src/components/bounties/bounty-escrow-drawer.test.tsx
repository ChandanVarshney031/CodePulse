import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { BountyEscrowDrawer, BountyItem } from "./bounty-escrow-drawer";

describe("BountyEscrowDrawer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("produces a deterministic fallback escrowTxHash across re-renders when omitted", () => {
    const mathRandomSpy = vi.spyOn(Math, "random");
    const dateNowSpy = vi.spyOn(Date, "now");

    const bountyWithoutTx: BountyItem = {
      id: "bounty-7570",
      repoName: "CodePulse/core",
      issueNumber: 7570,
      issueTitle: "Stabilize fallback escrow hash",
      issueUrl: "https://github.com/code-with-abhi-i5/CodePulse/issues/7570",
      xpReward: 500,
      sponsorUsername: "maintainer",
      status: "OPEN",
      tags: ["TypeScript"],
    };

    const { rerender } = render(
      <BountyEscrowDrawer
        isOpen={true}
        onClose={vi.fn()}
        mode="CLAIM"
        bounty={bountyWithoutTx}
      />
    );

    const firstHashEl = screen.getByText(/^0xescrow_[0-9a-f]{8}$/);
    const firstHash = firstHashEl.textContent;

    rerender(
      <BountyEscrowDrawer
        isOpen={true}
        onClose={vi.fn()}
        mode="CLAIM"
        bounty={{ ...bountyWithoutTx, xpReward: 750 }}
      />
    );

    const secondHash = screen.getByText(/^0xescrow_[0-9a-f]{8}$/).textContent;
    expect(secondHash).toBe(firstHash);
    expect(mathRandomSpy).not.toHaveBeenCalled();
    expect(dateNowSpy).not.toHaveBeenCalled();
  });

  it("renders provided escrowTxHash unchanged when present", () => {
    const bountyWithTx: BountyItem = {
      id: "bounty-explicit",
      repoName: "CodePulse/core",
      issueNumber: 99,
      issueTitle: "Verify explicit tx hash",
      issueUrl: "https://github.com/code-with-abhi-i5/CodePulse/issues/99",
      xpReward: 250,
      sponsorUsername: "maintainer",
      status: "OPEN",
      tags: ["React"],
      escrowTxHash: "0xescrow_explicit_1234",
    };

    render(
      <BountyEscrowDrawer
        isOpen={true}
        onClose={vi.fn()}
        mode="CLAIM"
        bounty={bountyWithTx}
      />
    );

    expect(screen.getByText("0xescrow_explicit_1234")).toBeInTheDocument();
  });

  it("renders accessible dialog role and invokes onClose on Escape", () => {
    const onClose = vi.fn();
    render(<BountyEscrowDrawer isOpen={true} onClose={onClose} mode="PLEDGE" />);

    expect(
      screen.getByRole("dialog", { name: "Lock Bounty Escrow Pledge" })
    ).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
