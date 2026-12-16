import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { toast } from "sonner";
import { SoundSettingsCard } from "./sound-settings-card";
import { audioManager } from "@/lib/audio-manager";

vi.mock("sonner", () => ({
  toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

describe("SoundSettingsCard AudioContext & Autoplay Sync", () => {
  beforeAll(() => {
    if (typeof window !== "undefined" && typeof window.PointerEvent === "undefined") {
      class MockPointerEvent extends MouseEvent {
        pointerId = 1;
        pointerType = "mouse";
      }
      Object.defineProperty(window, "PointerEvent", {
        configurable: true,
        writable: true,
        value: MockPointerEvent,
      });
      Object.defineProperty(globalThis, "PointerEvent", {
        configurable: true,
        writable: true,
        value: MockPointerEvent,
      });
    }
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(toast.warning).mockClear();
    vi.mocked(toast.error).mockClear();
    audioManager.setEnabled(false);
    audioManager.setSpatialAudioEnabled(true);
  });

  it("synchronizes toggle state and invokes resumeContext on enable", async () => {
    const resumeSpy = vi.spyOn(audioManager, "resumeContext").mockResolvedValue(true);
    const setEnabledSpy = vi.spyOn(audioManager, "setEnabled");
    vi.spyOn(audioManager, "playPreviewChime").mockImplementation(() => {});

    render(<SoundSettingsCard />);

    const switchBtn = screen.getByRole("switch", { name: /enable battle sound effects/i });
    expect(switchBtn).toBeInTheDocument();

    fireEvent.click(switchBtn);

    await waitFor(() => {
      expect(setEnabledSpy).toHaveBeenCalledWith(true);
      expect(resumeSpy).toHaveBeenCalledTimes(1);
    });
  });

  it("handles suspended audio context state safely", async () => {
    vi.spyOn(audioManager, "resumeContext").mockResolvedValue(false);
    vi.spyOn(audioManager, "isSuspended").mockReturnValue(true);

    render(<SoundSettingsCard />);

    const switchBtn = screen.getByRole("switch", { name: /enable battle sound effects/i });
    fireEvent.click(switchBtn);

    await waitFor(() => {
      expect(audioManager.resumeContext).toHaveBeenCalledTimes(1);
      expect(
        screen.getByRole("button", { name: /Autoplay Blocked/i }),
      ).toBeInTheDocument();
    });
  });

  it("shows a warning toast when the browser blocks audio on enable", async () => {
    vi.spyOn(audioManager, "resumeContext").mockResolvedValue(false);
    vi.spyOn(audioManager, "isSuspended").mockReturnValue(true);
    const chime = vi.spyOn(audioManager, "playPreviewChime").mockImplementation(() => {});

    render(<SoundSettingsCard />);
    fireEvent.click(screen.getByRole("switch", { name: /enable battle sound effects/i }));

    await waitFor(() => {
      expect(toast.warning).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(toast.warning).mock.calls[0][0]).toMatch(/blocked sound/i);
    expect(chime).not.toHaveBeenCalled();
  });

  it("treats a rejected resumeContext as blocked instead of throwing", async () => {
    vi.spyOn(audioManager, "resumeContext").mockRejectedValue(new Error("NotAllowedError"));

    render(<SoundSettingsCard />);
    fireEvent.click(screen.getByRole("switch", { name: /enable battle sound effects/i }));

    expect(await screen.findByRole("button", { name: /Autoplay Blocked/i })).toBeInTheDocument();
    expect(toast.warning).toHaveBeenCalledTimes(1);
  });

  it("explains how to recover when audio is still blocked after the unlock click", async () => {
    vi.spyOn(audioManager, "resumeContext").mockResolvedValue(false);
    vi.spyOn(audioManager, "isSuspended").mockReturnValue(true);

    render(<SoundSettingsCard />);
    fireEvent.click(screen.getByRole("switch", { name: /enable battle sound effects/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Autoplay Blocked/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole("button", { name: /Autoplay Blocked/i })).toBeInTheDocument();
  });

  it("clears the blocked state once the unlock click resumes audio", async () => {
    const resume = vi.spyOn(audioManager, "resumeContext").mockResolvedValue(false);
    const suspended = vi.spyOn(audioManager, "isSuspended").mockReturnValue(true);
    const chime = vi.spyOn(audioManager, "playPreviewChime").mockImplementation(() => {});

    render(<SoundSettingsCard />);
    fireEvent.click(screen.getByRole("switch", { name: /enable battle sound effects/i }));
    const unlock = await screen.findByRole("button", { name: /Autoplay Blocked/i });

    resume.mockResolvedValue(true);
    suspended.mockReturnValue(false);
    fireEvent.click(unlock);

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Autoplay Blocked/i })).not.toBeInTheDocument();
    });
    expect(chime).toHaveBeenCalledTimes(1);
  });

  it("shows and persists the 3D spatial audio preference", () => {
    audioManager.setSpatialAudioEnabled(false);

    render(<SoundSettingsCard />);
    const checkbox = screen.getByRole("checkbox", { name: /3D spatial audio in battles/i });
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toHaveAccessibleDescription(/their side of the arena/i);

    fireEvent.click(checkbox);

    expect(checkbox).toBeChecked();
    expect(audioManager.isSpatialAudioEnabled()).toBe(true);
    expect(localStorage.getItem("codepulse_spatial_audio")).toBe("true");
  });
});
