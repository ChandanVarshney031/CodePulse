"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Clock,
  Code2,
  ExternalLink,
  Info,
  KeyRound,
  Laptop,
  Loader2,
  RefreshCw,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient, extractData } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export interface WakaTimeMetricItem {
  name: string;
  hours: number;
  percent: number;
}

export interface WakaTimeWeeklySummary {
  weeklyCodingHours: number;
  dailyAverageMinutes: number;
  rangeText: string;
  topLanguages: WakaTimeMetricItem[];
  topEditors: WakaTimeMetricItem[];
  updatedAt: string;
}

export interface WakaTimeAnalyticsState {
  connected: boolean;
  stats: WakaTimeWeeklySummary | null;
  degraded: boolean;
  rateLimited?: boolean;
  invalidKey?: boolean;
  notice?: string;
}

interface WakaTimeAnalyticsCardProps {
  className?: string;
  initialState?: WakaTimeAnalyticsState | null;
}

export function WakaTimeAnalyticsCard({
  className,
  initialState = null,
}: WakaTimeAnalyticsCardProps) {
  const [state, setState] = useState<WakaTimeAnalyticsState | null>(initialState);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [isLoading, setIsLoading] = useState(initialState === null);
  const [isMutating, setIsMutating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.get("/settings/wakatime");
      const data = extractData<WakaTimeAnalyticsState>(res);
      setState(data);
    } catch {
      // Degrade gracefully when WakaTime backend telemetry cannot be reached
      setState({
        connected: false,
        stats: null,
        degraded: true,
        notice: "Unable to load WakaTime status right now.",
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialState !== null) return;
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (!cancelled) {
        await loadAnalytics();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialState, loadAnalytics]);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setErrorMsg("Enter your WakaTime Secret API Key.");
      return;
    }

    setIsMutating(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.put("/settings/wakatime", {
        apiKey: trimmed,
      });
      const data = extractData<WakaTimeAnalyticsState>(res);
      setState(data);
      setApiKeyInput("");
      toast.success("WakaTime account connected.");
    } catch (err) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ||
        (err instanceof Error
          ? err.message
          : "Invalid WakaTime API key. Please check your key and try again.");
      setErrorMsg(message);
    } finally {
      setIsMutating(false);
    }
  };

  const handleDisconnect = async () => {
    setIsMutating(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.delete("/settings/wakatime");
      const data = extractData<WakaTimeAnalyticsState>(res);
      setState(data);
      setApiKeyInput("");
      toast.success("WakaTime disconnected and cached data removed.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to disconnect WakaTime.",
      );
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <section
      data-testid="wakatime-analytics-card"
      aria-label="WakaTime Coding Activity"
      className={cn(
        "glass-card rounded-[32px] p-6 sm:p-8 border border-white/5 space-y-5",
        className,
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <Clock className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">
              WakaTime Coding Activity
            </h2>
            <p className="text-xs text-slate-400">
              Weekly coding hours, languages, and editors from your encrypted WakaTime connection.
            </p>
          </div>
        </div>

        {state?.connected && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAnalytics()}
              disabled={isLoading || isMutating}
              aria-label="Refresh WakaTime stats"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-white/10 text-slate-300 hover:bg-white/5 transition-colors"
            >
              <RefreshCw
                className={cn("w-3.5 h-3.5", isLoading && "animate-spin")}
                aria-hidden="true"
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={isMutating}
              aria-label="Disconnect WakaTime account"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20 hover:bg-rose-500/20 transition-colors"
            >
              <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
              Disconnect
            </button>
          </div>
        )}
      </div>

      {isLoading && !state ? (
        <div
          data-testid="wakatime-loading"
          className="flex items-center gap-2 text-xs text-slate-400 py-4"
        >
          <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
          <span>Loading WakaTime activity…</span>
        </div>
      ) : !state?.connected ? (
        <form
          onSubmit={handleConnect}
          data-testid="wakatime-connect-form"
          className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-300">
            <span className="flex items-center gap-1.5 font-medium">
              <KeyRound className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Connect with your WakaTime Secret API Key (encrypted at rest, never returned to browser)
            </span>
            <a
              href="https://wakatime.com/settings/api-key"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-emerald-400 hover:underline shrink-0"
            >
              <span>Get API Key</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              autoComplete="off"
              placeholder="waka_xxxxxxxxxxxxxxxxxxxxxxxx"
              aria-label="WakaTime API Key"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              className="flex-1 px-3.5 py-2 rounded-xl border border-white/10 bg-black/40 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/40"
            />
            <button
              type="submit"
              disabled={isMutating}
              className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-emerald-500 text-black hover:bg-emerald-400 disabled:opacity-50 transition-colors"
            >
              {isMutating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Connect WakaTime
            </button>
          </div>

          {errorMsg && (
            <p
              role="alert"
              data-testid="wakatime-error"
              className="text-xs text-rose-400 flex items-center gap-1.5"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </p>
          )}
        </form>
      ) : (
        <div className="space-y-4">
          {state.degraded && state.notice && (
            <div
              role="status"
              data-testid="wakatime-degraded-notice"
              className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-300 flex items-start gap-2"
            >
              <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{state.notice}</span>
            </div>
          )}

          {state.stats ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Weekly Coding Hours */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 flex flex-col justify-between">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">
                    Weekly Coding Hours ({state.stats.rangeText})
                  </div>
                  <div
                    data-testid="wakatime-weekly-hours"
                    className="mt-2 text-3xl font-black text-emerald-400 tabular-nums"
                  >
                    {state.stats.weeklyCodingHours} hrs
                  </div>
                </div>
                <p className="text-xs text-slate-400 mt-3">
                  Daily avg: {state.stats.dailyAverageMinutes} mins/day
                </p>
              </div>

              {/* Top Languages */}
              <div
                data-testid="wakatime-languages"
                className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-3"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <Code2 className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  Top Languages
                </div>
                {state.stats.topLanguages.length > 0 ? (
                  <ul className="space-y-2 text-xs">
                    {state.stats.topLanguages.slice(0, 4).map((lang) => (
                      <li key={lang.name} className="space-y-1">
                        <div className="flex justify-between text-slate-200">
                          <span className="font-medium">{lang.name}</span>
                          <span className="text-slate-400 tabular-nums">
                            {lang.hours} hrs ({lang.percent}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-sky-400"
                            style={{ width: `${Math.min(100, Math.max(0, lang.percent))}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-400">No language activity logged yet.</p>
                )}
              </div>

              {/* Top Editors */}
              <div
                data-testid="wakatime-editors"
                className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-3"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <Laptop className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
                  Top Editors
                </div>
                {state.stats.topEditors.length > 0 ? (
                  <ul className="space-y-2 text-xs">
                    {state.stats.topEditors.slice(0, 4).map((editor) => (
                      <li key={editor.name} className="space-y-1">
                        <div className="flex justify-between text-slate-200">
                          <span className="font-medium">{editor.name}</span>
                          <span className="text-slate-400 tabular-nums">
                            {editor.hours} hrs ({editor.percent}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-purple-400"
                            style={{ width: `${Math.min(100, Math.max(0, editor.percent))}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-400">No editor activity logged yet.</p>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              WakaTime is connected, and weekly coding totals will appear once stats are ready.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
