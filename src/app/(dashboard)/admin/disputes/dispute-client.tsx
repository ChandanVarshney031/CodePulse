"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Pause,
  Play,
  Gavel,
  ShieldCheck,
  Activity,
  Loader2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient, extractData } from "@/lib/api-client";

export type OverrideRuling =
  | "INVALIDATE_MATCH"
  | "AWARD_WIN_PLAYER_A"
  | "AWARD_WIN_PLAYER_B"
  | "SCHEDULE_REMATCH";

export type BackendDisputeVerdict =
  | "NULLIFY_MATCH"
  | "AWARD_WIN_TO_VICTIM"
  | "BAN_CHEATER"
  | "DISMISS_WITH_PENALTY"
  | "NO_ACTION";

export const RULING_TO_BACKEND_VERDICT: Record<
  OverrideRuling,
  BackendDisputeVerdict
> = {
  INVALIDATE_MATCH: "NULLIFY_MATCH",
  AWARD_WIN_PLAYER_A: "AWARD_WIN_TO_VICTIM",
  AWARD_WIN_PLAYER_B: "AWARD_WIN_TO_VICTIM",
  SCHEDULE_REMATCH: "NO_ACTION",
};

export interface TelemetryFrame {
  timestampMs: number;
  playerAKeystroke: string;
  playerACode: string;
  playerBKeystroke: string;
  playerBCode: string;
  serverOutput: string;
  latencyAMs: number;
  latencyBMs: number;
}

export interface DisputeSummaryItem {
  id: string;
  battleId: string;
  reason?: string;
  status?: string;
  verdict?: string;
}

interface RawTimeTravelFrame {
  relativeOffsetMs?: number;
  timestampMs?: number;
  playerId?: string;
  delta?: string;
  playerAKeystroke?: string;
  playerACode?: string;
  playerBKeystroke?: string;
  playerBCode?: string;
  serverOutput?: string;
  latencyAMs?: number;
  latencyBMs?: number;
}

interface RawTimeTravelSnapshot {
  disputeId?: string;
  battleId?: string;
  frames?: RawTimeTravelFrame[];
  testCasesStdout?: string;
  testCasesStderr?: string;
  finalCodeState?: string;
  networkRttTelemetry?: { playerAMs?: number; playerBMs?: number };
}

export function normalizeDisputeFrames(
  snapshot: RawTimeTravelSnapshot | null | undefined,
): TelemetryFrame[] {
  const rawFrames = Array.isArray(snapshot?.frames) ? snapshot.frames : [];
  if (rawFrames.length === 0) return [];

  return rawFrames.map((frame, index) => ({
    timestampMs: Number(frame.timestampMs ?? frame.relativeOffsetMs ?? index * 500),
    playerAKeystroke: String(
      frame.playerAKeystroke ??
        (frame.playerId === "playerB" ? "—" : frame.delta ?? ""),
    ),
    playerACode: String(
      frame.playerACode ?? snapshot?.finalCodeState ?? "// Snapshot recorded",
    ),
    playerBKeystroke: String(
      frame.playerBKeystroke ??
        (frame.playerId === "playerB" ? frame.delta ?? "" : "—"),
    ),
    playerBCode: String(frame.playerBCode ?? "// Opponent buffer"),
    serverOutput: String(
      frame.serverOutput ??
        snapshot?.testCasesStderr ??
        snapshot?.testCasesStdout ??
        "Telemetry frame synchronized",
    ),
    latencyAMs: Number(
      frame.latencyAMs ?? snapshot?.networkRttTelemetry?.playerAMs ?? 0,
    ),
    latencyBMs: Number(
      frame.latencyBMs ?? snapshot?.networkRttTelemetry?.playerBMs ?? 0,
    ),
  }));
}

export const DEFAULT_DISPUTE_FRAMES: TelemetryFrame[] = [
  {
    timestampMs: 0,
    playerAKeystroke: "const solve = (a) => {",
    playerACode: "const solve = (a) => {\n  return a;\n};",
    playerBKeystroke: "function solve(a) {",
    playerBCode: "function solve(a) {\n  return a;\n}",
    serverOutput: "Compiling submissions...",
    latencyAMs: 18,
    latencyBMs: 24,
  },
  {
    timestampMs: 3500,
    playerAKeystroke: "if (a == null) return 0;",
    playerACode: "const solve = (a) => {\n  if (a == null) return 0;\n  return a;\n};",
    playerBKeystroke: "if (!a) return 0;",
    playerBCode: "function solve(a) {\n  if (!a) return 0;\n  return a;\n}",
    serverOutput: "Compiler runner timeout on test case #4",
    latencyAMs: 21,
    latencyBMs: 145,
  },
];

export interface AdminDisputeDashboardProps {
  disputeId?: string;
  matchId?: string;
  frames?: TelemetryFrame[];
}

export const AdminDisputeDashboard: React.FC<AdminDisputeDashboardProps> = ({
  disputeId: propDisputeId,
  matchId: propMatchId,
  frames: propFrames,
}) => {
  const hasExplicitFrames = Array.isArray(propFrames);
  const [disputes, setDisputes] = useState<DisputeSummaryItem[]>([]);
  const [selectedDisputeId, setSelectedDisputeId] = useState<string>(
    propDisputeId || "",
  );
  const [remoteFrames, setRemoteFrames] = useState<TelemetryFrame[]>([]);
  const [loadedKey, setLoadedKey] = useState<string>(
    hasExplicitFrames ? "explicit" : "",
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const [timestampMs, setTimestampMs] = useState<number>(0);
  const [paused, setPaused] = useState<boolean>(true);
  const [judgeReason, setJudgeReason] = useState<string>("");
  const [activeRuling, setActiveRuling] = useState<string | null>(null);
  const [isSubmittingRuling, setIsSubmittingRuling] = useState(false);

  useEffect(() => {
    if (hasExplicitFrames) return;
    let cancelled = false;

    async function loadDisputeQueue() {
      try {
        const listRes = await apiClient.get("/disputes/admin/all");
        const listData = extractData<DisputeSummaryItem[]>(listRes);
        const items = Array.isArray(listData) ? listData : [];

        if (!cancelled) {
          setDisputes(items);
          const nextId = propDisputeId || items[0]?.id || "";
          setSelectedDisputeId((prev) => prev || nextId);
          setErrorMsg(null);
          if (!nextId) {
            setRemoteFrames([]);
            setLoadedKey(`empty:${retryTick}`);
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Failed to load dispute queue from DisputeService.",
          );
          setLoadedKey(`error:${retryTick}`);
        }
      }
    }

    void loadDisputeQueue();
    return () => {
      cancelled = true;
    };
  }, [hasExplicitFrames, propDisputeId, retryTick]);

  useEffect(() => {
    if (hasExplicitFrames || !selectedDisputeId) return;
    let cancelled = false;

    async function loadSnapshot() {
      try {
        const snapRes = await apiClient.get(
          `/disputes/${encodeURIComponent(selectedDisputeId)}/time-travel`,
        );
        const snap = extractData<RawTimeTravelSnapshot>(snapRes);
        const fetchedFrames = normalizeDisputeFrames(snap);

        if (!cancelled) {
          setRemoteFrames(fetchedFrames);
          setTimestampMs(fetchedFrames[0]?.timestampMs ?? 0);
          setErrorMsg(null);
          setLoadedKey(`loaded:${selectedDisputeId}:${retryTick}`);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setRemoteFrames([]);
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Failed to load dispute snapshot from DisputeService.",
          );
          setLoadedKey(`error:${retryTick}`);
        }
      }
    }

    void loadSnapshot();
    return () => {
      cancelled = true;
    };
  }, [hasExplicitFrames, selectedDisputeId, retryTick]);

  const activeDispute =
    disputes.find((d) => d.id === selectedDisputeId) ?? disputes[0];
  const activeDisputeId = propDisputeId || activeDispute?.id || "unassigned";
  const activeMatchId = propMatchId || activeDispute?.battleId || "pending";
  const frames = hasExplicitFrames ? propFrames : remoteFrames;
  const maxMs = frames[frames.length - 1]?.timestampMs ?? 0;

  useEffect(() => {
    if (paused || frames.length <= 1) return;
    const timer = window.setInterval(() => {
      setTimestampMs((prev) => (prev + 500 > maxMs ? 0 : prev + 500));
    }, 500);
    return () => window.clearInterval(timer);
  }, [paused, frames.length, maxMs]);

  const currentFrame = useMemo<TelemetryFrame | null>(() => {
    if (frames.length === 0) return null;
    let chosen = frames[0];
    for (const f of frames) {
      if (f.timestampMs <= timestampMs) {
        chosen = f;
      }
    }
    return chosen;
  }, [frames, timestampMs]);

  const applyRuling = async (ruling: OverrideRuling) => {
    if (isSubmittingRuling) {
      return;
    }
    if (!activeDisputeId || activeDisputeId === "unassigned") {
      if (hasExplicitFrames) {
        setActiveRuling(ruling);
      }
      return;
    }
    setIsSubmittingRuling(true);
    try {
      const verdict = RULING_TO_BACKEND_VERDICT[ruling];
      const adminNotes = `${ruling}: ${judgeReason.trim() || "Administrative adjudication applied"}`;
      await apiClient.patch(
        `/disputes/admin/${encodeURIComponent(activeDisputeId)}/resolve`,
        {
          verdict,
          adminNotes,
        },
      );
      setActiveRuling(ruling);
      toast.success(`Ruling ${ruling} persisted (${verdict}).`);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to persist dispute ruling.",
      );
    } finally {
      setIsSubmittingRuling(false);
    }
  };

  const isLoading = !hasExplicitFrames && loadedKey === "";

  return (
    <div className="space-y-6 rounded-2xl border border-white/10 bg-black/60 p-6 text-white backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-red-500/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-red-400 border border-red-500/20">
              DISPUTED MATCH REVIEW
            </span>
            <span className="font-mono text-xs text-zinc-400">
              ID: {activeDisputeId}
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-black tracking-tight">
            Match Telemetry Scrubber &amp; Ruling Engine
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {disputes.length > 1 && (
            <select
              aria-label="Select dispute"
              value={selectedDisputeId}
              onChange={(e) => {
                setSelectedDisputeId(e.target.value);
                setActiveRuling(null);
              }}
              className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-1.5 font-mono text-xs text-white"
            >
              {disputes.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.id} ({d.status || "PENDING"})
                </option>
              ))}
            </select>
          )}
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-zinc-900/80 px-3 py-1.5 font-mono text-xs">
            <Activity className="h-4 w-4 text-emerald-400" />
            <span>Match: {activeMatchId}</span>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div
          data-testid="disputes-loading"
          className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-zinc-950/60 p-10 text-xs text-zinc-400"
        >
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          <span>Loading dispute queue and forensic frames...</span>
        </div>
      ) : errorMsg ? (
        <div
          role="alert"
          data-testid="disputes-error"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            {errorMsg}
          </span>
          <button
            type="button"
            onClick={() => {
              setLoadedKey("");
              setErrorMsg(null);
              setRetryTick((n) => n + 1);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 px-2.5 py-1 font-medium text-rose-100 hover:bg-rose-500/20"
          >
            <RefreshCw className="h-3 w-3" /> Retry
          </button>
        </div>
      ) : !currentFrame ? (
        <div
          data-testid="disputes-empty"
          className="rounded-xl border border-white/10 bg-zinc-950/60 p-8 text-center text-xs text-zinc-400"
        >
          No open match disputes or time-travel telemetry frames found.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-cyan-500/20 bg-cyan-950/10 p-4">
              <div className="flex items-center justify-between text-xs text-cyan-300">
                <span className="font-semibold">Player A Snapshot</span>
                <span className="font-mono">{currentFrame.latencyAMs} ms ping</span>
              </div>
              <div className="text-xs text-zinc-400">
                Recent Keystroke: <code className="text-white">{currentFrame.playerAKeystroke}</code>
              </div>
              <pre
                data-testid="player-a-code"
                className="overflow-x-auto rounded bg-black/60 p-3 font-mono text-xs text-cyan-200"
              >
                {currentFrame.playerACode}
              </pre>
            </div>

            <div className="space-y-2 rounded-xl border border-purple-500/20 bg-purple-950/10 p-4">
              <div className="flex items-center justify-between text-xs text-purple-300">
                <span className="font-semibold">Player B Snapshot</span>
                <span className="font-mono">{currentFrame.latencyBMs} ms ping</span>
              </div>
              <div className="text-xs text-zinc-400">
                Recent Keystroke: <code className="text-white">{currentFrame.playerBKeystroke}</code>
              </div>
              <pre
                data-testid="player-b-code"
                className="overflow-x-auto rounded bg-black/60 p-3 font-mono text-xs text-purple-200"
              >
                {currentFrame.playerBCode}
              </pre>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-zinc-950/60 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-zinc-300">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="rounded-lg border border-white/10 bg-zinc-900 p-1.5 hover:bg-zinc-800"
                >
                  {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                </button>
                <span className="font-mono">Sync Scrubber</span>
              </div>
              <span data-testid="scrubber-timestamp-ms" className="font-mono text-indigo-300">
                {timestampMs} ms / {maxMs} ms
              </span>
            </div>

            <input
              data-testid="timeline-scrubber"
              type="range"
              min={0}
              max={maxMs}
              step={100}
              value={timestampMs}
              onChange={(e) => setTimestampMs(Number(e.target.value))}
              className="w-full accent-indigo-500"
            />

            <div className="rounded bg-black/40 p-2 text-xs font-mono text-zinc-300">
              <span className="text-zinc-500">Runner Telemetry: </span>
              <span data-testid="server-test-output">{currentFrame.serverOutput}</span>
            </div>
          </div>
        </>
      )}

      <div className="rounded-xl border border-amber-500/20 bg-amber-950/10 p-4 space-y-3">
        <div className="flex items-center gap-2 text-amber-300 text-sm font-bold">
          <Gavel className="h-4 w-4" />
          <span>Adjudication &amp; Override Actions</span>
        </div>

        <textarea
          value={judgeReason}
          onChange={(e) => setJudgeReason(e.target.value)}
          placeholder="Detailed reasoning for administrative override..."
          rows={3}
          className="w-full rounded-lg border border-white/10 bg-black/50 p-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap gap-2">
            {(
              [
                "AWARD_WIN_PLAYER_A",
                "AWARD_WIN_PLAYER_B",
                "SCHEDULE_REMATCH",
                "INVALIDATE_MATCH",
              ] as OverrideRuling[]
            ).map((action) => (
              <button
                key={action}
                type="button"
                disabled={isSubmittingRuling || !currentFrame}
                data-testid={`ruling-${action}`}
                onClick={() => void applyRuling(action)}
                className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-50"
              >
                {action}
              </button>
            ))}
          </div>

          {activeRuling && (
            <div
              data-testid="adjudication-ruling-banner"
              className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 p-3 text-xs text-emerald-200"
            >
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>Recorded Ruling: {activeRuling}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminDisputeDashboard;
