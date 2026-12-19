"use client";

import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  Command,
  Compass,
  Keyboard,
  Sliders,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { KEYBOARD_SHORTCUT_GROUPS } from "@/lib/shortcuts";

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const AREA_ICONS: Record<string, LucideIcon> = {
  "Command Palette": Command,
  Navigation: Compass,
  "General & Help": Sliders,
};

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = [
    "a[href]",
    "button:not([disabled])",
    "input:not([disabled])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    '[tabindex]:not([tabindex="-1"])',
  ].join(", ");

  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true",
  );
}

export function ShortcutsModal({ isOpen, onClose }: ShortcutsModalProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const previousFocusedRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      previousFocusedRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    } else if (!isOpen && wasOpenRef.current) {
      const target = previousFocusedRef.current;
      previousFocusedRef.current = null;
      if (target && target.isConnected) {
        queueMicrotask(() => target.focus());
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen]);

  const handleContentKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab" || !contentRef.current) return;
    const focusables = getFocusableElements(contentRef.current);
    if (focusables.length === 0) {
      event.preventDefault();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    if (event.shiftKey) {
      if (active === first || !contentRef.current.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !contentRef.current.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        ref={contentRef}
        showCloseButton={false}
        onKeyDown={handleContentKeyDown}
        className="w-full max-w-2xl sm:max-w-2xl rounded-3xl bg-[#09090b] border border-white/10 shadow-2xl overflow-hidden p-0 gap-0 text-white"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-white/[0.06] bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
              <Keyboard className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold text-white">
                Keyboard Shortcuts
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Available navigation and help commands
              </DialogDescription>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts guide"
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-muted-foreground hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content List */}
        <div
          tabIndex={0}
          aria-label="Keyboard shortcuts list"
          className="p-6 max-h-[70vh] overflow-y-auto space-y-6 custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
        >
          {KEYBOARD_SHORTCUT_GROUPS.map((category) => {
            const Icon = AREA_ICONS[category.area] ?? Sliders;
            return (
              <div key={category.area} className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-primary uppercase tracking-wider">
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  {category.area}
                </div>
                <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] divide-y divide-white/[0.04]">
                  {category.shortcuts.map((sc) => (
                    <div
                      key={sc.id}
                      className="flex items-center justify-between px-4 py-3 text-sm"
                    >
                      <span className="text-slate-300 font-medium">
                        {sc.description}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {sc.keys.map((k, kIdx) => (
                          <kbd
                            key={kIdx}
                            className="px-2 py-1 rounded-lg border border-white/15 bg-white/[0.05] text-[11px] font-mono font-semibold text-slate-200 shadow-sm"
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer tip */}
        <div className="p-4 border-t border-white/[0.06] bg-white/[0.02] flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Press{" "}
            <kbd className="px-1.5 py-0.5 rounded border border-white/10 bg-white/5 font-mono text-[10px]">
              ?
            </kbd>{" "}
            outside text fields to open this guide
          </span>
          <span>
            Press{" "}
            <kbd className="px-1.5 py-0.5 rounded border border-white/10 bg-white/5 font-mono text-[10px]">
              Esc
            </kbd>{" "}
            to dismiss
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
