'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import {
  classifyDeveloperPersona,
  type CommitActivityPoint,
  type DeveloperStatsInput,
} from '../../../lib/persona-classifier';
import { DeveloperPersonaCard } from '../../../components/cards/developer-persona-card';
import { PrivateContributionsNotice } from '@/components/compare/private-contributions-notice';
import { useCurrentUser } from '@/hooks/api/use-auth';

export interface DeveloperProfileResponse {
  username?: string;
  calendarContributions?: number;
  publicEventsCount?: number;
  topLanguages?: Array<{ name: string; count?: number }>;
  stats?: {
    totalCommits?: number;
    streak?: number;
    peakStreak?: number;
    totalReviews?: number;
    totalPRs?: number;
    repos?: number;
  };
  commitActivity?: CommitActivityPoint[];
  habit?: {
    peakHour?: number;
    hourlyDistribution?: number[];
  };
}

export function buildPersonaInputsFromDeveloper(
  payload: DeveloperProfileResponse | null | undefined,
): {
  stats: DeveloperStatsInput;
  commitActivity: CommitActivityPoint[];
} {
  const totalCommits = Math.max(0, Number(payload?.stats?.totalCommits ?? 0));
  const currentStreakDays = Math.max(0, Number(payload?.stats?.streak ?? 0));
  const prReviewsCount = Math.max(
    0,
    Number(payload?.stats?.totalReviews ?? payload?.stats?.totalPRs ?? 0),
  );
  const activeDays = Math.max(1, currentStreakDays, Math.min(365, Math.ceil(totalCommits / 3)));

  const languages: Record<string, number> = {};
  for (const lang of payload?.topLanguages ?? []) {
    if (lang?.name) {
      languages[lang.name] = Math.max(1, Number(lang.count ?? 1));
    }
  }

  let commitActivity: CommitActivityPoint[] = [];
  if (Array.isArray(payload?.commitActivity) && payload.commitActivity.length > 0) {
    commitActivity = payload.commitActivity;
  } else if (Array.isArray(payload?.habit?.hourlyDistribution)) {
    commitActivity = payload.habit.hourlyDistribution
      .map((count, hourOfDay) => ({ hourOfDay, count: Number(count ?? 0) }))
      .filter((point) => point.count > 0);
  } else if (typeof payload?.habit?.peakHour === 'number') {
    commitActivity = [
      { hourOfDay: payload.habit.peakHour, count: Math.max(1, totalCommits) },
    ];
  } else if (totalCommits > 0) {
    commitActivity = [{ hourOfDay: 14, count: totalCommits }];
  }

  return {
    stats: {
      totalCommits,
      activeDays,
      currentStreakDays,
      prReviewsCount,
      languages,
    },
    commitActivity,
  };
}

export default function ProfilePage() {
  const { data: currentUser, isLoading: isUserLoading } = useCurrentUser();
  const username = currentUser?.username?.trim() || '';

  const [developerData, setDeveloperData] = useState<DeveloperProfileResponse | null>(null);
  const [loadedUsername, setLoadedUsername] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!username) {
      return;
    }

    let cancelled = false;

    async function loadProfileMetrics() {
      try {
        const response = await fetch(
          `/api/github/developer?username=${encodeURIComponent(username)}`,
        );
        if (!response.ok) {
          throw new Error(`Failed to fetch profile metrics (HTTP ${response.status})`);
        }
        const json = (await response.json()) as DeveloperProfileResponse;
        if (!cancelled) {
          setDeveloperData(json);
          setErrorMsg(null);
          setLoadedUsername(username);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setDeveloperData(null);
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Unable to load developer contribution telemetry.',
          );
          setLoadedUsername(username);
        }
      }
    }

    void loadProfileMetrics();
    return () => {
      cancelled = true;
    };
  }, [username, retryTick]);

  const isMetricsLoading = Boolean(username) && loadedUsername !== username;

  const persona = useMemo(() => {
    const inputs = buildPersonaInputsFromDeveloper(developerData);
    return classifyDeveloperPersona(inputs.stats, inputs.commitActivity);
  }, [developerData]);

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-white">Developer Profile</h1>
        <p className="text-sm text-slate-400">
          Dynamic commit cadence &amp; GitHub contribution archetype analysis.
        </p>
      </header>

      {isUserLoading || isMetricsLoading ? (
        <div
          role="status"
          data-testid="profile-loading"
          className="flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-900/60 p-6 text-sm text-slate-300"
        >
          <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
          <span>Loading authenticated developer persona telemetry...</span>
        </div>
      ) : !username ? (
        <div
          data-testid="profile-empty-auth"
          className="rounded-2xl border border-white/10 bg-slate-900/60 p-6 text-sm text-slate-300"
        >
          Sign in with your GitHub account to view your live contribution persona card.
        </div>
      ) : (
        <>
          {errorMsg && (
            <div
              role="alert"
              data-testid="profile-error"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
            >
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                {errorMsg}
              </span>
              <button
                type="button"
                onClick={() => {
                  setLoadedUsername('');
                  setErrorMsg(null);
                  setRetryTick((n) => n + 1);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 px-2.5 py-1 font-medium text-rose-100 hover:bg-rose-500/20"
              >
                <RefreshCw className="h-3 w-3" /> Retry
              </button>
            </div>
          )}

          <PrivateContributionsNotice
            profiles={
              developerData
                ? [
                    {
                      username: developerData.username || username,
                      calendarContributions: developerData.calendarContributions,
                      publicEventsCount: developerData.publicEventsCount,
                      stats: developerData.stats,
                    },
                  ]
                : []
            }
          />

          <DeveloperPersonaCard persona={persona} username={username} />
        </>
      )}
    </main>
  );
}
