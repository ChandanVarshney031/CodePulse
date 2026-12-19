"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  CircleDot,
  Code2,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  HeartPulse,
  Loader2,
  Search,
  Share2,
  ShieldCheck,
  Star,
  Swords,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { scoreRepositoryHealth, type RepositoryHealth } from "@/lib/repository-health";
import {
  buildRepoCompareUrlSearch,
  isValidRepoFullName,
  parseRepoCompareQueryParams,
} from "@/app/(dashboard)/compare/repositories/repo-compare-url";

export interface RepoLanguageEntry {
  language: string;
  bytes: number;
  percentage: number;
  color: string;
}

export interface RepositoryCompareData {
  fullName: string;
  description?: string;
  url: string;
  isPrivate: boolean;
  license: string | null;
  stars: number;
  forks: number;
  contributorsCount: number | null;
  recentCommitsCount: number | null;
  openPullRequests: number | null;
  languages: RepoLanguageEntry[];
  health: RepositoryHealth;
  branches: string[];
}

interface MetricComparisonRow {
  key: string;
  label: string;
  val1: number | null;
  val2: number | null;
  higherIsBetter: boolean;
  suffix?: string;
  icon: typeof Star;
}

function determineStrongerSide(
  val1: number | null,
  val2: number | null,
  higherIsBetter: boolean,
): "left" | "right" | "tie" | "none" {
  if (val1 === null || val2 === null) return "none";
  if (val1 === val2) return "tie";
  if (higherIsBetter) {
    return val1 > val2 ? "left" : "right";
  }
  return val1 < val2 ? "left" : "right";
}

function formatMetricValue(val: number | null, suffix = ""): string {
  if (val === null || !Number.isFinite(val)) return "Unavailable";
  return `${val.toLocaleString("en-US")}${suffix}`;
}

function formatCommitRecency(lastCommitAt: string | null): string {
  if (lastCommitAt === null) return "Unavailable";
  if (!lastCommitAt) return "No commits";
  const parsed = new Date(lastCommitAt);
  if (Number.isNaN(parsed.getTime())) return "Unavailable";
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

async function fetchInspectedRepository(
  fullName: string,
): Promise<RepositoryCompareData> {
  const res = await fetch(
    `/api/github/repository-inspector?repo=${encodeURIComponent(fullName)}`,
    { headers: { Accept: "application/json" } },
  );

  if (!res.ok) {
    let message = `Unable to load "${fullName}" (HTTP ${res.status}).`;
    try {
      const payload = (await res.json()) as { error?: string };
      if (payload?.error) {
        message = `${fullName}: ${payload.error}`;
      }
    } catch {
      // Keep default message
    }
    throw new Error(message);
  }

  return (await res.json()) as RepositoryCompareData;
}

export function RepositoryCompareView() {
  const searchParams = useSearchParams();
  const searchParamsKey = searchParams.toString();

  const [input1, setInput1] = useState("");
  const [input2, setInput2] = useState("");
  const [repo1, setRepo1] = useState<RepositoryCompareData | null>(null);
  const [repo2, setRepo2] = useState<RepositoryCompareData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const lastHandledQueryRef = useRef<string | null>(null);

  const syncRepoCompareUrl = useCallback((r1: string, r2: string) => {
    if (typeof window === "undefined") return;
    const nextSearch = buildRepoCompareUrlSearch(window.location.search, r1, r2);
    const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, []);

  const handleCompare = useCallback(
    async (
      rawRepo1: string,
      rawRepo2: string,
      options: { syncUrl?: boolean } = {},
    ) => {
      const r1 = rawRepo1.trim();
      const r2 = rawRepo2.trim();

      if (!r1 || !r2) {
        setError("Enter two repositories in owner/name format to compare.");
        return;
      }

      const invalid = [r1, r2].filter((r) => !isValidRepoFullName(r));
      if (invalid.length > 0) {
        setError(
          `Invalid repository name: ${invalid.join(", ")}. Expected owner/name format.`,
        );
        return;
      }

      if (options.syncUrl !== false) {
        syncRepoCompareUrl(r1, r2);
      }

      setIsLoading(true);
      setError("");
      try {
        const [data1, data2] = await Promise.all([
          fetchInspectedRepository(r1),
          fetchInspectedRepository(r2),
        ]);
        setRepo1(data1);
        setRepo2(data2);
        syncRepoCompareUrl(data1.fullName, data2.fullName);
      } catch (err: unknown) {
        setRepo1(null);
        setRepo2(null);
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load repositories for comparison.",
        );
      } finally {
        setIsLoading(false);
      }
    },
    [syncRepoCompareUrl],
  );

  // Restore ?repo1=&repo2= on load or query change
  useEffect(() => {
    const { repo1: urlRepo1, repo2: urlRepo2, invalidRepos } =
      parseRepoCompareQueryParams(new URLSearchParams(searchParamsKey));

    if (lastHandledQueryRef.current === searchParamsKey) return;
    lastHandledQueryRef.current = searchParamsKey;

    if (urlRepo1) setInput1(urlRepo1);
    if (urlRepo2) setInput2(urlRepo2);

    if (invalidRepos.length > 0) {
      setRepo1(null);
      setRepo2(null);
      setError(
        `Invalid repository format in URL: ${invalidRepos.join(", ")}. Use owner/name.`,
      );
      return;
    }

    if (urlRepo1 && urlRepo2) {
      void handleCompare(urlRepo1, urlRepo2, { syncUrl: false });
    }
  }, [searchParamsKey, handleCompare]);

  const handleSwap = () => {
    const next1 = input2;
    const next2 = input1;
    setInput1(next1);
    setInput2(next2);
    setRepo1(repo2);
    setRepo2(repo1);
    if (next1.trim() && next2.trim()) {
      syncRepoCompareUrl(next1, next2);
    }
  };

  const handleCopyShareUrl = async () => {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Fallback: ignore if clipboard API unavailable
    }
  };

  const health1 = repo1
    ? scoreRepositoryHealth(repo1.health, repo1.license)
    : null;
  const health2 = repo2
    ? scoreRepositoryHealth(repo2.health, repo2.license)
    : null;

  const metricRows: MetricComparisonRow[] =
    repo1 && repo2
      ? [
          {
            key: "stars",
            label: "Stars",
            val1: repo1.stars,
            val2: repo2.stars,
            higherIsBetter: true,
            icon: Star,
          },
          {
            key: "forks",
            label: "Forks",
            val1: repo1.forks,
            val2: repo2.forks,
            higherIsBetter: true,
            icon: GitFork,
          },
          {
            key: "recentCommits",
            label: "Recent Commits (30d)",
            val1: repo1.recentCommitsCount,
            val2: repo2.recentCommitsCount,
            higherIsBetter: true,
            icon: GitCommitHorizontal,
          },
          {
            key: "openIssues",
            label: "Open Issues",
            val1: repo1.health.openIssues,
            val2: repo2.health.openIssues,
            higherIsBetter: false,
            icon: CircleDot,
          },
          {
            key: "contributors",
            label: "Contributors",
            val1: repo1.contributorsCount,
            val2: repo2.contributorsCount,
            higherIsBetter: true,
            icon: Users,
          },
          {
            key: "healthScore",
            label: "Health Score",
            val1: health1?.score ?? null,
            val2: health2?.score ?? null,
            higherIsBetter: true,
            suffix: " / 100",
            icon: HeartPulse,
          },
        ]
      : [];

  return (
    <div className="pb-16 min-h-screen">
      <div className="mx-auto max-w-5xl">
        {/* Header & Mode Switcher */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-black/10 dark:border-[rgba(255,255,255,0.1)] bg-gray-100 dark:bg-[#111] mb-4">
            <GitBranch className="w-3.5 h-3.5 text-emerald-500" />
            <span className="text-xs font-medium text-[#A1A1AA] uppercase tracking-widest">
              Repository Showdown
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white tracking-tight mb-3">
            Compare Repositories
          </h1>
          <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
            Evaluate two public GitHub libraries side by side across stars, forks, activity, contributors, languages, and health score.
          </p>

          <nav
            aria-label="Comparison Mode"
            className="inline-flex items-center gap-1 mt-5 p-1 rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5"
          >
            <Link
              href="/compare"
              className="px-4 py-1.5 rounded-lg text-xs font-medium text-[#A1A1AA] hover:text-gray-900 dark:hover:text-white transition-colors"
            >
              Developers
            </Link>
            <span
              aria-current="page"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-[#141414] text-gray-900 dark:text-white shadow-sm"
            >
              Repositories
            </span>
          </nav>
        </div>

        {/* Inputs */}
        <div className="mb-10">
          <div className="flex flex-col sm:flex-row items-stretch gap-3 max-w-2xl mx-auto">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#A1A1AA]" />
              <input
                aria-label="Repository 1 (owner/name)"
                placeholder="owner/repo #1 (e.g. facebook/react)"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-black/10 dark:border-[rgba(255,255,255,0.1)] bg-white dark:bg-[#0a0a0a] text-gray-900 dark:text-white text-sm placeholder:text-[#A1A1AA] focus:outline-none focus:border-emerald-500/50 transition-colors"
                type="text"
                value={input1}
                onChange={(e) => setInput1(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleCompare(input1, input2)}
              />
            </div>

            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={handleSwap}
                disabled={isLoading || (!input1 && !input2)}
                aria-label="Swap Repository 1 and Repository 2"
                className="flex items-center justify-center p-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 hover:bg-emerald-500/10 text-gray-700 dark:text-gray-300 transition-colors disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
            </div>

            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#A1A1AA]" />
              <input
                aria-label="Repository 2 (owner/name)"
                placeholder="owner/repo #2 (e.g. vuejs/core)"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-black/10 dark:border-[rgba(255,255,255,0.1)] bg-white dark:bg-[#0a0a0a] text-gray-900 dark:text-white text-sm placeholder:text-[#A1A1AA] focus:outline-none focus:border-emerald-500/50 transition-colors"
                type="text"
                value={input2}
                onChange={(e) => setInput2(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleCompare(input1, input2)}
              />
            </div>

            <button
              type="button"
              onClick={() => void handleCompare(input1, input2)}
              disabled={isLoading || !input1.trim() || !input2.trim()}
              className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-black dark:bg-white text-white dark:text-black text-sm font-semibold hover:bg-zinc-800 dark:hover:bg-zinc-100 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Swords className="w-4 h-4" />
              )}
              Compare
            </button>
          </div>

          {error && (
            <div
              role="alert"
              data-testid="repo-compare-error"
              className="flex items-center gap-2 p-3 mt-4 text-sm text-red-600 bg-red-50 dark:bg-red-500/10 dark:text-red-400 rounded-xl border border-red-200 dark:border-red-500/20 max-w-2xl mx-auto"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <p className="flex-1">{error}</p>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setError("")}
                className="hover:opacity-70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Comparison Results */}
        {repo1 && repo2 && health1 && health2 && (
          <div data-testid="repo-compare-results" className="space-y-6">
            {/* Share Bar + Repository Summary Headers */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#A1A1AA]">
                Comparing{" "}
                <span className="font-semibold text-white">{repo1.fullName}</span>{" "}
                vs{" "}
                <span className="font-semibold text-white">{repo2.fullName}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyShareUrl()}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-white/5 hover:bg-white/10 text-xs font-semibold text-gray-900 dark:text-white transition-colors cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Link Copied</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Copy Share URL</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { repo: repo1, health: health1 },
                { repo: repo2, health: health2 },
              ].map(({ repo, health }) => (
                <div
                  key={repo.fullName}
                  className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <a
                        href={repo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-lg font-bold text-gray-900 dark:text-white hover:underline"
                      >
                        <span className="truncate">{repo.fullName}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[#A1A1AA]" />
                      </a>
                      {repo.description && (
                        <p className="text-xs text-[#A1A1AA] mt-1 line-clamp-2">
                          {repo.description}
                        </p>
                      )}
                    </div>
                    <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-emerald-400 shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>
                        {health.score !== null
                          ? `${health.score}/100 (${health.grade})`
                          : "—"}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#A1A1AA]">
                    <span>License: {repo.license || "None"}</span>
                    <span>•</span>
                    <span>
                      Last commit: {formatCommitRecency(repo.health.lastCommitAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Side-by-Side Metric Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {metricRows.map((row) => {
                const Icon = row.icon;
                const winner = determineStrongerSide(
                  row.val1,
                  row.val2,
                  row.higherIsBetter,
                );

                return (
                  <div
                    key={row.key}
                    data-metric-row={row.key}
                    className="rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-5"
                  >
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <Icon className="w-4 h-4 text-[#A1A1AA]" />
                        <span className="text-xs uppercase tracking-wider font-semibold text-[#A1A1AA]">
                          {row.label}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#A1A1AA]">
                        {row.higherIsBetter ? "Higher is stronger" : "Fewer open is cleaner"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <div className="text-[11px] text-[#A1A1AA] truncate mb-1">
                          {repo1.fullName}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            data-testid={`metric-${row.key}-left`}
                            className={cn(
                              "text-xl font-bold font-mono",
                              winner === "left"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-gray-900 dark:text-white",
                            )}
                          >
                            {formatMetricValue(row.val1, row.suffix)}
                          </span>
                          {winner === "left" && (
                            <span
                              data-testid={`winner-${row.key}-left`}
                              className="text-[10px] font-bold uppercase tracking-wide text-emerald-500 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded"
                            >
                              Stronger
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-[11px] text-[#A1A1AA] truncate mb-1">
                          {repo2.fullName}
                        </div>
                        <div className="flex items-center justify-end gap-2 flex-wrap">
                          {winner === "right" && (
                            <span
                              data-testid={`winner-${row.key}-right`}
                              className="text-[10px] font-bold uppercase tracking-wide text-emerald-500 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded"
                            >
                              Stronger
                            </span>
                          )}
                          <span
                            data-testid={`metric-${row.key}-right`}
                            className={cn(
                              "text-xl font-bold font-mono",
                              winner === "right"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-gray-900 dark:text-white",
                            )}
                          >
                            {formatMetricValue(row.val2, row.suffix)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Side-by-Side Languages Breakdown */}
            <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-5">
              <div className="flex items-center gap-2 mb-4">
                <Code2 className="w-4 h-4 text-[#A1A1AA]" />
                <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
                  Languages Breakdown
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {[repo1, repo2].map((repo) => (
                  <div key={repo.fullName} className="space-y-2.5">
                    <div className="text-xs font-semibold text-[#A1A1AA]">
                      {repo.fullName}
                    </div>
                    {repo.languages.length === 0 ? (
                      <p className="text-xs text-[#A1A1AA]">
                        No language breakdown detected.
                      </p>
                    ) : (
                      repo.languages.slice(0, 5).map((lang) => (
                        <div key={lang.language} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-gray-900 dark:text-white font-medium">
                              {lang.language}
                            </span>
                            <span className="text-[#A1A1AA] font-mono">
                              {lang.percentage.toFixed(1)}%
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-black/5 dark:bg-white/5 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(4, Math.min(100, lang.percentage))}%`,
                                backgroundColor: lang.color,
                              }}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
