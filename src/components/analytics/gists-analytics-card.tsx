"use client";

import {
  AlertCircle,
  Code2,
  ExternalLink,
  FileCode2,
  RefreshCw,
  Star,
} from "lucide-react";
import { cn, formatNumber } from "@/lib/utils";
import type { GistsAnalyticsData } from "@/types";

interface GistsAnalyticsCardProps {
  data?: GistsAnalyticsData | null;
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
  className?: string;
}

function formatShortDate(rawDate: string): string {
  if (!rawDate) return "Recently";
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return "Recently";
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function GistsAnalyticsCard({
  data,
  isLoading = false,
  isError = false,
  errorMessage,
  onRetry,
  className,
}: GistsAnalyticsCardProps) {
  if (isLoading) {
    return (
      <section
        aria-label="Public GitHub Gists"
        aria-busy="true"
        data-testid="gists-loading"
        className={cn(
          "glass-card rounded-[32px] p-6 sm:p-8 border border-white/5 animate-pulse space-y-5",
          className,
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/5" />
            <div className="space-y-2">
              <div className="h-5 w-36 bg-white/5 rounded" />
              <div className="h-3 w-52 bg-white/5 rounded" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 rounded-2xl bg-white/5" />
          ))}
        </div>
        <div className="space-y-2">
          <div className="h-12 rounded-xl bg-white/5" />
          <div className="h-12 rounded-xl bg-white/5" />
        </div>
      </section>
    );
  }

  if (isError) {
    return (
      <section
        role="alert"
        aria-label="Public GitHub Gists Error"
        data-testid="gists-error"
        className={cn(
          "glass-card rounded-[32px] p-6 sm:p-8 border border-white/10 flex flex-col items-center justify-center text-center space-y-4",
          className,
        )}
      >
        <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
          <AlertCircle className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-bold text-white">
            Unable to load GitHub Gists
          </h2>
          <p className="text-xs text-muted-foreground max-w-md">
            {errorMessage || "The GitHub proxy encountered a temporary error fetching public gists."}
          </p>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-semibold text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        )}
      </section>
    );
  }

  const totalGists = data?.totalGists ?? 0;
  const totalStars = data?.totalStars ?? 0;
  const topLanguages = Array.isArray(data?.topLanguages) ? data.topLanguages : [];
  const latestGists = Array.isArray(data?.latestGists) ? data.latestGists : [];

  return (
    <section
      aria-label="Public GitHub Gists"
      className={cn(
        "glass-card rounded-[32px] p-6 sm:p-8 border border-white/5 relative overflow-hidden",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <FileCode2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white">
              Public GitHub Gists
            </h2>
            <p className="text-xs text-muted-foreground">
              Reusable code snippets, stars, and snippet languages
            </p>
          </div>
        </div>
      </div>

      {totalGists === 0 ? (
        <div
          data-testid="gists-empty-state"
          className="flex flex-col items-center justify-center text-center rounded-2xl border border-white/5 bg-white/[0.02] px-6 py-10"
        >
          <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-400 mb-3">
            <Code2 className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-semibold text-white mb-1">
            No public gists yet
          </h3>
          <p className="text-xs text-muted-foreground max-w-sm">
            Publish helpful code snippets or configuration templates on GitHub Gists to include them in your analytics footprint.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="text-xs text-muted-foreground mb-1">
                Public Gists
              </div>
              <div
                data-testid="gists-total-count"
                className="text-2xl font-black font-mono text-white"
              >
                {formatNumber(totalGists)}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
                <Star className="w-3.5 h-3.5 text-amber-400" />
                <span>Total Gist Stars</span>
              </div>
              <div
                data-testid="gists-stars-count"
                className="text-2xl font-black font-mono text-amber-400"
              >
                {formatNumber(totalStars)}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="text-xs text-muted-foreground mb-1.5">
                Top Gist Languages
              </div>
              {topLanguages.length > 0 ? (
                <div
                  data-testid="gists-languages-list"
                  className="flex flex-wrap gap-1.5"
                >
                  {topLanguages.slice(0, 3).map((item) => (
                    <span
                      key={item.language}
                      className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/20 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-300"
                    >
                      <span>{item.language}</span>
                      <span className="font-mono text-cyan-200/80">
                        {item.count}
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-400">Plain Text</div>
              )}
            </div>
          </div>

          {latestGists.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Latest Public Gists
              </h3>
              <ul
                aria-label="Latest public gists"
                className="divide-y divide-white/5 rounded-2xl border border-white/10 bg-white/[0.02]"
              >
                {latestGists.map((gist) => (
                  <li key={gist.id}>
                    <a
                      href={gist.htmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 hover:bg-white/[0.04] transition-colors rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-medium text-white">
                          <span className="truncate">{gist.description}</span>
                          <ExternalLink className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground mt-1">
                          <span>{gist.primaryLanguage}</span>
                          <span>
                            {gist.filesCount}{" "}
                            {gist.filesCount === 1 ? "file" : "files"}
                          </span>
                          <span>Updated {formatShortDate(gist.updatedAt)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-xs font-mono text-amber-400 shrink-0">
                        <Star className="w-3.5 h-3.5" />
                        <span>{formatNumber(gist.stars)}</span>
                      </div>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
