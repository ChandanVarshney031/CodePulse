"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { FeedItemCard, type FeedItem } from "@/components/cards/feed-item-card";
import { Zap, Users, Loader2, Trophy, AlertCircle } from "lucide-react";

interface FeedResponse {
  items: FeedItem[];
  total: number;
  followingCount: number;
}

interface FeedApiEnvelope {
  data?: FeedResponse;
  items?: FeedItem[];
  total?: number;
  followingCount?: number;
}

export default function SocialFeedPage() {
  const [page, setPage] = useState(0);
  const LIMIT = 15;

  const { data, isLoading, isError, refetch } = useQuery<FeedResponse>({
    queryKey: ["social-feed", page],
    queryFn: async () => {
      const res = await apiClient.get<FeedApiEnvelope>(
        `/friends/feed?limit=${LIMIT}&offset=${page * LIMIT}`
      );
      const payload = res.data?.data ?? res.data;
      return {
        items: payload?.items ?? [],
        total: payload?.total ?? 0,
        followingCount: payload?.followingCount ?? 0,
      };
    },
    staleTime: 1000 * 60 * 2,
  });

  const items: FeedItem[] = data?.items ?? [];
  const total = data?.total ?? 0;
  const followingCount = data?.followingCount ?? 0;
  const hasPrevPage = page > 0;
  const hasNextPage = (page + 1) * LIMIT < total;

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <Zap className="w-6 h-6 text-primary" />
            Social Activity Feed
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Real-time accomplishments, battle victories, and streaks from developers you follow
          </p>
        </div>
        <Link
          href="/leaderboard"
          className="text-xs px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-white font-medium transition-colors flex items-center gap-1.5"
        >
          <Users className="w-3.5 h-3.5 text-primary" /> Discover Developers
        </Link>
      </div>

      {isLoading ? (
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : isError ? (
        <div className="glass-card rounded-[28px] p-10 text-center border border-rose-500/20 space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-white">Unable to Load Social Feed</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            There was a problem fetching recent activity from developers you follow.
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : items.length === 0 || followingCount === 0 ? (
        <div className="glass-card rounded-[28px] p-12 text-center border border-white/10 space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center mx-auto mb-2">
            <Users className="w-8 h-8" />
          </div>
          <h3 className="text-xl font-bold text-white">Your Feed is Quiet!</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
            Follow top developers from the Leaderboard to see their achievement unlocks, battle victories, and continuous coding streaks here.
          </p>
          <div className="pt-2">
            <Link
              href="/leaderboard"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors shadow-lg shadow-primary/20"
            >
              <Trophy className="w-4 h-4" /> Go to Leaderboard
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <FeedItemCard key={item.id} item={item} />
          ))}

          {(hasPrevPage || hasNextPage) && (
            <div className="flex items-center justify-between pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={!hasPrevPage}
                className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed hover:bg-white/10 transition-colors"
              >
                Previous
              </button>
              <span className="text-xs font-mono text-muted-foreground">
                Page {page + 1}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={!hasNextPage}
                className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed hover:bg-white/10 transition-colors"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
