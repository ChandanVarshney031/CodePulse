import { useState } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { CommandPalette } from "./command-palette";
import { KEYBOARD_SHORTCUT_GROUPS } from "@/lib/shortcuts";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/hooks/api/use-auth", () => ({
  useCurrentUser: () => ({ data: { username: "octocat", repositories: [] } }),
}));

function ControlledPaletteHarness({ initialOpen = false }: { initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <div>
      <button type="button" data-testid="outside-trigger">
        Outside Button
      </button>
      <input type="text" aria-label="Search input" />
      <textarea aria-label="Notes input" />
      <CommandPalette open={open} onOpenChange={setOpen} />
    </div>
  );
}

describe("CommandPalette '?' Keyboard Shortcuts Dialog", () => {
  it("opens keyboard shortcuts dialog when '?' key is pressed outside inputs and closes on Escape", async () => {
    render(<ControlledPaletteHarness />);

    const trigger = screen.getByTestId("outside-trigger");
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    fireEvent.keyDown(document, { key: "?" });

    expect(await screen.findByTestId("shortcuts-dialog-content")).toBeInTheDocument();
    for (const group of KEYBOARD_SHORTCUT_GROUPS) {
      expect(screen.getByText(group.area)).toBeInTheDocument();
      for (const item of group.shortcuts) {
        expect(screen.getByText(item.description)).toBeInTheDocument();
      }
    }

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => {
      expect(screen.queryByTestId("shortcuts-dialog-content")).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });

  it("ignores '?' when pressed inside an input or textarea", () => {
    render(<ControlledPaletteHarness />);

    const input = screen.getByLabelText("Search input");
    input.focus();
    fireEvent.keyDown(input, { key: "?" });
    expect(screen.queryByTestId("shortcuts-dialog-content")).not.toBeInTheDocument();

    const textarea = screen.getByLabelText("Notes input");
    textarea.focus();
    fireEvent.keyDown(textarea, { key: "?" });
    expect(screen.queryByTestId("shortcuts-dialog-content")).not.toBeInTheDocument();
  });

  it("opens shortcuts view from the main command palette entry and traps Tab focus", async () => {
    render(<ControlledPaletteHarness initialOpen />);

    const shortcutsEntry = await screen.findByText("Keyboard Shortcuts");
    fireEvent.click(shortcutsEntry);

    const dialogContent = await screen.findByTestId("shortcuts-dialog-content");
    expect(dialogContent).toBeInTheDocument();

    const dialog = screen.getByRole("dialog");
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
  });

  it("toggles shortcuts mode via footer shortcuts button", () => {
    render(<CommandPalette open={true} onOpenChange={vi.fn()} />);

    const toggleBtn = screen.getByTestId("shortcuts-toggle-btn");
    fireEvent.click(toggleBtn);

    expect(screen.getByTestId("shortcuts-dialog-content")).toBeInTheDocument();
  });
});
