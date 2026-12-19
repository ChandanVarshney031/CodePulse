export interface AppShortcutItem {
  id: string;
  keys: string[];
  keyLabel: string;
  description: string;
  href?: string;
  routeKey?: string;
  paletteMode?: "main" | "battle" | "shortcuts";
}

export interface AppShortcutGroup {
  area: string;
  shortcuts: AppShortcutItem[];
}

/**
 * Single source of truth for all global keyboard shortcuts and G-chord navigation routes.
 * Used by both the Keyboard Shortcuts dialog, Command Palette, and `useShortcuts`.
 */
export const KEYBOARD_SHORTCUT_GROUPS: readonly AppShortcutGroup[] = [
  {
    area: "Command Palette",
    shortcuts: [
      {
        id: "open-command-palette",
        keys: ["Ctrl / ⌘", "K"],
        keyLabel: "⌘K / Ctrl+K",
        description: "Open Command Palette",
        paletteMode: "main",
      },
      {
        id: "start-quick-battle",
        keys: ["Ctrl / ⌘", "B"],
        keyLabel: "⌘B / Ctrl+B",
        description: "Start Quick Battle Mode",
        paletteMode: "battle",
      },
      {
        id: "show-keyboard-shortcuts",
        keys: ["?"],
        keyLabel: "?",
        description: "Show Keyboard Shortcuts Dialog",
        paletteMode: "shortcuts",
      },
    ],
  },
  {
    area: "Navigation",
    shortcuts: [
      {
        id: "nav-dashboard",
        keys: ["G", "then", "D"],
        keyLabel: "G D",
        description: "Navigate to Dashboard",
        href: "/dashboard",
        routeKey: "d",
      },
      {
        id: "nav-analytics",
        keys: ["G", "then", "A"],
        keyLabel: "G A",
        description: "Navigate to Analytics",
        href: "/analytics",
        routeKey: "a",
      },
      {
        id: "nav-repositories",
        keys: ["G", "then", "R"],
        keyLabel: "G R",
        description: "Navigate to Repositories",
        href: "/repositories",
        routeKey: "r",
      },
      {
        id: "nav-leaderboard",
        keys: ["G", "then", "L"],
        keyLabel: "G L",
        description: "Navigate to Leaderboard",
        href: "/leaderboard",
        routeKey: "l",
      },
      {
        id: "nav-battles",
        keys: ["G", "then", "B"],
        keyLabel: "G B",
        description: "Navigate to Battles",
        href: "/battles",
        routeKey: "b",
      },
      {
        id: "nav-challenges",
        keys: ["G", "then", "C"],
        keyLabel: "G C",
        description: "Navigate to Challenges",
        href: "/challenges",
        routeKey: "c",
      },
      {
        id: "nav-profile",
        keys: ["G", "then", "P"],
        keyLabel: "G P",
        description: "Navigate to Profile",
        href: "/profile",
        routeKey: "p",
      },
      {
        id: "nav-settings",
        keys: ["G", "then", "S"],
        keyLabel: "G S",
        description: "Navigate to Settings",
        href: "/settings",
        routeKey: "s",
      },
    ],
  },
  {
    area: "General & Help",
    shortcuts: [
      {
        id: "open-shortcuts-help",
        keys: ["?"],
        keyLabel: "?",
        description: "Show this Keyboard Shortcuts Guide",
        paletteMode: "shortcuts",
      },
      {
        id: "close-shortcuts-dialog",
        keys: ["Esc"],
        keyLabel: "Esc",
        description: "Close active dialog",
      },
    ],
  },
];

export const NAVIGATION_ROUTES: Record<string, string> = Object.fromEntries(
  KEYBOARD_SHORTCUT_GROUPS.flatMap((group) => group.shortcuts)
    .filter(
      (item): item is AppShortcutItem & { routeKey: string; href: string } =>
        Boolean(item.routeKey && item.href),
    )
    .map((item) => [item.routeKey, item.href]),
);

export function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    Boolean(
      target.closest(
        'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"]',
      ),
    )
  );
}
