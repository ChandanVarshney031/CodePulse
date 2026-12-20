"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ListX,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useCurrentUser } from "@/hooks/api/use-auth";
import {
  useAdminFailedJobs,
  useRemoveFailedJob,
  useRetryFailedJob,
} from "@/hooks/api/use-admin";
import { Button } from "@/components/ui/button";

const DEFAULT_QUEUES = [
  "github-sync",
  "leaderboard-sync",
  "challenges",
  "queue-sync-priority",
  "queue-sync-bulk",
  "queue-battles-eval",
  "queue-notifications-push",
];

export default function AdminFailedQueuesPage() {
  const { data: user, isLoading: isAuthLoading } = useCurrentUser();
  const isAdmin = user?.role === "ADMIN";
  const [selectedQueue, setSelectedQueue] = useState<string>("");

  const {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useAdminFailedJobs(selectedQueue || undefined, isAdmin);

  const retryMutation = useRetryFailedJob();
  const removeMutation = useRemoveFailedJob();

  if (isAuthLoading) {
    return (
      <div className="space-y-4 max-w-6xl mx-auto py-6" data-testid="queues-loading">
        <div className="h-28 rounded-3xl bg-slate-900/60 border border-slate-800 animate-pulse" />
        <div className="h-64 rounded-2xl bg-slate-900/50 border border-slate-800 animate-pulse" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-2xl mx-auto mt-12 p-8 rounded-3xl bg-slate-900/60 border border-red-500/20 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
          <ShieldAlert className="w-7 h-7 text-red-400" />
        </div>
        <h1 className="text-2xl font-bold text-white">Access Denied</h1>
        <p className="text-sm text-slate-400">
          Administrator privileges are required to inspect or retry failed background jobs.
        </p>
      </div>
    );
  }

  const queues = data?.queues?.length ? data.queues : DEFAULT_QUEUES;
  const jobs = data?.jobs ?? [];

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-6 rounded-3xl bg-slate-900/60 border border-slate-800">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Admin Health
          </Link>
          <h1 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-3">
            <ListX className="w-7 h-7 text-amber-400" />
            Failed Background Jobs
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Inspect failed sync, notification, and calculation jobs with redacted payloads and safe idempotent retries.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            aria-label="Filter by queue"
            value={selectedQueue}
            onChange={(e) => setSelectedQueue(e.target.value)}
            className="rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-primary/50"
          >
            <option value="">All Queues ({data?.total ?? 0})</option>
            {queues.map((q) => (
              <option key={q} value={q}>
                {q}
              </option>
            ))}
          </select>

          <Button
            variant="outline"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-sm text-red-300 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {error instanceof Error
              ? error.message
              : "Failed to load failed queue jobs."}
          </span>
        </div>
      )}

      {isLoading ? (
        <div className="h-48 rounded-2xl bg-slate-900/40 border border-slate-800 animate-pulse" />
      ) : jobs.length === 0 ? (
        <div className="p-10 rounded-2xl bg-slate-900/40 border border-slate-800 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
          <p className="text-base font-semibold text-white">No Failed Jobs</p>
          <p className="text-sm text-slate-400">
            All background queues are clear for the current filter.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => {
            const isRetrying =
              retryMutation.isPending &&
              retryMutation.variables?.jobId === job.id &&
              retryMutation.variables?.queue === job.queue;
            const isRemoving =
              removeMutation.isPending &&
              removeMutation.variables?.jobId === job.id &&
              removeMutation.variables?.queue === job.queue;

            return (
              <div
                key={`${job.queue}:${job.id}`}
                className="p-5 rounded-2xl bg-slate-900/50 border border-slate-800 space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/25">
                        {job.queue}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-white/5 text-slate-300 border border-white/10">
                        {job.category}
                      </span>
                      <span className="text-sm font-bold text-white">
                        {job.name}
                      </span>
                      <span className="text-xs font-mono text-slate-400">
                        #{job.id}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 flex flex-wrap gap-4">
                      <span>
                        Attempts: <strong className="text-slate-200">{job.attempts}/{job.maxAttempts}</strong>
                      </span>
                      <span>
                        Failed: <strong className="text-slate-200">{job.failedAt ?? "Unknown"}</strong>
                      </span>
                      <span className="font-mono">
                        Key: {job.idempotencyKey}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      onClick={() =>
                        retryMutation.mutate({ queue: job.queue, jobId: job.id })
                      }
                      disabled={isRetrying || isRemoving}
                      className="bg-indigo-600 hover:bg-indigo-500 text-white"
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                      Retry
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        removeMutation.mutate({ queue: job.queue, jobId: job.id })
                      }
                      disabled={isRetrying || isRemoving}
                      className="border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                      Remove
                    </Button>
                  </div>
                </div>

                <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-3.5 py-2 text-xs text-red-200">
                  <strong>Error:</strong> {job.error}
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                    <span>Masked Payload Summary</span>
                    {job.payloadTruncated && (
                      <span className="text-amber-400">Size-limited</span>
                    )}
                  </div>
                  <pre className="rounded-xl bg-slate-950/80 border border-white/5 p-3 text-xs font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap break-all">
                    {job.payloadSummary}
                  </pre>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
