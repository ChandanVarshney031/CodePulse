import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ShortcutsModal } from "./shortcuts-modal";
import { KEYBOARD_SHORTCUT_GROUPS } from "@/lib/shortcuts";

function ControlledModalHarness() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div>
      <button type="button" data-testid="modal-trigger" onClick={() => setIsOpen(true)}>
        Open Shortcuts
      </button>
      <ShortcutsModal isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </div>
  );
}

describe("ShortcutsModal", () => {
  it("opens an accessible dialog, renders grouped shared shortcuts, keeps focus inside it, and closes with Escape", async () => {
    const onClose = vi.fn();
    render(<ShortcutsModal isOpen onClose={onClose} />);
    const dialog = screen.getByRole("dialog", { name: "Keyboard Shortcuts" });

    for (const group of KEYBOARD_SHORTCUT_GROUPS) {
      expect(screen.getByText(group.area)).toBeInTheDocument();
      for (const item of group.shortcuts) {
        expect(screen.getByText(item.description)).toBeInTheDocument();
      }
    }

    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("traps Tab focus and restores focus to the trigger when closed", async () => {
    render(<ControlledModalHarness />);
    const trigger = screen.getByTestId("modal-trigger");
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "Keyboard Shortcuts" });
    const focusables = dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    expect(focusables.length).toBeGreaterThanOrEqual(2);

    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    last.focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(first);

    first.focus();
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Keyboard Shortcuts" })).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });
});
