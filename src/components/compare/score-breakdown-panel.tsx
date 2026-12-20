"use client";

import { useMemo } from "react";
import { Scale, Sparkles, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  explainScoreDifference,
  type ComparableScoreDeveloper,
} from "@/lib/scoring/pulse-score";

interface ScoreBreakdownPanelProps {
  first: ComparableScoreDeveloper;
  second: ComparableScoreDeveloper;
}

export function ScoreBreakdownPanel({
  first,
  second,
}: ScoreBreakdownPanelProps) {
  const breakdown = useMemo(
    () => explainScoreDifference(first, second, 3),
    [first, second],
  );

  const badgeText =
    breakdown.outcome === "tied"
      ? `Tied · ${breakdown.firstScore} pts`
      : breakdown.outcome === "close"
        ? `Close Margin · ${breakdown.scoreGap} pt diff`
        : `${breakdown.scoreGap} pt Pulse Score diff`;

  return (
    <section
      data-testid="score-breakdown-panel"
      aria-label="Score difference breakdown"
      className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {breakdown.outcome === "tied" || breakdown.outcome === "close" ? (
              <Scale className="w-4 h-4 text-zinc-400" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4 text-emerald-500" aria-hidden="true" />
            )}
            <h2 className="text-xs font-semibold uppercase tracking-widest text-[#A1A1AA]">
              Top 3 Score Contributors
            </h2>
          </div>
          <p
            data-testid="score-breakdown-summary"
            className="text-sm text-gray-800 dark:text-zinc-200"
          >
            {breakdown.summary}
          </p>
        </div>

        <span
          data-testid="score-outcome-badge"
          className={cn(
            "inline-flex self-start sm:self-center shrink-0 items-center px-3 py-1 rounded-full text-xs font-semibold border",
            breakdown.outcome === "decisive"
              ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30"
              : "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300 border-zinc-500/30",
          )}
        >
          {badgeText}
        </span>
      </div>

      <ol className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {breakdown.topContributors.map((item, idx) => (
          <li
            key={item.key}
            data-testid={`score-contributor-${item.key}`}
            className="rounded-xl border border-black/10 dark:border-white/10 bg-gray-50/70 dark:bg-[#111] p-4 flex flex-col justify-between gap-3"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-black/10 dark:bg-white/10 text-[11px] font-bold text-gray-900 dark:text-white shrink-0">
                    {idx + 1}
                  </span>
                  <span className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                    {item.label}
                  </span>
                </div>
                <span
                  data-testid={`contributor-weight-${item.key}`}
                  className="shrink-0 text-[11px] font-mono px-2 py-0.5 rounded-md bg-black/5 dark:bg-white/5 text-[#A1A1AA] border border-black/10 dark:border-white/10"
                >
                  Weight {item.weight}
                </span>
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-lg bg-white dark:bg-[#0a0a0a] border border-black/5 dark:border-white/5 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate text-[10px] text-[#A1A1AA]">
                    @{breakdown.firstUsername}
                  </p>
                  <p className="font-bold text-gray-900 dark:text-white tabular-nums">
                    {item.value1.toLocaleString("en-US")}
                  </p>
                  <p className="text-[10px] text-[#A1A1AA] tabular-nums">
                    {item.points1.toLocaleString("en-US")} pts
                  </p>
                </div>

                <ArrowRight
                  className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0"
                  aria-hidden="true"
                />

                <div className="min-w-0 text-right">
                  <p className="truncate text-[10px] text-[#A1A1AA]">
                    @{breakdown.secondUsername}
                  </p>
                  <p className="font-bold text-gray-900 dark:text-white tabular-nums">
                    {item.value2.toLocaleString("en-US")}
                  </p>
                  <p className="text-[10px] text-[#A1A1AA] tabular-nums">
                    {item.points2.toLocaleString("en-US")} pts
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs leading-relaxed text-gray-600 dark:text-zinc-300">
                {item.sentence}
              </p>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-black/5 dark:border-white/5">
                <span className="text-[#A1A1AA]">Weighted gap</span>
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    item.absPointDiff > 1
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-zinc-600 dark:text-zinc-300",
                  )}
                >
                  {item.absPointDiff === 0
                    ? "0 pts (tied)"
                    : `${item.absPointDiff.toLocaleString("en-US")} pts`}
                </span>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
