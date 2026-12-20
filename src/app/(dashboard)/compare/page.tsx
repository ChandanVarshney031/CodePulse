"use client";

import { useState, useEffect, useCallback, useRef, Suspense, type ComponentType } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { RadarCompareChart } from "@/components/charts/radar-compare-chart";
import { HeadToHeadCard, type HeadToHeadData } from "@/components/compare/head-to-head-card";
import { ComparisonMetricsTable } from "@/components/compare/comparison-metrics-table";
import { apiClient, extractData } from "@/lib/api-client";
import { useCurrentUser } from "@/hooks/api/use-auth";
import { toast } from "sonner";
import { 
  Swords, Search, Trophy, CalendarDays, MapPin, Calendar, GitBranch, Star, Users, Flame,
  TrendingUp, GitCommitHorizontal, GitPullRequest, CircleDot, CodeXml, Coffee, Plus, Minus,
  Loader2, X, Tent, Crown, AlertCircle, Moon, Sun, Sunset, Code2, Key, RefreshCw, ArrowLeftRight, Share2
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { CompareShareCard } from "@/components/compare/compare-share-card";
import { RadarExportModal } from "@/components/compare/radar-export-modal";
import { StackOverflowCard } from "@/components/cards/stack-overflow-card";
import { useLinkedStackOverflowId } from "@/hooks/use-stackoverflow-link";
import { SelfHistoryCompare } from "@/components/compare/self-history-compare";
import {
  buildCompareUrlSearch,
  buildMultiCompareUrlSearch,
  isValidGithubUsername,
  MAX_COMPARE_DEVELOPERS,
  parseCompareQueryParams,
  parseMultiCompareQueryParams,
  reconcileRecentComparisons,
} from "./compare-url";

// Types
interface DevStats {
  totalCommits: number;
  totalPRs: number;
  totalReviews?: number;
  totalIssues: number;
  totalStars: number;
  followers: number;
  streak: number;
  repos: number;
  peakStreak: number;
  linesAdded: number;
  linesDeleted: number;
}

interface DevData {
  id: string;
  username: string;
  name: string;
  avatar: string;
  bio?: string;
  location?: string;
  joinedAt?: string;
  score: number;
  stackOverflowUserId?: string | null;
  persona: { title: string; icon?: ComponentType<{ className?: string }>; iconName?: string; type: string };
  habit: { title: string; iconName: string };
  globalRank: { title: string; percentile: number; color: string };
  frameworks: Record<string, number>;
  repoFilter?: {
    excludedCount: number;
    excludedBreakdown: {
      forks: number;
      archived: number;
      templates: number;
    };
    includeForks: boolean;
    includeArchived: boolean;
    includeTemplates: boolean;
  };
  topLanguages: { name: string; count: number }[];
  topLanguages: { name: string; count: number; bytes?: number; percentage?: number }[];
  stats: DevStats;
}

const STORAGE_KEY = "codepulse_recent_comparisons";

const SkeletonShimmer = ({ className }: { className?: string }) => (
  <Skeleton className={className} />
);

type IconComponent = ComponentType<{ className?: string }>;

const RADAR_PALETTE = [
  { line: "#8b5cf6", area: "rgba(139, 92, 246, 0.2)", dotClass: "bg-[#8B5CF6]" },
  { line: "#06b6d4", area: "rgba(6, 182, 212, 0.2)", dotClass: "bg-[#06B6D4]" },
  { line: "#f59e0b", area: "rgba(245, 158, 11, 0.2)", dotClass: "bg-[#F59E0B]" },
  { line: "#ec4899", area: "rgba(236, 72, 153, 0.2)", dotClass: "bg-[#EC4899]" },
] as const;

const PERSONA_ICON_MAP: Record<string, IconComponent> = {
  Tent,
  CalendarDays,
  Star,
  Moon,
  Sun,
  Sunset,
  Coffee,
};

interface StatBarProps {
  val1: number;
  val2: number;
  icon: IconComponent;
  label: string;
}

function StatBar({ val1, val2, icon: Icon, label }: StatBarProps) {
  const safe1 = Number.isFinite(val1) ? Math.max(0, val1) : 0;
  const safe2 = Number.isFinite(val2) ? Math.max(0, val2) : 0;
  const total = safe1 + safe2;
  const isBothZero = total === 0;
  const pct1 = isBothZero
    ? 50
    : Math.min(100, Math.max(0, Number(((safe1 / total) * 100).toFixed(2))));
  const pct2 = isBothZero
    ? 50
    : Math.min(100, Math.max(0, Number(((safe2 / total) * 100).toFixed(2))));

  const w1 = safe1 > safe2;
  const w2 = safe2 > safe1;

  return (
    <div
      data-stat-bar={label}
      className="p-5 rounded-xl bg-white dark:bg-[#0a0a0a] border border-black/10 dark:border-[rgba(255,255,255,0.08)] hover:border-black/20 dark:hover:border-[rgba(255,255,255,0.14)] transition-all duration-200"
    >
      <div className="flex items-center gap-2 mb-4">
        <Icon className="w-3.5 h-3.5 text-[#A1A1AA]" />
        <span className="text-xs text-[#A1A1AA] uppercase tracking-widest font-medium">{label}</span>
      </div>
      <div className="flex justify-between items-end mb-3">
        <div className="text-left">
          <span className={cn("text-2xl font-bold tracking-tight", w1 ? "text-emerald-600 dark:text-emerald-400" : "text-gray-900 dark:text-white")}>
            {safe1.toLocaleString()}
          </span>
          {w1 && <span className="ml-2 text-[9px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-1.5 py-0.5 rounded uppercase tracking-wide">★</span>}
        </div>
        <div className="text-right">
          <span className={cn("text-2xl font-bold tracking-tight", w2 ? "text-emerald-600 dark:text-emerald-400" : "text-gray-900 dark:text-white")}>
            {safe2.toLocaleString()}
          </span>
          {w2 && <span className="ml-2 text-[9px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-1.5 py-0.5 rounded uppercase tracking-wide">★</span>}
        </div>
      </div>
      <div
        className={cn(
          "w-full h-2 rounded-full overflow-hidden flex border border-black/5 dark:border-[rgba(255,255,255,0.04)]",
          isBothZero ? "bg-zinc-200 dark:bg-zinc-800/60" : "bg-gray-100 dark:bg-[#111]",
        )}
      >
        <motion.div
          data-pct={pct1}
          initial={{ flexGrow: 0 }}
          animate={{ flexGrow: pct1 }}
          transition={{ duration: 1, ease: "easeOut" }}
          className={cn(
            "h-full basis-0 min-w-[4px] rounded-l-full",
            isBothZero
              ? "bg-zinc-300 dark:bg-zinc-700"
              : w1
                ? "bg-emerald-500 dark:bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.4)]"
                : "bg-zinc-400 dark:bg-zinc-600",
          )}
        />
        <motion.div
          data-pct={pct2}
          initial={{ flexGrow: 0 }}
          animate={{ flexGrow: pct2 }}
          transition={{ duration: 1, ease: "easeOut" }}
          className={cn(
            "h-full basis-0 min-w-[4px] rounded-r-full",
            isBothZero
              ? "bg-zinc-300 dark:bg-zinc-700"
              : w2
                ? "bg-emerald-500 dark:bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.4)]"
                : "bg-zinc-400 dark:bg-zinc-600",
          )}
        />
      </div>
    </div>
  );
}

function ProfileCard({ dev, isWinner }: { dev: DevData; isWinner: boolean }) {
  const PersonaIcon = dev.persona.icon || PERSONA_ICON_MAP[dev.persona.iconName as string] || Star;
  return (
    <div className="p-6 rounded-xl bg-white dark:bg-[#0a0a0a] border border-black/10 dark:border-[rgba(255,255,255,0.08)]">
      <div className="flex flex-col items-center text-center">
        <div className="relative mb-4">
          <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-black/10 dark:border-[rgba(255,255,255,0.12)]">
            <Image
              alt={dev.name || dev.username}
              className="w-full h-full object-cover"
              src={dev.avatar}
              width={80}
              height={80}
              unoptimized
            />
          </div>
          {isWinner && (
            <motion.div
              initial={{ scale: 0, rotate: -45 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", bounce: 0.5 }}
              className="absolute -top-2 -right-2 bg-amber-400 rounded-full p-1 shadow-[0_0_15px_rgba(251,191,36,0.6)] border-2 border-white dark:border-[#0a0a0a]"
            >
              <Crown className="w-4 h-4 text-white" />
            </motion.div>
          )}
        </div>
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">{dev.name}</h3>

        {dev.globalRank && (
          <div className={cn("text-[10px] font-bold uppercase tracking-widest mb-3 px-2 py-0.5 rounded-full border bg-black/40 border-white/10 shadow-[0_0_10px_rgba(255,255,255,0.1)]", dev.globalRank.color)}>
            {dev.globalRank.title}
          </div>
        )}

        <div className={cn(
          "relative flex items-center gap-1.5 px-3 py-1 mb-4 rounded-full border bg-white/5 dark:bg-black/20 backdrop-blur-sm",
          dev.persona.type === "emerald" ? "border-emerald-500/30 shadow-[0_0_15px_rgba(16,185,129,0.4)]" :
          dev.persona.type === "amber" ? "border-amber-500/30 shadow-[0_0_15px_rgba(245,158,11,0.4)]" :
          "border-zinc-500/30 shadow-[0_0_15px_rgba(161,161,170,0.4)]"
        )}>
          <div className={cn(
            "absolute inset-0 rounded-full opacity-20 blur-sm",
            dev.persona.type === "emerald" ? "bg-gradient-to-r from-emerald-400 to-teal-500" :
            dev.persona.type === "amber" ? "bg-gradient-to-r from-amber-400 to-orange-500" :
            "bg-gradient-to-r from-zinc-400 to-gray-600"
          )} />
          <PersonaIcon className={cn(
            "w-3 h-3 z-10",
            dev.persona.type === "emerald" ? "text-emerald-400" :
            dev.persona.type === "amber" ? "text-amber-400" :
            "text-zinc-400"
          )} />
          <span className={cn(
            "text-[10px] font-bold uppercase tracking-wider bg-clip-text text-transparent z-10",
            dev.persona.type === "emerald" ? "bg-gradient-to-r from-emerald-400 to-teal-500" :
            dev.persona.type === "amber" ? "bg-gradient-to-r from-amber-400 to-orange-500" :
            "bg-gradient-to-r from-zinc-400 to-gray-600"
          )}>
            {dev.persona.title}
          </span>
        </div>

        <p className="text-sm text-[#A1A1AA] mb-3">@{dev.username}</p>
        <p className="text-xs text-[#A1A1AA] leading-relaxed mb-4 max-w-[200px] line-clamp-2">
          {dev.bio}
        </p>

        <div className="flex gap-4 mb-4 text-[#A1A1AA] text-xs">
          <div className="flex items-center gap-1">
            <MapPin className="w-2.5 h-2.5" />
            <span>{dev.location}</span>
          </div>
          <div className="flex items-center gap-1">
            <Calendar className="w-2.5 h-2.5" />
            <span>{dev.joinedAt}</span>
          </div>
        </div>

        <div className="w-full border border-black/10 dark:border-[rgba(255,255,255,0.06)] rounded-lg p-3 mb-4 bg-gray-100 dark:bg-[#111]">
          <div className="flex justify-between items-center mb-2">
            <span className="text-[9px] font-medium text-[#A1A1AA] uppercase tracking-widest">Dev Score</span>
            <span className="text-sm font-semibold text-gray-900 dark:text-white">{dev.score}</span>
          </div>
          <div className="w-full h-1 bg-gray-300 dark:bg-[rgba(255,255,255,0.07)] rounded-full overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${dev.score}%` }}
              transition={{ duration: 1.5, delay: 0.2 }}
              className="h-full bg-black dark:bg-white rounded-full"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 w-full">
          <div className="flex flex-col items-center py-2 px-1 rounded-lg bg-gray-100 dark:bg-[#111] border border-black/10 dark:border-[rgba(255,255,255,0.06)]">
            <GitBranch className="w-3 h-3 text-[#A1A1AA] mb-1" />
            <span className="text-sm font-semibold text-gray-900 dark:text-white">{dev.stats.repos}</span>
            <span className="text-[8px] text-[#A1A1AA] uppercase tracking-widest">Repos</span>
          </div>
          <div className="flex flex-col items-center py-2 px-1 rounded-lg bg-gray-100 dark:bg-[#111] border border-black/10 dark:border-[rgba(255,255,255,0.06)]">
            <Star className="w-3 h-3 text-[#A1A1AA] mb-1" />
            <span className="text-sm font-semibold text-gray-900 dark:text-white">{dev.stats.totalStars}</span>
            <span className="text-[8px] text-[#A1A1AA] uppercase tracking-widest">Stars</span>
          </div>
          <div className="flex flex-col items-center py-2 px-1 rounded-lg bg-gray-100 dark:bg-[#111] border border-black/10 dark:border-[rgba(255,255,255,0.06)]">
            <Users className="w-3 h-3 text-[#A1A1AA] mb-1" />
            <span className="text-sm font-semibold text-gray-900 dark:text-white">{dev.stats.followers}</span>
            <span className="text-[8px] text-[#A1A1AA] uppercase tracking-widest">Followers</span>
          </div>
          <div className="flex flex-col items-center py-2 px-1 rounded-lg bg-gray-100 dark:bg-[#111] border border-black/10 dark:border-[rgba(255,255,255,0.06)]">
            <Flame className="w-3 h-3 text-[#A1A1AA] mb-1" />
            <span className="text-sm font-semibold text-gray-900 dark:text-white">{dev.stats.streak}</span>
            <span className="text-[8px] text-[#A1A1AA] uppercase tracking-widest">Streak</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function readStoredComparisons(): { u1: string; u2: string }[] {
  if (typeof window === "undefined") return [];
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && stored.trim() !== "" && stored !== "undefined") {
      return JSON.parse(stored);
    }
  } catch (e) {
    console.error("Local storage error:", e);
    localStorage.removeItem(STORAGE_KEY);
  }
  return [];
}

function readStoredGithubToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem("codepulse_github_token") || "";
  } catch {
    return "";
  }
}

function CompareDashboard() {
  const { data: currentUser } = useCurrentUser();
  const { stackOverflowUserId } = useLinkedStackOverflowId(currentUser?.id);
  const searchParams = useSearchParams();
  useRouter();

  const parsedInitial = parseCompareQueryParams(searchParams);
  const parsedMultiInitial = parseMultiCompareQueryParams(searchParams);
  const initialQ1 = parsedInitial.user1;
  const initialQ2 = parsedInitial.user2;

  const [search1Input, setSearch1Input] = useState<string | null>(null);
  const [search2, setSearch2] = useState(initialQ2);
  const [extraSearches, setExtraSearches] = useState<string[]>(() =>
    parsedMultiInitial.usernames.slice(2),
  );

  const [dev1, setDev1] = useState<DevData | null>(null);
  const [dev2, setDev2] = useState<DevData | null>(null);
  const [extraDevs, setExtraDevs] = useState<Array<DevData | null>>([]);
  const headToHead = useQuery({
    queryKey: ["battles", "head-to-head", dev1?.username, dev2?.username],
    enabled: !!dev1 && !!dev2 && dev1.username.toLowerCase() !== dev2.username.toLowerCase(),
    queryFn: async () => {
      const response = await apiClient.get(`/battles/head-to-head?user1=${encodeURIComponent(dev1!.username)}&user2=${encodeURIComponent(dev2!.username)}`);
      return extractData<HeadToHeadData>(response);
    },
    staleTime: 60_000,
    retry: false,
  });
  
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [recentComparisons, setRecentComparisons] = useState<{u1: string, u2: string}[]>(readStoredComparisons);
  const [githubToken, setGithubToken] = useState(readStoredGithubToken);
  const [showTokenInput, setShowTokenInput] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isRadarExportOpen, setIsRadarExportOpen] = useState(false);
  const [includeExcludedRepos, setIncludeExcludedRepos] = useState(false);
  const [compareMode, setCompareMode] = useState<"developers" | "self">(() =>
    searchParams.get("mode") === "self" ? "self" : "developers",
  );
  const lastSearchParamsRef = useRef<string | null>(null);

  const handleSelectMode = useCallback(
    (nextMode: "developers" | "self") => {
      setCompareMode(nextMode);
      const nextParams = new URLSearchParams(searchParams.toString());
      if (nextMode === "self") {
        nextParams.set("mode", "self");
      } else {
        nextParams.delete("mode");
      }
      const query = nextParams.toString();
      const targetUrl = query ? `${window.location.pathname}?${query}` : window.location.pathname;
      window.history.replaceState(null, "", targetUrl);
    },
    [searchParams],
  );

  const search1 =
    search1Input ?? (initialQ1 || (!dev1 ? currentUser?.username ?? "" : ""));
  const setSearch1 = useCallback((value: string) => {
    setSearch1Input(value);
  }, []);

  const syncCompareUrl = useCallback(
    (u1: string, u2: string, extraUsers: string[] = []) => {
      const nextSearch =
        extraUsers.length > 0
          ? buildMultiCompareUrlSearch(searchParams.toString(), [u1, u2, ...extraUsers])
          : buildCompareUrlSearch(searchParams.toString(), u1, u2);
      const nextUrl = nextSearch || window.location.pathname;
      window.history.replaceState(null, "", nextUrl);
    },
    [searchParams],
  );

  const saveToken = (token: string) => {
    setGithubToken(token);
    if (token) localStorage.setItem("codepulse_github_token", token);
    else localStorage.removeItem("codepulse_github_token");
  };

  // Sync to local storage
  const saveRecent = useCallback(
    (
      u1: string,
      u2: string,
      renames?: Record<string, string>,
      removed?: string[],
    ) => {
      setRecentComparisons((prev) => {
        const next = reconcileRecentComparisons(prev, {
          renames,
          removed,
          prepend: { u1, u2 },
        });
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    },
    [],
  );

  const reconcileRecentErrors = useCallback(
    (renames: Record<string, string>, removed: string[]) => {
      if (Object.keys(renames).length === 0 && removed.length === 0) return;
      setRecentComparisons((prev) => {
        const next = reconcileRecentComparisons(prev, { renames, removed });
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    },
    [],
  );

  const clearRecent = () => {
    setRecentComparisons([]);
    localStorage.removeItem(STORAGE_KEY);
  };

  const removeRecent = (u1: string, u2: string) => {
    setRecentComparisons(prev => {
      const next = prev.filter(p => !(p.u1 === u1 && p.u2 === u2));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const fetchDevData = useCallback(
    async (
      username: string,
      forceRefresh = false,
      includeExcluded = includeExcludedRepos,
    ): Promise<{ data: DevData | null; status?: number }> => {
      if (!username) return { data: null };
      try {
        const fetchUrl = `/api/github/developer?username=${encodeURIComponent(username)}${forceRefresh ? "&force=true" : ""}${includeExcluded ? "&includeExcluded=true" : ""}`;
        const headers: Record<string, string> = {};
        if (githubToken) {
          headers["Authorization"] = `Bearer ${githubToken}`;
        }
        const res = await fetch(fetchUrl, { headers });
        if (!res.ok) return { data: null, status: res.status };
        const data = await res.json();
        return { data, status: res.status };
      } catch (e) {
        console.error(e);
        return { data: null };
      }
    },
    [githubToken, includeExcludedRepos],
  );

  const handleCompare = useCallback(async (
    u1: string,
    u2: string,
    forceRefresh = false,
    explicitExtras?: string[],
    includeExcludedOverride?: boolean,
  ) => {
    const effectiveIncludeExcluded =
      includeExcludedOverride !== undefined
        ? includeExcludedOverride
        : includeExcludedRepos;
    const q1 = u1.trim();
    const q2 = u2.trim();
    const extras = (explicitExtras ?? extraSearches)
      .map((u) => u.trim())
      .filter(Boolean)
      .slice(0, MAX_COMPARE_DEVELOPERS - 2);
    if (!q1 || !q2) return;

    const allQueries = [q1, q2, ...extras];
    const invalidInputs = allQueries.filter((u) => !isValidGithubUsername(u));
    if (invalidInputs.length > 0) {
      const message = `Invalid GitHub username${invalidInputs.length > 1 ? "s" : ""}: ${invalidInputs.map((u) => `"${u}"`).join(", ")}. Usernames must be 1–39 alphanumeric characters or single hyphens.`;
      setError(message);
      toast.error("Invalid username(s)", { description: message });
      return;
    }

    setIsLoading(true);
    setError("");
    setSearch1(q1);
    setSearch2(q2);
    syncCompareUrl(q1, q2, extras);

    const results = await Promise.all(
      allQueries.map((handle) =>
        fetchDevData(handle, forceRefresh, effectiveIncludeExcluded),
      ),
    );

    const missing: string[] = [];
    const notFoundHandles: string[] = [];
    const renames: Record<string, string> = {};
    let rateLimited = false;
    results.forEach((res, idx) => {
      const queried = allQueries[idx];
      if (!res.data) {
        missing.push(queried);
        if (res.status === 404) {
          notFoundHandles.push(queried);
        }
      } else if (res.data.username.toLowerCase() !== queried.toLowerCase()) {
        renames[queried] = res.data.username;
      }
      if (res.status === 429) {
        rateLimited = true;
      }
    });

    // Preserve valid developer cards even when another slot fails
    setDev1((prev) => results[0]?.data ?? (allQueries[0] === prev?.username ? prev : null));
    setDev2((prev) => results[1]?.data ?? (allQueries[1] === prev?.username ? prev : null));
    setExtraDevs(results.slice(2).map((res) => res.data));

    if (missing.length === 0) {
      const resolvedNames = results.map((r) => r.data!.username);
      if (resolvedNames[0] !== q1) setSearch1(resolvedNames[0]);
      if (resolvedNames[1] !== q2) setSearch2(resolvedNames[1]);
      if (resolvedNames.length > 2) {
        setExtraSearches(resolvedNames.slice(2));
      }
      saveRecent(resolvedNames[0], resolvedNames[1], renames, notFoundHandles);
      syncCompareUrl(resolvedNames[0], resolvedNames[1], resolvedNames.slice(2));
    } else {
      reconcileRecentErrors(renames, notFoundHandles);
      const message = rateLimited
        ? "GitHub API rate limit exceeded. Add a GitHub token or wait a moment before trying again."
        : `Could not find GitHub user${missing.length > 1 ? "s" : ""} ${missing.map((u) => `"${u}"`).join(" and ")}. Check that the username${missing.length > 1 ? "s are" : " is"} spelled correctly, or try the updated handle if the account was renamed.`;
      setError(message);
      toast.error(rateLimited ? "Rate limit exceeded" : "Invalid username(s)", {
        description: message,
      });
    }
    setIsLoading(false);
  }, [extraSearches, fetchDevData, includeExcludedRepos, saveRecent, setSearch1, syncCompareUrl]);

  const handleToggleIncludeExcluded = () => {
    const nextValue = !includeExcludedRepos;
    setIncludeExcludedRepos(nextValue);
    if (search1.trim() && search2.trim()) {
      void handleCompare(search1, search2, false, extraSearches, nextValue);
    }
  };
  }, [extraSearches, fetchDevData, reconcileRecentErrors, saveRecent, setSearch1, syncCompareUrl]);

  // Trigger comparison automatically when URL query params provide user1..user4
  useEffect(() => {
    const rawSearch = searchParams.toString();
    if (lastSearchParamsRef.current === rawSearch) {
      return;
    }
    lastSearchParamsRef.current = rawSearch;

    const parsedMulti = parseMultiCompareQueryParams(searchParams);
    if (parsedMulti.invalidUsernames.length > 0) {
      const message = `Invalid GitHub username${parsedMulti.invalidUsernames.length > 1 ? "s" : ""} in URL: ${parsedMulti.invalidUsernames.map((u) => `"${u}"`).join(", ")}. Usernames must be 1–39 alphanumeric characters or single hyphens.`;
      void Promise.resolve().then(() => {
        setDev1(null);
        setDev2(null);
        setExtraDevs([]);
        setError(message);
      });
      return;
    }

    if (parsedMulti.usernames.length >= 2) {
      const [u1, u2, ...rest] = parsedMulti.usernames;
      void Promise.resolve().then(() => {
        if (rest.length > 0) {
          setExtraSearches(rest);
        }
        return handleCompare(u1, u2, false, rest);
      });
    }
  }, [searchParams, handleCompare]);

  const handleAddDeveloperSlot = () => {
    if (2 + extraSearches.length >= MAX_COMPARE_DEVELOPERS) return;
    setExtraSearches((prev) => [...prev, ""]);
  };

  const handleRemoveDeveloperSlot = (extraIndex: number) => {
    const nextExtras = extraSearches.filter((_, idx) => idx !== extraIndex);
    setExtraSearches(nextExtras);
    setExtraDevs((prev) => prev.filter((_, idx) => idx !== extraIndex));
    if (search1.trim() && search2.trim()) {
      syncCompareUrl(search1, search2, nextExtras.map((s) => s.trim()).filter(Boolean));
    }
  };

  const handleSwap = () => {
    if (!search1 && !search2 && !dev1 && !dev2) return;

    const newSearch1 = search2;
    const newSearch2 = search1;
    const newDev1 = dev2;
    const newDev2 = dev1;

    setSearch1(newSearch1);
    setSearch2(newSearch2);
    setDev1(newDev1);
    setDev2(newDev2);

    if (newSearch1.trim() && newSearch2.trim()) {
      if (newDev1 && newDev2) {
        saveRecent(newDev1.username, newDev2.username);
      }
      syncCompareUrl(
        newSearch1,
        newSearch2,
        extraSearches.map((s) => s.trim()).filter(Boolean),
      );
    }
  };

  const comparedDevs: DevData[] = [dev1, dev2, ...extraDevs].filter(
    (d): d is DevData => Boolean(d),
  );
  const isTwoDevMode = comparedDevs.length === 2;

  const getWinner = () => {
    if (comparedDevs.length < 2) return null;
    const scores = comparedDevs.map(() => 0);
    const keys = ["totalCommits", "totalPRs", "totalIssues", "totalStars", "followers", "repos"] as const;
    keys.forEach((k) => {
      const vals = comparedDevs.map((d) => d.stats[k] ?? 0);
      const best = Math.max(...vals);
      const leaders = vals.filter((v) => v === best);
      if (leaders.length === 1) {
        const idx = vals.indexOf(best);
        scores[idx] += 1;
      }
    });
    const topScore = Math.max(...scores);
    const topCandidates = scores.filter((s) => s === topScore);
    if (topCandidates.length !== 1) return null;
    return comparedDevs[scores.indexOf(topScore)];
  };

  const winner = getWinner();
  const reviews1 = dev1?.stats.totalReviews ?? 0;
  const reviews2 = dev2?.stats.totalReviews ?? 0;
  const reviewLeader = (() => {
    if (comparedDevs.length < 2) return null;
    const revs = comparedDevs.map((d) => d.stats.totalReviews ?? 0);
    const top = Math.max(...revs);
    return revs.filter((r) => r === top).length === 1
      ? comparedDevs[revs.indexOf(top)]
      : null;
  })();

  return (
    <div className="pb-16 min-h-screen">
      <div className="mx-auto max-w-5xl">
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-black/10 dark:border-[rgba(255,255,255,0.1)] bg-gray-100 dark:bg-[#111] mb-4">
            <Swords className="w-3.5 h-3.5 text-emerald-500" />
            <span className="text-xs font-medium text-[#A1A1AA] uppercase tracking-widest">Developer Showdown</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white tracking-tight mb-3">
            Compare Developers
          </h1>
          <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
            Put up to four GitHub profiles head-to-head. Streaks, contributions, languages — who comes out on top?
          </p>
          <a
            href="https://github.com/code-with-abhi-i5/CodePulse/blob/main/docs/scoring.md"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block mt-2 text-xs text-emerald-500 hover:underline"
          >
            How Pulse Score &amp; Tiers are calculated
          </a>

          <div className="mt-5 flex justify-center">
            <nav
              aria-label="Comparison Mode"
              className="inline-flex items-center gap-1 p-1 rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5"
            >
              <button
                type="button"
                aria-current={compareMode === "developers" ? "page" : undefined}
                onClick={() => handleSelectMode("developers")}
                className={cn(
                  "px-4 py-1.5 rounded-lg text-xs transition-colors",
                  compareMode === "developers"
                    ? "font-semibold bg-white dark:bg-[#141414] text-gray-900 dark:text-white shadow-sm"
                    : "font-medium text-[#A1A1AA] hover:text-gray-900 dark:hover:text-white",
                )}
              >
                Developers
              </button>
              <button
                type="button"
                aria-current={compareMode === "self" ? "page" : undefined}
                onClick={() => handleSelectMode("self")}
                className={cn(
                  "px-4 py-1.5 rounded-lg text-xs transition-colors",
                  compareMode === "self"
                    ? "font-semibold bg-white dark:bg-[#141414] text-gray-900 dark:text-white shadow-sm"
                    : "font-medium text-[#A1A1AA] hover:text-gray-900 dark:hover:text-white",
                )}
              >
                Compare with Past
              </button>
              <Link
                href="/compare/repositories"
                className="px-4 py-1.5 rounded-lg text-xs font-medium text-[#A1A1AA] hover:text-gray-900 dark:hover:text-white transition-colors"
              >
                Repositories
              </Link>
            </nav>
          </div>
        </div>

        {compareMode === "self" ? (
          <SelfHistoryCompare />
        ) : (
        <>
        <div className="mb-10">
          <div className="flex flex-col sm:flex-row items-stretch gap-3 max-w-2xl mx-auto">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#A1A1AA]" />
              <input
                placeholder="GitHub username #1"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-black/10 dark:border-[rgba(255,255,255,0.1)] bg-white dark:bg-[#0a0a0a] text-gray-900 dark:text-white text-sm placeholder:text-[#A1A1AA] focus:outline-none focus:border-emerald-500/50 transition-colors"
                type="text"
                value={search1}
                onChange={e => setSearch1(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleCompare(search1, search2)}
              />
            </div>
            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={handleSwap}
                disabled={isLoading || (!search1 && !search2)}
                aria-label="Swap Developer 1 and Developer 2"
                title="Swap Developers"
                className="group relative flex items-center justify-center p-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 hover:bg-emerald-500/10 hover:border-emerald-500/30 text-gray-700 dark:text-gray-300 hover:text-emerald-500 transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ArrowLeftRight className="w-4 h-4 transition-transform duration-300 group-hover:rotate-180" />
                <span className="sr-only">Swap</span>
              </button>
            </div>
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#A1A1AA]" />
              <input
                placeholder="GitHub username #2"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-black/10 dark:border-[rgba(255,255,255,0.1)] bg-white dark:bg-[#0a0a0a] text-gray-900 dark:text-white text-sm placeholder:text-[#A1A1AA] focus:outline-none focus:border-emerald-500/50 transition-colors"
                type="text"
                value={search2}
                onChange={e => setSearch2(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleCompare(search1, search2)}
              />
            </div>
            <button
              onClick={() => handleCompare(search1, search2, false)}
              disabled={isLoading || !search1 || !search2}
              className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-black dark:bg-white text-white dark:text-black text-sm font-semibold hover:bg-zinc-800 dark:hover:bg-zinc-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed group"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Swords className="w-4 h-4 group-hover:rotate-12 transition-transform" />
              )}
              Compare
            </button>
            <button
              onClick={() => handleCompare(search1, search2, true)}
              disabled={isLoading || !search1 || !search2}
              title="Force Refresh Data"
              className="flex items-center justify-center px-4 py-3 rounded-xl border border-black/10 dark:border-white/10 text-gray-700 dark:text-gray-300 hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={cn("w-4 h-4", isLoading && "animate-spin")} />
            </button>
          </div>

          {extraSearches.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl mx-auto mt-3">
              {extraSearches.map((val, extraIdx) => (
                <div key={extraIdx} className="relative flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#A1A1AA]" />
                    <input
                      placeholder={`GitHub username #${extraIdx + 3}`}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-black/10 dark:border-[rgba(255,255,255,0.1)] bg-white dark:bg-[#0a0a0a] text-gray-900 dark:text-white text-sm placeholder:text-[#A1A1AA] focus:outline-none focus:border-emerald-500/50 transition-colors"
                      type="text"
                      value={val}
                      onChange={(e) => {
                        const updated = [...extraSearches];
                        updated[extraIdx] = e.target.value;
                        setExtraSearches(updated);
                      }}
                      onKeyDown={(e) => e.key === "Enter" && handleCompare(search1, search2)}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveDeveloperSlot(extraIdx)}
                    aria-label={`Remove Developer ${extraIdx + 3}`}
                    className="p-2.5 rounded-xl border border-black/10 dark:border-white/10 text-[#A1A1AA] hover:text-red-400 hover:border-red-500/30 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {2 + extraSearches.length < MAX_COMPARE_DEVELOPERS && (
            <div className="max-w-2xl mx-auto mt-3 flex justify-center">
              <button
                type="button"
                onClick={handleAddDeveloperSlot}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 hover:border-emerald-500/40 text-xs font-medium text-gray-700 dark:text-gray-300 hover:text-emerald-400 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Developer ({2 + extraSearches.length}/{MAX_COMPARE_DEVELOPERS})</span>
              </button>
            </div>
          )}
          
          {error && (
            <motion.div 
              initial={{ opacity: 0, y: -10 }} 
              animate={{ opacity: 1, y: 0 }} 
              className="flex items-center gap-2 p-3 mt-4 text-sm text-red-600 bg-red-50 dark:bg-red-500/10 dark:text-red-400 rounded-xl border border-red-200 dark:border-red-500/20 max-w-2xl mx-auto"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <p>{error}</p>
              <button onClick={() => setError("")} className="ml-auto hover:opacity-70"><X className="w-4 h-4" /></button>
            </motion.div>
          )}

          <div className="max-w-2xl mx-auto mt-4 flex flex-col items-center">
            <button 
              onClick={() => setShowTokenInput(!showTokenInput)}
              className="text-xs text-[#A1A1AA] hover:text-white flex items-center gap-1.5 transition-colors"
            >
              <Key className="w-3.5 h-3.5" />
              {githubToken ? "GitHub Token Active (Click to change)" : "Rate Limited? Add GitHub Token"}
            </button>
            {showTokenInput && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="w-full max-w-sm mt-3 flex gap-2">
                <input
                  type="password"
                  placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                  value={githubToken}
                  onChange={e => saveToken(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg border border-black/10 dark:border-[rgba(255,255,255,0.1)] bg-white dark:bg-[#0a0a0a] text-sm focus:outline-none focus:border-emerald-500/50"
                />
                <button onClick={() => setShowTokenInput(false)} className="px-4 py-2 rounded-lg bg-emerald-500/10 text-emerald-500 text-sm font-medium hover:bg-emerald-500/20">
                  Save
                </button>
              </motion.div>
            )}
          </div>
        </div>

        {recentComparisons.length > 0 && (
          <div className="max-w-2xl mx-auto mb-8">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-[#A1A1AA] uppercase tracking-wide">Recent Comparisons</span>
              <button
                type="button"
                onClick={clearRecent}
                className="text-xs font-semibold px-2.5 py-1 rounded-lg text-red-500 hover:text-red-400 bg-red-500/10 hover:bg-red-500/20 transition-colors"
              >
                Clear History
              </button>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
              {recentComparisons.map(rc => (
                <div
                  key={`${rc.u1}-${rc.u2}`}
                  className="inline-flex shrink-0 items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-black/10 dark:border-white/10 bg-white/50 dark:bg-[#0a0a0a] backdrop-blur-sm hover:border-emerald-500/30 transition-all shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSearch1(rc.u1);
                      setSearch2(rc.u2);
                      handleCompare(rc.u1, rc.u2);
                    }}
                    className="text-xs font-medium text-gray-700 dark:text-gray-300 hover:text-emerald-500 transition-colors"
                  >
                    <span className="text-emerald-500 font-semibold">{rc.u1}</span> vs <span className="text-blue-500 font-semibold">{rc.u2}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeRecent(rc.u1, rc.u2)}
                    aria-label={`Remove comparison ${rc.u1} vs ${rc.u2}`}
                    className="text-xs text-muted-foreground hover:text-red-400 transition-colors ml-0.5"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="space-y-8 relative z-10">
            {/* Profile Cards Skeleton */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative">
              {[1, 2].map((i) => (
                <div key={i} className="p-6 rounded-xl bg-white dark:bg-[#0a0a0a] border border-black/10 dark:border-[rgba(255,255,255,0.08)]">
                  <div className="flex flex-col items-center text-center">
                    <SkeletonShimmer className="w-20 h-20 rounded-full mb-4" />
                    <SkeletonShimmer className="w-32 h-5 rounded-md mb-2" />
                    <SkeletonShimmer className="w-24 h-6 rounded-full mb-4" />
                    <SkeletonShimmer className="w-20 h-3 rounded-md mb-3" />
                    <SkeletonShimmer className="w-48 h-8 rounded-md mb-4" />
                    
                    <div className="flex gap-4 mb-4">
                      <SkeletonShimmer className="w-16 h-3 rounded-md" />
                      <SkeletonShimmer className="w-16 h-3 rounded-md" />
                    </div>
                    
                    <SkeletonShimmer className="w-full h-10 rounded-lg mb-4" />
                    
                    <div className="grid grid-cols-2 gap-2 w-full">
                       {[1,2,3,4].map(j => <SkeletonShimmer key={j} className="h-16 rounded-lg" />)}
                    </div>
                  </div>
                </div>
              ))}
              <div className="hidden md:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10">
                <SkeletonShimmer className="w-12 h-12 rounded-full border-2 border-white dark:border-[#0a0a0a]" />
              </div>
            </div>

            {/* Stats Showdown Skeleton */}
            <div>
              <SkeletonShimmer className="h-4 w-32 mb-4 rounded" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1,2,3,4,5,6,7,8].map(i => (
                  <div key={i} className="p-5 rounded-xl bg-white dark:bg-[#0a0a0a] border border-black/10 dark:border-[rgba(255,255,255,0.08)]">
                    <SkeletonShimmer className="w-24 h-3 rounded mb-4" />
                    <div className="flex justify-between items-end mb-3">
                      <SkeletonShimmer className="w-10 h-6 rounded" />
                      <SkeletonShimmer className="w-10 h-6 rounded" />
                    </div>
                    <SkeletonShimmer className="w-full h-2 rounded-full" />
                  </div>
                ))}
              </div>
            </div>
            
            {/* Languages & Habits Skeleton */}
            <div>
              <SkeletonShimmer className="h-4 w-40 mb-4 rounded" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative">
                {[1,2].map(i => (
                   <div key={i} className="flex flex-col gap-4">
                      <SkeletonShimmer className="h-[140px] rounded-2xl" />
                      <div className="p-5 h-[160px] rounded-2xl bg-white dark:bg-[#0a0a0a] border border-black/10 dark:border-[rgba(255,255,255,0.08)]">
                         <SkeletonShimmer className="w-32 h-3 rounded mx-auto mb-6" />
                         <div className="space-y-4">
                           <SkeletonShimmer className="w-full h-2 rounded-full" />
                           <SkeletonShimmer className="w-3/4 h-2 rounded-full" />
                           <SkeletonShimmer className="w-1/2 h-2 rounded-full" />
                         </div>
                      </div>
                   </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          comparedDevs.length >= 2 && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-8 relative">
              <div className="absolute top-0 right-0 opacity-10 pointer-events-none overflow-hidden w-full h-full z-0 flex items-center justify-center">
                <Swords className="w-[400px] h-[400px] text-emerald-500 blur-3xl" />
              </div>
              
              <div className="relative z-10 space-y-8">
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                  {winner ? (
                    <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex-1 p-4 rounded-xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50 dark:bg-emerald-500/10 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <Trophy className="w-4.5 h-4.5 text-emerald-500" />
                        <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                          @{winner.username} wins the showdown!
                        </span>
                      </div>
                    </motion.div>
                  ) : <div />}
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof window !== "undefined" && navigator.clipboard) {
                          void navigator.clipboard.writeText(window.location.href);
                          toast.success("Shareable comparison URL copied!");
                        }
                      }}
                      className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-white/5 hover:bg-white/10 text-gray-900 dark:text-white text-xs font-bold transition-all cursor-pointer"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>Copy Share URL</span>
                    </button>
                    {isTwoDevMode && (
                      <>
                        <button
                          onClick={() => setIsRadarExportOpen(true)}
                          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold shadow-lg transition-all"
                        >
                          <Share2 className="w-4 h-4" />
                          <span>Export Skill Radar</span>
                        </button>
                        <button
                          onClick={() => setIsShareModalOpen(true)}
                          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold shadow-lg transition-all"
                        >
                          <Share2 className="w-4 h-4" />
                          <span>Export Matchup Card</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {comparedDevs.some((d) => (d.repoFilter?.excludedCount ?? 0) > 0) || includeExcludedRepos ? (
                  (() => {
                    const totalExcluded = comparedDevs.reduce(
                      (sum, d) => sum + (d.repoFilter?.excludedCount ?? 0),
                      0,
                    );
                    return (
                      <div
                        data-testid="repo-filter-banner"
                        className="rounded-2xl border border-black/10 dark:border-white/10 bg-gray-50/80 dark:bg-[#0d0d10] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-2 text-gray-700 dark:text-zinc-300">
                          <GitBranch className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                          <span>
                            {includeExcludedRepos
                              ? "Including forks, archived, and template repositories in totals."
                              : `${totalExcluded} forked, archived, or template ${totalExcluded === 1 ? "repository" : "repositories"} excluded from totals.`}
                          </span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={includeExcludedRepos}
                          onClick={handleToggleIncludeExcluded}
                          disabled={isLoading}
                          className={cn(
                            "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors shrink-0",
                            includeExcludedRepos
                              ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
                              : "bg-white dark:bg-[#141414] text-gray-800 dark:text-zinc-200 border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/10",
                          )}
                        >
                          {includeExcludedRepos
                            ? "Exclude forks & archived"
                            : "Include forks & archived"}
                        </button>
                      </div>
                    );
                  })()
                ) : null}

                {isTwoDevMode && dev1 && dev2 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative">
                    <ProfileCard dev={dev1} isWinner={winner?.id === dev1.id} />
                    <div className="hidden md:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10">
                      <div className="w-12 h-12 rounded-full bg-white dark:bg-[#0a0a0a] border-2 border-emerald-500/30 flex items-center justify-center shadow-[0_0_20px_rgba(16,185,129,0.2)]">
                        <span className="text-xs font-bold text-emerald-500 tracking-wider">VS</span>
                      </div>
                    </div>
                    <ProfileCard dev={dev2} isWinner={winner?.id === dev2.id} />
                  </div>
                ) : (
                  <div
                    data-testid="multi-profile-cards-grid"
                    className={cn(
                      "grid gap-5",
                      comparedDevs.length === 3
                        ? "grid-cols-1 md:grid-cols-3"
                        : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
                    )}
                  >
                    {comparedDevs.map((dev) => (
                      <ProfileCard
                        key={dev.username}
                        dev={dev}
                        isWinner={winner?.username === dev.username}
                      />
                    ))}
                  </div>
                )}

                {isTwoDevMode && dev1 && dev2 && (
                  <HeadToHeadCard
                    first={dev1}
                    second={dev2}
                    history={headToHead.data}
                    isLoading={headToHead.isPending && headToHead.fetchStatus !== "idle"}
                    hasError={headToHead.isError}
                  />
                )}

                <ComparisonMetricsTable
                  dev1={comparedDevs[0]}
                  dev2={comparedDevs[1]}
                  developers={comparedDevs}
                  headToHead={isTwoDevMode ? headToHead.data : undefined}
                />

                {(() => {
                  const linkedCards = comparedDevs
                    .map((dev) => {
                      const matchesCurrent =
                        Boolean(currentUser?.username) &&
                        dev.username.toLowerCase() === currentUser!.username.toLowerCase();
                      const soId =
                        dev.stackOverflowUserId ??
                        (matchesCurrent ? stackOverflowUserId : null);
                      return soId ? { dev, soId } : null;
                    })
                    .filter((item): item is { dev: DevData; soId: string } => Boolean(item));

                  if (linkedCards.length === 0) return null;
                  return (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {linkedCards.map(({ dev, soId }) => (
                        <StackOverflowCard
                          key={dev.username}
                          userId={soId}
                          username={dev.username}
                        />
                      ))}
                    </div>
                  );
                })()}

                {isTwoDevMode && dev1 && dev2 && (
                  <div>
                    <h2 className="text-xs text-[#A1A1AA] uppercase tracking-widest font-medium mb-4">Stats Showdown</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <StatBar val1={dev1.stats.streak} val2={dev2.stats.streak} label="Current Streak" icon={Flame} />
                      <StatBar val1={dev1.stats.peakStreak} val2={dev2.stats.peakStreak} label="Peak Streak" icon={TrendingUp} />
                      <StatBar val1={dev1.stats.totalCommits} val2={dev2.stats.totalCommits} label="Total Contributions" icon={GitCommitHorizontal} />
                      <StatBar val1={dev1.stats.repos} val2={dev2.stats.repos} label="Repositories" icon={GitBranch} />
                      <StatBar val1={dev1.stats.totalStars} val2={dev2.stats.totalStars} label="Stars" icon={Star} />
                      <StatBar val1={dev1.stats.followers} val2={dev2.stats.followers} label="Followers" icon={Users} />
                      <StatBar val1={dev1.stats.totalPRs} val2={dev2.stats.totalPRs} label="Pull Requests" icon={GitPullRequest} />
                      <StatBar val1={dev1.stats.totalIssues} val2={dev2.stats.totalIssues} label="Issues" icon={CircleDot} />
                    </div>
                  </div>
                )}

                <div>
                  <h2 className="text-xs text-[#A1A1AA] uppercase tracking-widest font-medium mb-4 flex items-center gap-2"><Code2 className="w-3.5 h-3.5 text-blue-400" />Top Languages & Habits</h2>
                  <div
                    className={cn(
                      "grid gap-6 relative",
                      comparedDevs.length === 2
                        ? "grid-cols-1 md:grid-cols-2"
                        : comparedDevs.length === 3
                          ? "grid-cols-1 md:grid-cols-3"
                          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
                    )}
                  >
                    {comparedDevs.map((dev, idx) => {
                      const IconComp = dev.habit.iconName === 'Moon' ? Moon : dev.habit.iconName === 'Sun' ? Sun : dev.habit.iconName === 'Sunset' ? Sunset : Coffee;
                      return (
                        <div key={dev.username || idx} className="flex flex-col gap-4 relative z-10">
                          {/* Habit Card */}
                          <div className="relative overflow-hidden p-6 rounded-2xl border bg-gradient-to-br from-teal-900/40 to-emerald-900/40 border-teal-500/30 shadow-[0_0_15px_rgba(20,184,166,0.15)] transition-all duration-300 flex flex-col items-center justify-center text-center h-[140px]">
                            <div className="mb-2 z-10"><IconComp className="w-6 h-6 text-teal-400" /></div>
                            <h4 className="text-[10px] font-bold uppercase tracking-widest text-white/70 mb-1 z-10">@{dev.username}</h4>
                            <h3 className="text-xl font-black tracking-tight text-white z-10">{dev.habit.title}</h3>
                          </div>
                          
                          {/* Languages Card */}
                          <div className="p-5 rounded-2xl bg-white dark:bg-[#0a0a0a] border border-black/10 dark:border-[rgba(255,255,255,0.08)] flex-1">
                            <h4 className="text-xs font-bold uppercase tracking-widest text-[#A1A1AA] mb-4 text-center">Top Languages</h4>
                            {dev.topLanguages.length > 0 ? (
                              <div className="space-y-3">
                                {dev.topLanguages.map((lang) => {
                                  const total = dev.topLanguages.reduce((a, b) => a + b.count, 0);
                                  const pct =
                                    typeof lang.percentage === "number"
                                      ? lang.percentage
                                      : total > 0
                                        ? Math.round((lang.count / total) * 100)
                                        : 0;
                                  return (
                                    <div key={lang.name}>
                                      <div className="flex justify-between items-center mb-1 text-xs">
                                        <span className="font-semibold text-gray-900 dark:text-white">{lang.name}</span>
                                        <span className="text-[#A1A1AA]">{pct}%</span>
                                      </div>
                                      <div className="w-full h-1.5 bg-gray-100 dark:bg-[#111] rounded-full overflow-hidden">
                                        <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} className="h-full bg-blue-500 rounded-full" />
                                      </div>
                                    </div>
                                  )
                                })}
                              </div>
                            ) : (
                              <div className="text-center text-sm text-[#A1A1AA] mt-4">No languages found</div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                    
                    {isTwoDevMode && (
                      <div className="hidden md:flex absolute left-1/2 top-[70px] -translate-x-1/2 -translate-y-1/2 z-20">
                        <div className="w-8 h-8 rounded-full bg-white dark:bg-[#0a0a0a] border-2 border-black/10 dark:border-[rgba(255,255,255,0.08)] flex items-center justify-center shadow-xl">
                          <span className="text-[10px] font-bold text-[#A1A1AA] tracking-wider">VS</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <h2 className="text-xs text-[#A1A1AA] uppercase tracking-widest font-medium mb-4 flex items-center gap-2">
                    <CodeXml className="w-3.5 h-3.5 text-violet-400" />Code Volume
                  </h2>
                  <div
                    className={cn(
                      "grid gap-6",
                      comparedDevs.length === 2
                        ? "grid-cols-1 md:grid-cols-2"
                        : comparedDevs.length === 3
                          ? "grid-cols-1 md:grid-cols-3"
                          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
                    )}
                  >
                    {comparedDevs.map((dev, idx) => {
                      const maxAdded = Math.max(...comparedDevs.map((d) => d.stats.linesAdded), 1);
                      const maxDeleted = Math.max(...comparedDevs.map((d) => d.stats.linesDeleted), 1);
                      const addedPct = Math.round((dev.stats.linesAdded / maxAdded) * 100);
                      const deletedPct = Math.round((dev.stats.linesDeleted / maxDeleted) * 100);

                      return (
                        <div key={dev.username || idx} className="relative overflow-hidden p-6 rounded-2xl bg-white dark:bg-[#0a0a0a] border border-black/10 dark:border-[rgba(255,255,255,0.08)] transition-all duration-300">
                          <h4 className="text-xs font-bold uppercase tracking-widest text-[#A1A1AA] mb-5">@{dev.username}</h4>
                          
                          <div className="mb-4">
                            <div className="flex justify-between items-center mb-2">
                              <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-500"><Plus className="w-3 h-3" /> Lines Added</span>
                              <span className="text-sm font-bold text-emerald-500">+{dev.stats.linesAdded.toLocaleString()}</span>
                            </div>
                            <div className="w-full h-3 bg-gray-100 dark:bg-[#111] rounded-full overflow-hidden border border-black/5 dark:border-[rgba(255,255,255,0.04)]">
                              <motion.div initial={{ width: 0 }} animate={{ width: `${addedPct}%` }} transition={{ duration: 1.5, ease: "easeOut" }} className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.3)]" />
                            </div>
                          </div>

                          <div className="mb-5">
                            <div className="flex justify-between items-center mb-2">
                              <span className="flex items-center gap-1.5 text-xs font-medium text-rose-500"><Minus className="w-3 h-3" /> Lines Deleted</span>
                              <span className="text-sm font-bold text-rose-500">-{dev.stats.linesDeleted.toLocaleString()}</span>
                            </div>
                            <div className="w-full h-3 bg-gray-100 dark:bg-[#111] rounded-full overflow-hidden border border-black/5 dark:border-[rgba(255,255,255,0.04)]">
                              <motion.div initial={{ width: 0 }} animate={{ width: `${deletedPct}%` }} transition={{ duration: 1.5, ease: "easeOut" }} className="h-full rounded-full bg-gradient-to-r from-rose-500 to-rose-400 shadow-[0_0_10px_rgba(244,63,94,0.3)]" />
                            </div>
                          </div>

                          <div className="flex items-center justify-between p-3 rounded-xl bg-gray-50 dark:bg-[#111] border border-black/5 dark:border-[rgba(255,255,255,0.06)]">
                            <span className="text-[9px] font-medium text-[#A1A1AA] uppercase tracking-widest">Net Impact</span>
                            <span className="text-lg font-black tracking-tight text-emerald-500">+{Math.max(0, dev.stats.linesAdded - dev.stats.linesDeleted).toLocaleString()}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h2 className="text-xs text-[#A1A1AA] uppercase tracking-widest font-medium mb-4 flex items-center gap-2">
                    <Trophy className="w-3.5 h-3.5 text-amber-400" />Developer Skills Radar
                  </h2>
                  <div className="p-6 rounded-xl bg-white dark:bg-[#0a0a0a] border border-black/10 dark:border-[rgba(255,255,255,0.08)] text-[#A1A1AA] dark:text-white/35">
                    <div className="flex flex-wrap justify-center gap-6 mb-4">
                      {comparedDevs.map((dev, idx) => {
                        const palette = RADAR_PALETTE[idx % RADAR_PALETTE.length];
                        return (
                          <div key={dev.username} className="flex items-center gap-2">
                            <div className={cn("w-3 h-3 rounded-full", palette.dotClass)} />
                            <span className="text-xs text-[#A1A1AA] font-medium">@{dev.username}</span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="h-[380px]">
                      <RadarCompareChart 
                        hideTitle 
                        hideBackground
                        hideLegend
                        developers={comparedDevs.map((dev, idx) => {
                          const palette = RADAR_PALETTE[idx % RADAR_PALETTE.length];
                          return {
                            name: dev.username,
                            values: [
                              dev.stats.totalCommits,
                              dev.stats.totalPRs,
                              dev.stats.totalIssues,
                              dev.stats.totalReviews ?? 0,
                              dev.stats.totalStars,
                              dev.stats.streak,
                            ],
                            color: { line: palette.line, area: palette.area },
                          };
                        })}
                      />
                    </div>
                    <p className="text-center text-xs">
                      Code Reviews:{" "}
                      {comparedDevs
                        .map((d) => `@${d.username} ${(d.stats.totalReviews ?? 0).toLocaleString()}`)
                        .join(" · ")}
                      <span className="block font-medium text-foreground">
                        {reviewLeader ? `@${reviewLeader.username} leads in code reviews` : "Code reviews tied"}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Tech Stack Radar */}
                {(() => {
                  const allFw = new Set(
                    comparedDevs.flatMap((d) => Object.keys(d.frameworks || {})),
                  );
                  const sortedFw = Array.from(allFw)
                    .sort(
                      (a, b) =>
                        comparedDevs.reduce((sum, d) => sum + (d.frameworks?.[b] || 0), 0) -
                        comparedDevs.reduce((sum, d) => sum + (d.frameworks?.[a] || 0), 0),
                    )
                    .slice(0, 6);
                  
                  if (sortedFw.length >= 3) {
                    const maxFwVal = Math.max(
                      ...sortedFw.map((fw) =>
                        Math.max(...comparedDevs.map((d) => d.frameworks?.[fw] || 0)),
                      ),
                    );
                    const indicators = sortedFw.map(fw => ({ name: fw.toUpperCase(), max: Math.max(2, Math.ceil(maxFwVal * 1.2)) }));
                    
                    return (
                      <div>
                        <h2 className="text-xs text-[#A1A1AA] uppercase tracking-widest font-medium mb-4 flex items-center gap-2">
                          <Code2 className="w-3.5 h-3.5 text-blue-400" />Tech Stack Radar
                        </h2>
                        <div className="p-6 rounded-xl bg-white dark:bg-[#0a0a0a] border border-black/10 dark:border-[rgba(255,255,255,0.08)] text-[#A1A1AA] dark:text-white/35">
                          <div className="flex flex-wrap justify-center gap-6 mb-4">
                            {comparedDevs.map((dev, idx) => {
                              const palette = RADAR_PALETTE[idx % RADAR_PALETTE.length];
                              return (
                                <div key={dev.username} className="flex items-center gap-2">
                                  <div className={cn("w-3 h-3 rounded-full", palette.dotClass)} />
                                  <span className="text-xs text-[#A1A1AA] font-medium">@{dev.username}</span>
                                </div>
                              );
                            })}
                          </div>
                          <div className="h-[380px]">
                            <RadarCompareChart 
                              hideTitle 
                              hideBackground
                              hideLegend
                              indicators={indicators}
                              developers={comparedDevs.map((dev, idx) => {
                                const palette = RADAR_PALETTE[idx % RADAR_PALETTE.length];
                                return {
                                  name: dev.username,
                                  values: sortedFw.map((fw) => dev.frameworks?.[fw] || 0),
                                  color: { line: palette.line, area: palette.area },
                                };
                              })}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  }
                  return null;
                })()}

              </div>

              {/* Matchup Share Card Modal */}
              {isTwoDevMode && dev1 && dev2 && (
                <>
                  <CompareShareCard
                    isOpen={isShareModalOpen}
                    onClose={() => setIsShareModalOpen(false)}
                    dev1={dev1}
                    dev2={dev2}
                  />
                  <RadarExportModal
                    isOpen={isRadarExportOpen}
                    onClose={() => setIsRadarExportOpen(false)}
                    first={dev1}
                    second={dev2}
                  />
                </>
              )}
            </motion.div>
          )
        )}
        </>
        )}
      </div>
    </div>
  );
}

export default function ComparePage() {
  return (
    <Suspense fallback={
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
      </div>
    }>
      <CompareDashboard />
    </Suspense>
  );
}
