"use client";

import { useMemo, useState } from "react";
import { Info, ExternalLink, X } from "lucide-react";
import {
  GITHUB_CONTRIBUTION_SETTINGS_URL,
  findPrivateContributionMismatches,
  type ContributionMismatchInput,
} from "@/lib/analytics/private-contributions";

interface PrivateContributionsNoticeProps {
  profiles: Array<ContributionMismatchInput | null | undefined>;
}

export function PrivateContributionsNotice({
  profiles,
}: PrivateContributionsNoticeProps) {
  const mismatches = useMemo(
    () => findPrivateContributionMismatches(profiles),
    [profiles],
  );

  const mismatchKey = useMemo(
    () =>
      mismatches
        .map((m) => `${m.username.toLowerCase()}:${m.calendarTotal}:${m.publicActivityTotal}`)
        .sort()
        .join("|"),
    [mismatches],
  );

  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  if (mismatches.length === 0 || dismissedKey === mismatchKey) {
    return null;
  }

  const summaryNames = mismatches.map((m) => `@${m.username}`).join(" and ");
  const primary = mismatches[0];

  return (
    <aside
      role="note"
      aria-label="Contribution visibility note"
      data-testid="private-contributions-notice"
      className="rounded-2xl border border-black/10 dark:border-white/10 bg-gray-50/90 dark:bg-[#0d0d10] px-4 py-3.5 text-xs text-gray-700 dark:text-zinc-300 flex items-start justify-between gap-3"
    >
      <div className="flex items-start gap-2.5">
        <Info
          className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="space-y-1">
          <p className="leading-relaxed">
            {mismatches.length === 1 ? (
              <>
                The GitHub contribution calendar for{" "}
                <span className="font-semibold text-gray-900 dark:text-white">
                  {summaryNames}
                </span>{" "}
                shows{" "}
                <span className="font-semibold tabular-nums">
                  {primary.calendarTotal.toLocaleString("en-US")}
                </span>{" "}
                contributions compared with{" "}
                <span className="font-semibold tabular-nums">
                  {primary.publicActivityTotal.toLocaleString("en-US")}
                </span>{" "}
                in public repository and event data. GitHub only shares private
                repository totals when private contributions are included on the
                profile, so public metrics may differ from your GitHub profile
                graph.
              </>
            ) : (
              <>
                Contribution calendars for{" "}
                <span className="font-semibold text-gray-900 dark:text-white">
                  {summaryNames}
                </span>{" "}
                show higher activity than public repositories and events alone.
                Private repository contributions are not exposed in public API
                counts unless enabled in GitHub settings.
              </>
            )}
          </p>
          <a
            href={GITHUB_CONTRIBUTION_SETTINGS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            <span>GitHub contribution visibility settings</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setDismissedKey(mismatchKey)}
        aria-label="Dismiss contribution visibility notice"
        className="p-1 rounded-lg text-zinc-500 hover:text-gray-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </aside>
  );
}
