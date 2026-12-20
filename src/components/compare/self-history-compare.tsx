"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import ReactECharts from "echarts-for-react";
import {
  Camera,
  CheckCircle2,
  History,
  Loader2,
  ShieldCheck,
  Trash2,
  TrendingDown,
  TrendingUp,
  Minus,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient, extractData } from "@/lib/api-client";
import { useCurrentUser } from "@/hooks/api/use-auth";
import { cn } from "@/lib/utils";
import {
  SNAPSHOT_METRIC_META,
  SNAPSHOT_PERIOD_OPTIONS,
  TREND_CHART_METRICS,
  formatSnapshotDelta,
  formatSnapshotMetricValue,
  type SnapshotComparisonResponse,
  type SnapshotMetricKey,
} from "./snapshot-deltas";

interface SelfHistoryCompareProps {
  onCapturedSnapshot?: () => void;
}

export function SelfHistoryCompare({ onCapturedSnapshot }: SelfHistoryCompareProps) {
  const { data: currentUser, isLoading: isAuthLoading } = useCurrentUser();
  const [periodDays, setPeriodDays] = useState<number>(30);
  const [selectedChartMetric, setSelectedChartMetric] =
    useState<SnapshotMetricKey>("score");
  const [comparison, setComparison] = useState<SnapshotComparisonResponse | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const loadComparison = useCallback(async (days: number) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.get(`/users/snapshots/compare?days=${days}`);
      const payload = extractData<SnapshotComparisonResponse>(res);
      setComparison(payload);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Unable to load snapshot comparison right now.";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!currentUser?.id) return;
    loadComparison(periodDays);
  }, [currentUser?.id, periodDays, loadComparison]);

  const handleToggleOptIn = async () => {
    if (!comparison) return;
    const nextEnabled = !comparison.enabled;
    setIsMutating(true);
    try {
      await apiClient.put("/users/snapshots/opt-in", { enabled: nextEnabled });
      toast.success(
        nextEnabled
          ? "Daily metric snapshots enabled."
          : "Daily metric snapshots paused.",
      );
      await loadComparison(periodDays);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update snapshot preference",
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleCaptureToday = async () => {
    setIsMutating(true);
    try {
      const res = await apiClient.post("/users/snapshots");
      const data = extractData<{
        created: boolean;
        alreadyExistsToday: boolean;
      }>(res);
      if (data.alreadyExistsToday) {
        toast.info("Today's snapshot has already been captured.");
      } else {
        toast.success("Today's metric snapshot saved.");
      }
      await loadComparison(periodDays);
      onCapturedSnapshot?.();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to capture daily snapshot",
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleDeleteSnapshot = async (snapshotId: string, snapshotDay: string) => {
    setIsMutating(true);
    try {
      await apiClient.delete(`/users/snapshots/${snapshotId}`);
      toast.success(`Deleted snapshot from ${snapshotDay}.`);
      await loadComparison(periodDays);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete snapshot",
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleDeleteAll = async () => {
    if (!confirmClearAll) {
      setConfirmClearAll(true);
      return;
    }
    setIsMutating(true);
    try {
      const res = await apiClient.delete("/users/snapshots");
      const data = extractData<{ deletedCount: number }>(res);
      toast.success(`Deleted ${data.deletedCount} snapshot(s).`);
      setConfirmClearAll(false);
      await loadComparison(periodDays);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete snapshots",
      );
    } finally {
      setIsMutating(false);
    }
  };

  const selectedMeta = useMemo(
    () =>
      SNAPSHOT_METRIC_META.find((m) => m.key === selectedChartMetric) ??
      SNAPSHOT_METRIC_META[0],
    [selectedChartMetric],
  );

  const chartOption = useMemo(() => {
    const series = comparison?.series ?? [];
    const dates = series.map((s) => s.snapshotDay);
    const values = series.map((s) => s[selectedChartMetric] ?? 0);

    return {
      tooltip: {
        trigger: "axis",
      },
      grid: {
        top: 24,
        right: 20,
        bottom: 28,
        left: 48,
      },
      xAxis: {
        type: "category",
        data: dates,
        axisLabel: { color: "#A1A1AA", fontSize: 11 },
        axisLine: { lineStyle: { color: "rgba(161,161,170,0.25)" } },
      },
      yAxis: {
        type: "value",
        inverse: Boolean(selectedMeta.lowerIsBetter),
        axisLabel: { color: "#A1A1AA", fontSize: 11 },
        splitLine: { lineStyle: { color: "rgba(161,161,170,0.12)" } },
      },
      series: [
        {
          name: selectedMeta.label,
          type: "line",
          smooth: true,
          symbolSize: 8,
          data: values,
          lineStyle: { width: 3, color: "#00D26A" },
          itemStyle: { color: "#00D26A" },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: "rgba(0, 210, 106, 0.25)" },
                { offset: 1, color: "rgba(0, 210, 106, 0.02)" },
              ],
            },
          },
        },
      ],
    };
  }, [comparison?.series, selectedChartMetric, selectedMeta]);

  if (isAuthLoading) {
    return (
      <div className="rounded-3xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0D0D0F] p-10 text-center">
        <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#00D26A]" />
        <p className="mt-3 text-sm text-[#A1A1AA]">Checking authentication…</p>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="rounded-3xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0D0D0F] p-10 text-center max-w-2xl mx-auto">
        <div className="w-12 h-12 rounded-2xl bg-[#00D26A]/10 text-[#00D26A] flex items-center justify-center mx-auto mb-4">
          <History className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-gray-900 dark:text-white">
          Track Your Personal Progress
        </h2>
        <p className="mt-2 text-sm text-[#A1A1AA] max-w-md mx-auto">
          Sign in with your CodePulse account to opt in to daily metric snapshots,
          inspect month-over-month deltas, and view your personal trend chart.
        </p>
      </div>
    );
  }

  const series = comparison?.series ?? [];
  const enabled = comparison?.enabled ?? false;
  const hasCapturedToday = comparison?.hasCapturedToday ?? false;

  return (
    <section
      aria-label="Compare with past self"
      className="space-y-6"
    >
      {/* Controls & Opt-in Header */}
      <div className="rounded-3xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0D0D0F] p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#00D26A]" />
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">
              Self-History Metric Snapshots
            </h2>
            <span
              className={cn(
                "text-[11px] font-semibold px-2.5 py-0.5 rounded-full",
                enabled
                  ? "bg-[#00D26A]/15 text-[#00D26A]"
                  : "bg-black/5 dark:bg-white/10 text-[#A1A1AA]",
              )}
            >
              {enabled ? "Opted In" : "Opted Out"}
            </span>
          </div>
          <p className="text-xs text-[#A1A1AA]">
            Snapshots are strictly opt-in, stored with schema version 1, and capped at
            one snapshot per UTC day. You can delete any snapshot at any time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Enable daily metric snapshots"
            disabled={isMutating || isLoading || !comparison}
            onClick={handleToggleOptIn}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition-colors",
              enabled
                ? "border-[#00D26A]/40 bg-[#00D26A]/10 text-[#00D26A] hover:bg-[#00D26A]/20"
                : "border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 text-gray-900 dark:text-white hover:bg-black/10 dark:hover:bg-white/10",
            )}
          >
            {enabled ? "Disable Snapshots" : "Enable Daily Snapshots"}
          </button>

          <button
            type="button"
            disabled={!enabled || hasCapturedToday || isMutating || isLoading}
            onClick={handleCaptureToday}
            className={cn(
              "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors",
              hasCapturedToday
                ? "bg-emerald-500/15 text-emerald-500 cursor-not-allowed"
                : enabled
                  ? "bg-[#00D26A] text-black hover:bg-[#00B85C]"
                  : "bg-black/10 dark:bg-white/10 text-[#A1A1AA] cursor-not-allowed",
            )}
          >
            {hasCapturedToday ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Captured Today
              </>
            ) : (
              <>
                <Camera className="w-4 h-4" />
                Capture Today&apos;s Snapshot
              </>
            )}
          </button>
        </div>
      </div>

      {/* Period Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Comparison period"
          className="inline-flex items-center gap-1 p-1 rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5"
        >
          {SNAPSHOT_PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.days}
              type="button"
              aria-pressed={periodDays === opt.days}
              onClick={() => setPeriodDays(opt.days)}
              className={cn(
                "px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors",
                periodDays === opt.days
                  ? "bg-white dark:bg-[#141414] text-gray-900 dark:text-white shadow-sm"
                  : "text-[#A1A1AA] hover:text-gray-900 dark:hover:text-white",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {comparison?.baselineSnapshot && (
          <p className="text-xs text-[#A1A1AA]">
            Comparing current stats against baseline from{" "}
            <span className="font-semibold text-gray-900 dark:text-white">
              {comparison.baselineSnapshot.snapshotDay}
            </span>
          </p>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-400"
        >
          {error}
        </div>
      )}

      {isLoading && !comparison ? (
        <div className="rounded-3xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0D0D0F] p-12 text-center">
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#00D26A]" />
          <p className="mt-2 text-xs text-[#A1A1AA]">Loading snapshot history…</p>
        </div>
      ) : comparison ? (
        <>
          {/* Metric Deltas Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {SNAPSHOT_METRIC_META.map((meta) => {
              const entry = comparison.deltas[meta.key];
              const formatted = formatSnapshotDelta(entry, meta);
              return (
                <div
                  key={meta.key}
                  data-testid={`delta-card-${meta.key}`}
                  className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0D0D0F] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#A1A1AA]">
                      {meta.label}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full",
                        formatted.direction === "flat"
                          ? "bg-black/5 dark:bg-white/10 text-[#A1A1AA]"
                          : formatted.isImprovement
                            ? "bg-[#00D26A]/15 text-[#00D26A]"
                            : "bg-amber-500/15 text-amber-400",
                      )}
                    >
                      {formatted.direction === "up" && (
                        <TrendingUp className="w-3 h-3" />
                      )}
                      {formatted.direction === "down" && (
                        <TrendingDown className="w-3 h-3" />
                      )}
                      {formatted.direction === "flat" && (
                        <Minus className="w-3 h-3" />
                      )}
                      {formatted.deltaText}
                      {formatted.percentText ? ` (${formatted.percentText})` : ""}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-bold text-gray-900 dark:text-white">
                      {formatSnapshotMetricValue(entry.current, meta)}
                    </span>
                    <span className="text-[11px] text-[#A1A1AA]">
                      was {formatSnapshotMetricValue(entry.baseline, meta)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Trend Chart */}
          <div className="rounded-3xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0D0D0F] p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  {selectedMeta.label} Trend ({periodDays}d)
                </h3>
                <p className="text-xs text-[#A1A1AA]">
                  {series.length > 0
                    ? `Showing ${series.length} stored snapshot(s)`
                    : "No snapshots stored yet for this window."}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TREND_CHART_METRICS.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setSelectedChartMetric(m.key)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors",
                      selectedChartMetric === m.key
                        ? "bg-[#00D26A] text-black font-semibold"
                        : "bg-black/5 dark:bg-white/5 text-[#A1A1AA] hover:text-gray-900 dark:hover:text-white",
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {series.length > 0 ? (
              <div data-testid="snapshot-trend-chart" className="w-full h-64">
                <ReactECharts
                  option={chartOption}
                  style={{ height: "100%", width: "100%" }}
                  opts={{ renderer: "svg" }}
                />
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-black/15 dark:border-white/15 p-8 text-center text-xs text-[#A1A1AA]">
                {enabled
                  ? "Capture your first snapshot above to begin plotting your trend chart."
                  : "Enable daily metric snapshots above to capture history automatically."}
              </div>
            )}
          </div>

          {/* Saved Snapshots & Deletion Controls */}
          <div className="rounded-3xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0D0D0F] p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  Stored Snapshots
                </h3>
                <p className="text-xs text-[#A1A1AA]">
                  Remove individual days or clear your entire snapshot history.
                </p>
              </div>
              {series.length > 0 && (
                <div className="flex items-center gap-2">
                  {confirmClearAll && (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-black/5 dark:bg-white/5 text-[#A1A1AA]"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={handleDeleteAll}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {confirmClearAll ? "Confirm Delete All" : "Delete All Snapshots"}
                  </button>
                </div>
              )}
            </div>

            {series.length === 0 ? (
              <p className="text-xs text-[#A1A1AA]">No snapshots recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-black/10 dark:border-white/10 text-[#A1A1AA]">
                      <th className="py-2 pr-4 font-medium">Date</th>
                      <th className="py-2 pr-4 font-medium">Version</th>
                      <th className="py-2 pr-4 font-medium">Score</th>
                      <th className="py-2 pr-4 font-medium">Commits</th>
                      <th className="py-2 pr-4 font-medium">XP</th>
                      <th className="py-2 pr-4 font-medium">Rank</th>
                      <th className="py-2 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...series].reverse().map((snap) => (
                      <tr
                        key={snap.id}
                        className="border-b border-black/5 dark:border-white/5 last:border-none"
                      >
                        <td className="py-2.5 pr-4 font-semibold text-gray-900 dark:text-white">
                          {snap.snapshotDay}
                        </td>
                        <td className="py-2.5 pr-4 text-[#A1A1AA]">v{snap.version}</td>
                        <td className="py-2.5 pr-4">{snap.score}</td>
                        <td className="py-2.5 pr-4">{snap.totalCommits}</td>
                        <td className="py-2.5 pr-4">{snap.xp}</td>
                        <td className="py-2.5 pr-4">#{snap.rank}</td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            disabled={isMutating}
                            aria-label={`Delete snapshot ${snap.snapshotDay}`}
                            onClick={() =>
                              handleDeleteSnapshot(snap.id, snap.snapshotDay)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-red-400 hover:bg-red-500/10 transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}
