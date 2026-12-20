"use client";

import { useId, useMemo, useState } from "react";
import { Compass, Focus, GitBranch, HelpCircle, Scale } from "lucide-react";
import {
  CONCENTRATION_FORMULA_SUMMARY,
  CONCENTRATION_THRESHOLD_DOCS,
  computeRepositoryConcentration,
  type ConcentrationLabel,
  type ConcentrationRepoInput,
} from "@/lib/analytics/repo-concentration";
import { cn } from "@/lib/utils";

interface RepositoryConcentrationCardProps {
  repos: ConcentrationRepoInput[];
  className?: string;
}

const LABEL_STYLES: Record<
  ConcentrationLabel,
  {
    badgeClass: string;
    barClass: string;
    icon: typeof Focus;
  }
> = {
  Specialist: {
    badgeClass: "bg-purple-500/15 text-purple-300 border-purple-500/30",
    barClass: "bg-purple-400",
    icon: Focus,
  },
  Balanced: {
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    barClass: "bg-emerald-400",
    icon: Scale,
  },
  Explorer: {
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    barClass: "bg-sky-400",
    icon: Compass,
  },
};

export function RepositoryConcentrationCard({
  repos,
  className,
}: RepositoryConcentrationCardProps) {
  const [showFormula, setShowFormula] = useState(false);
  const tooltipId = useId();

  const summary = useMemo(
    () => computeRepositoryConcentration(repos, { topLimit: 5 }),
    [repos],
  );

  const labelStyle = summary.label ? LABEL_STYLES[summary.label] : null;
  const LabelIcon = labelStyle?.icon ?? Scale;

  return (
    <section
      data-testid="repo-concentration-card"
      aria-label="Repository Contribution Concentration"
      className={cn(
        "glass-card rounded-[32px] p-6 sm:p-8 border border-white/5 space-y-5 relative",
        className,
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-white">
              Contribution Concentration
            </h2>
            <div className="relative inline-flex items-center">
              <button
                type="button"
                aria-label="Concentration formula details"
                aria-expanded={showFormula}
                aria-describedby={showFormula ? tooltipId : undefined}
                onClick={() => setShowFormula((prev) => !prev)}
                onMouseEnter={() => setShowFormula(true)}
                onMouseLeave={() => setShowFormula(false)}
                className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
              </button>

              {showFormula && (
                <div
                  id={tooltipId}
                  role="tooltip"
                  data-testid="concentration-formula-tooltip"
                  className="absolute left-0 top-full mt-2 z-30 w-80 rounded-2xl border border-white/15 bg-zinc-950/95 p-4 text-xs text-slate-200 shadow-2xl space-y-2"
                >
                  <p className="font-semibold text-white">Concentration Formula</p>
                  <p className="text-slate-300 leading-relaxed">
                    {CONCENTRATION_FORMULA_SUMMARY}
                  </p>
                  <ul className="space-y-1 pt-1 border-t border-white/10">
                    {CONCENTRATION_THRESHOLD_DOCS.map((doc) => (
                      <li key={doc.label} className="flex justify-between gap-2">
                        <span className="font-semibold text-white">{doc.label}</span>
                        <span className="text-slate-400 font-mono">{doc.rangeText}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
          <p className="text-xs text-slate-400">
            Measures whether recent contributions focus on a core codebase or spread across many projects.
          </p>
        </div>

        {summary.hasSufficientData && summary.label && labelStyle && (
          <div className="flex items-center gap-3 shrink-0">
            <span
              data-testid="concentration-label-badge"
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border",
                labelStyle.badgeClass,
              )}
            >
              <LabelIcon className="w-3.5 h-3.5" aria-hidden="true" />
              {summary.label}
            </span>
            <div className="text-right">
              <div
                data-testid="concentration-score-value"
                className="text-xl font-black text-white tabular-nums"
              >
                {summary.percentScore}%
              </div>
              <div className="text-[10px] text-slate-400 font-mono">
                H* = {summary.normalizedScore?.toFixed(2)}
              </div>
            </div>
          </div>
        )}
      </div>

      {!summary.hasSufficientData ? (
        <div
          data-testid="concentration-minimum-data"
          role="status"
          className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-5 text-xs text-slate-300 space-y-1"
        >
          <p className="font-semibold text-white">Not enough activity yet</p>
          <p>
            At least {summary.minimumRequired} recent contributions are required to calculate a repository concentration index ({summary.totalContributions} recorded so far).
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-slate-300">
            {summary.labelDescription} ({summary.totalContributions.toLocaleString("en-US")} contributions across {summary.activeRepositories} repositories)
          </p>

          <div className="space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Top Repositories by Contribution Share
            </div>
            <ul className="space-y-2.5">
              {summary.topRepositories.map((repo) => (
                <li
                  key={repo.fullName}
                  data-testid={`concentration-repo-${repo.name}`}
                  className="space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-slate-200 truncate">
                      <GitBranch className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      <span className="truncate">{repo.name}</span>
                    </span>
                    <span className="text-slate-400 tabular-nums shrink-0">
                      {repo.contributions.toLocaleString("en-US")} ({repo.sharePercent}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                    <div
                      className={cn("h-full rounded-full", labelStyle?.barClass ?? "bg-sky-400")}
                      style={{ width: `${Math.min(100, Math.max(0, repo.sharePercent))}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
