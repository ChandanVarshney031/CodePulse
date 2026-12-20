import { render, screen, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { BattleIntro } from "./battle-intro";

describe("BattleIntro", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("advances through loading steps and clamps countdown timer >= 0", () => {
    const onIntroComplete = vi.fn();
    render(
      <BattleIntro
        p1Username="octocat"
        p2Username="defunkt"
        onIntroComplete={onIntroComplete}
        initialCountdown={2}
      />
    );

    // Initial step
    expect(screen.getByText("Loading GitHub Data...")).toBeInTheDocument();

    // Advance 4 steps (800ms each = 3200ms)
    for (let i = 0; i < 4; i++) {
      act(() => {
        vi.advanceTimersByTime(800);
      });
    }

    // Battle Begins step is shown with countdown
    expect(screen.getByText("⚔️ Battle Begins")).toBeInTheDocument();
    const countdown = screen.getByTestId("arena-countdown-timer");
    expect(countdown).toBeInTheDocument();

    // Advance 1 second
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(countdown.textContent).toMatch(/^[0-9]+s$/);

    // Advance past total duration
    act(() => {
      vi.advanceTimersByTime(2000);
    });

    // Ensure onIntroComplete called and countdown never went negative
    expect(onIntroComplete).toHaveBeenCalledTimes(1);
    expect(countdown.textContent).not.toContain("-");
  });

  it("displays underdog XP bonus preview on pre-battle screen only when level gap exceeds threshold (#8720)", () => {
    const { rerender } = render(
      <BattleIntro
        p1Username="rookie"
        p2Username="titan"
        p1Level={3}
        p2Level={14}
        onIntroComplete={vi.fn()}
      />,
    );

    const preview = screen.getByTestId("underdog-bonus-preview");
    expect(preview).toHaveTextContent(/Underdog Bonus Active/i);
    expect(preview).toHaveTextContent("@rookie");
    expect(preview).toHaveTextContent("×1.5 XP");
    expect(preview).toHaveTextContent("+75 bonus XP");

    rerender(
      <BattleIntro
        p1Username="rookie"
        p2Username="peer"
        p1Level={8}
        p2Level={12}
        onIntroComplete={vi.fn()}
      />,
    );

    expect(screen.queryByTestId("underdog-bonus-preview")).not.toBeInTheDocument();
  });
});
