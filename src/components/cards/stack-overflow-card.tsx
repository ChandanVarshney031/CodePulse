"use client";

import { useEffect, useState } from "react";
import { Award, ExternalLink, Info, Layers, Loader2, Unlink } from "lucide-react";
import {
  isValidStackOverflowUserId,
  type StackOverflowProfileSummary,
} from "@/lib/analytics/stackoverflow";

interface StackOverflowCardProps {
  userId?: string | null;
  username?: string;
  initialData?: StackOverflowProfileSummary | null;
  onUnlink?: () => void | Promise<void>;
}

export function StackOverflowCard({
  userId,
  username,
  initialData = null,
  onUnlink,
}: StackOverflowCardProps) {
  const validId = isValidStackOverflowUserId(userId) ? String(userId).trim() : null;
  const [data, setData] = useState<StackOverflowProfileSummary | null>(initialData);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!validId || initialData) {
      return;
    }
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      try {
        const res = await fetch(`/api/stackoverflow/${encodeURIComponent(validId!)}`);
        if (!res.ok) {
          if (!cancelled) {
            setData({
              userId: validId!,
              displayName: `Stack Overflow #${validId}`,
              reputation: null,
              badges: { gold: 0, silver: 0, bronze: 0 },
              topTags: [],
              profileUrl: `https://stackoverflow.com/users/${encodeURIComponent(validId!)}`,
              cached: false,
              quotaExhausted: true,
              quotaRemaining: 0,
              fallbackReason: "Stack Overflow profile temporarily unavailable.",
            });
          }
          return;
        }
        const json = (await res.json()) as StackOverflowProfileSummary;
        if (!cancelled) {
          setData(json);
        }
      } catch {
        if (!cancelled) {
          setData({
            userId: validId!,
            displayName: `Stack Overflow #${validId}`,
            reputation: null,
            badges: { gold: 0, silver: 0, bronze: 0 },
            topTags: [],
            profileUrl: `https://stackoverflow.com/users/${encodeURIComponent(validId!)}`,
            cached: false,
            quotaExhausted: true,
            quotaRemaining: 0,
            fallbackReason: "Unable to reach Stack Overflow right now; showing limited summary.",
          });
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [validId, initialData]);

  // Optional and hidden when not linked
  if (!validId) {
    return null;
  }

  return (
    <section
      data-testid="stack-overflow-card"
      aria-label="Stack Overflow expertise summary"
      className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
            <Layers className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                Stack Overflow
              </h3>
              {username && (
                <span className="text-xs text-[#A1A1AA]">@{username}</span>
              )}
            </div>
            <p className="text-xs text-[#A1A1AA] truncate">
              {data?.displayName || `Account #${validId}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href={
              data?.profileUrl ||
              `https://stackoverflow.com/users/${encodeURIComponent(validId)}`
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 hover:underline"
          >
            <span>Profile</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
          {onUnlink && (
            <button
              type="button"
              onClick={onUnlink}
              aria-label="Unlink Stack Overflow account"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-black/10 dark:border-white/10 text-zinc-500 hover:text-rose-400 hover:border-rose-500/30 transition-colors"
            >
              <Unlink className="w-3 h-3" aria-hidden="true" />
              Unlink
            </button>
          )}
        </div>
      </div>

      {isLoading && !data ? (
        <div className="flex items-center gap-2 text-xs text-[#A1A1AA] py-3">
          <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
          <span>Loading Stack Overflow reputation &amp; tags…</span>
        </div>
      ) : data ? (
        <>
          {data.quotaExhausted && (
            <div
              role="status"
              data-testid="stackoverflow-quota-fallback"
              className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2"
            >
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {data.cached
                  ? "Showing cached Stack Overflow snapshot while API quota resets."
                  : data.fallbackReason ||
                    "Stack Overflow API quota reached; cached stats will appear once available."}
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-gray-50 dark:bg-[#111] border border-black/5 dark:border-white/5 p-3">
              <div className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                Reputation
              </div>
              <div
                data-testid="so-reputation"
                className="mt-1 text-lg font-bold text-gray-900 dark:text-white tabular-nums"
              >
                {data.reputation !== null
                  ? data.reputation.toLocaleString("en-US")
                  : "Unavailable"}
              </div>
            </div>

            <div className="rounded-xl bg-gray-50 dark:bg-[#111] border border-black/5 dark:border-white/5 p-3">
              <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-amber-500">
                <Award className="w-3 h-3" aria-hidden="true" /> Gold Badges
              </div>
              <div
                data-testid="so-badges-gold"
                className="mt-1 text-lg font-bold text-gray-900 dark:text-white tabular-nums"
              >
                {data.badges.gold.toLocaleString("en-US")}
              </div>
            </div>

            <div className="rounded-xl bg-gray-50 dark:bg-[#111] border border-black/5 dark:border-white/5 p-3">
              <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-zinc-400">
                <Award className="w-3 h-3" aria-hidden="true" /> Silver Badges
              </div>
              <div
                data-testid="so-badges-silver"
                className="mt-1 text-lg font-bold text-gray-900 dark:text-white tabular-nums"
              >
                {data.badges.silver.toLocaleString("en-US")}
              </div>
            </div>

            <div className="rounded-xl bg-gray-50 dark:bg-[#111] border border-black/5 dark:border-white/5 p-3">
              <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-orange-400">
                <Award className="w-3 h-3" aria-hidden="true" /> Bronze Badges
              </div>
              <div
                data-testid="so-badges-bronze"
                className="mt-1 text-lg font-bold text-gray-900 dark:text-white tabular-nums"
              >
                {data.badges.bronze.toLocaleString("en-US")}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Top Tags
            </div>
            {data.topTags.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {data.topTags.slice(0, 3).map((tag) => (
                  <span
                    key={tag.name}
                    data-testid={`so-tag-${tag.name}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs font-medium text-amber-700 dark:text-amber-300"
                  >
                    <span>{tag.name}</span>
                    <span className="text-[10px] text-[#A1A1AA] tabular-nums">
                      ({tag.answerScore.toLocaleString("en-US")} pts · {tag.answerCount} ans)
                    </span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#A1A1AA]">
                No top answer tags available yet.
              </p>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}
