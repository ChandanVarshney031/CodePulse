"use client";

import { MessageSquare, MessagesSquare, CheckCircle2, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/utils";
import type { DiscussionStats } from "@/types";

interface DiscussionsImpactCardProps {
  discussions?: DiscussionStats | null;
  className?: string;
}

export function DiscussionsImpactCard({
  discussions,
  className,
}: DiscussionsImpactCardProps) {
  const started = discussions?.started ?? 0;
  const answersGiven = discussions?.answersGiven ?? 0;
  const acceptedAnswers = discussions?.acceptedAnswers ?? 0;
  const hasActivity = Boolean(
    discussions &&
      (discussions.hasActivity ||
        started > 0 ||
        answersGiven > 0 ||
        acceptedAnswers > 0),
  );

  const trend = Array.isArray(discussions?.trend) ? discussions.trend : [];
  const maxTrendValue = Math.max(
    1,
    ...trend.map((point) => Math.max(point.total, point.acceptedAnswers)),
  );
  const acceptanceRate =
    answersGiven > 0 ? Math.round((acceptedAnswers / answersGiven) * 100) : 0;

  return (
    <section
      aria-label="GitHub Discussions Impact"
      className={cn(
        "glass-card rounded-[24px] p-6 border border-white/10 relative overflow-hidden",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            <MessagesSquare className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">
              GitHub Discussions
            </h2>
            <p className="text-xs text-muted-foreground">
              Community questions started, replies, and accepted solutions
            </p>
          </div>
        </div>

        {hasActivity && answersGiven > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {acceptanceRate}% accepted
          </span>
        )}
      </div>

      {!hasActivity ? (
        <div
          data-testid="discussions-empty-state"
          className="flex flex-col items-center justify-center text-center rounded-2xl border border-white/5 bg-white/[0.02] px-6 py-8"
        >
          <div className="w-11 h-11 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-400 mb-3">
            <MessageSquare className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-white mb-1">
            No discussion activity yet
          </h3>
          <p className="text-xs text-muted-foreground max-w-sm">
            Start discussions or help answer community questions on GitHub to build your maintainer and helper reputation.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
                <span>Discussions Started</span>
              </div>
              <div
                data-testid="discussions-started-count"
                className="text-2xl font-black font-mono text-white"
              >
                {formatNumber(started)}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1.5">
                <MessagesSquare className="w-3.5 h-3.5 text-purple-400" />
                <span>Answers Given</span>
              </div>
              <div
                data-testid="discussions-answers-count"
                className="text-2xl font-black font-mono text-white"
              >
                {formatNumber(answersGiven)}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Accepted Answers</span>
              </div>
              <div
                data-testid="discussions-accepted-count"
                className="text-2xl font-black font-mono text-emerald-400"
              >
                {formatNumber(acceptedAnswers)}
              </div>
            </div>
          </div>

          {trend.length > 0 && (
            <div
              data-testid="discussions-trend"
              className="rounded-2xl border border-white/5 bg-white/[0.02] p-4"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground mb-3">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                  <TrendingUp className="w-3.5 h-3.5 text-indigo-400" />
                  Recent Discussion Trend
                </span>
                <span>Last {trend.length} months</span>
              </div>
              <div className="grid grid-cols-6 gap-2 items-end h-16">
                {trend.map((point) => {
                  const totalHeightPct =
                    point.total > 0
                      ? Math.max(18, Math.round((point.total / maxTrendValue) * 100))
                      : 8;
                  return (
                    <div
                      key={point.month}
                      className="flex flex-col items-center gap-1.5 h-full justify-end"
                      title={`${point.month}: ${point.started} started, ${point.answersGiven} answers, ${point.acceptedAnswers} accepted`}
                    >
                      <div className="w-full flex items-end justify-center h-11">
                        <div
                          className={cn(
                            "w-full max-w-[28px] rounded-t-md transition-all",
                            point.acceptedAnswers > 0
                              ? "bg-emerald-500/70"
                              : point.total > 0
                                ? "bg-indigo-500/60"
                                : "bg-white/10",
                          )}
                          style={{ height: `${totalHeightPct}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-mono text-muted-foreground">
                        {point.month}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
