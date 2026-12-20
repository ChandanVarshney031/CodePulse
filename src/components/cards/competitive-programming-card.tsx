"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Award, CheckCircle2, Code2, ExternalLink, Loader2, Pencil, RefreshCw, AlertCircle } from "lucide-react";
import {
  COMPETITIVE_PLATFORMS,
  COMPETITIVE_PLATFORM_LABELS,
  CP_HANDLES_EVENT,
  readCompetitiveHandles,
  validateCompetitiveUsername,
  writeCompetitiveHandles,
  type CompetitiveHandles,
  type CompetitiveProfileResult,
} from "@/lib/analytics/competitive-programming";

function subscribeHandles(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(CP_HANDLES_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(CP_HANDLES_EVENT, cb);
  };
}

let lastSerializedSnapshot = "";
let lastParsedSnapshot: CompetitiveHandles = {};

function getClientHandlesSnapshot(): CompetitiveHandles {
  const next = readCompetitiveHandles();
  const serialized = JSON.stringify(next);
  if (serialized !== lastSerializedSnapshot) {
    lastSerializedSnapshot = serialized;
    lastParsedSnapshot = next;
  }
  return lastParsedSnapshot;
}

const SERVER_EMPTY_HANDLES: CompetitiveHandles = {};
function getServerHandlesSnapshot(): CompetitiveHandles {
  return SERVER_EMPTY_HANDLES;
}

export function CompetitiveProgrammingCard() {
  const savedHandles = useSyncExternalStore(
    subscribeHandles,
    getClientHandlesSnapshot,
    getServerHandlesSnapshot,
  );

  const [isEditing, setIsEditing] = useState(false);
  const [draftHandles, setDraftHandles] = useState<CompetitiveHandles>({});
  const [validationError, setValidationError] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<CompetitiveProfileResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  const activeEntries = useMemo(
    () =>
      COMPETITIVE_PLATFORMS.map((p) => [p, savedHandles[p]] as const).filter(
        (entry): entry is [typeof entry[0], string] => Boolean(entry[1]),
      ),
    [savedHandles],
  );

  const loadProfiles = useCallback(async (handles: CompetitiveHandles) => {
    const params = new URLSearchParams();
    for (const platform of COMPETITIVE_PLATFORMS) {
      const val = handles[platform]?.trim();
      if (val) params.set(platform, val);
    }
    if (Array.from(params.keys()).length === 0) {
      setProfiles([]);
      setRequestError(null);
      return;
    }

    setIsLoading(true);
    setRequestError(null);
    try {
      const res = await fetch(`/api/competitive-programming?${params.toString()}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setRequestError(body.error || "Unable to load problem-solving profiles right now.");
        return;
      }
      const data = (await res.json()) as { profiles?: CompetitiveProfileResult[] };
      setProfiles(Array.isArray(data.profiles) ? data.profiles : []);
    } catch {
      setRequestError("Problem-solving profiles are temporarily unavailable.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeEntries.length === 0) {
      return;
    }
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (!cancelled) {
        await loadProfiles(savedHandles);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeEntries.length, savedHandles, loadProfiles]);

  const visibleProfiles = activeEntries.length === 0 ? [] : profiles;

  const handleOpenEditor = () => {
    setDraftHandles({ ...savedHandles });
    setValidationError(null);
    setIsEditing((prev) => !prev);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: CompetitiveHandles = {};
    for (const platform of COMPETITIVE_PLATFORMS) {
      const raw = draftHandles[platform]?.trim() || "";
      if (!raw) continue;
      const check = validateCompetitiveUsername(platform, raw);
      if (!check.valid) {
        setValidationError(check.error);
        return;
      }
      cleaned[platform] = check.username;
    }

    setValidationError(null);
    writeCompetitiveHandles(cleaned);
    setIsEditing(false);
  };

  return (
    <section
      data-testid="competitive-programming-card"
      aria-label="Competitive programming profiles"
      className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0a0a0a] p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
            <Code2 className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
              Problem-Solving Profiles
            </h2>
            <p className="text-xs text-[#A1A1AA]">
              Public usernames only for LeetCode, Codeforces, and CodeChef — no passwords requested.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeEntries.length > 0 && (
            <button
              type="button"
              onClick={() => void loadProfiles(savedHandles)}
              disabled={isLoading}
              aria-label="Refresh problem-solving stats"
              className="p-1.5 rounded-lg border border-black/10 dark:border-white/10 text-zinc-400 hover:text-white transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenEditor}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-black/10 dark:border-white/10 text-gray-800 dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
          >
            <Pencil className="w-3 h-3" aria-hidden="true" />
            {activeEntries.length > 0 ? "Edit Handles" : "Add Handles"}
          </button>
        </div>
      </div>

      {isEditing && (
        <form
          onSubmit={handleSave}
          data-testid="cp-handles-form"
          className="rounded-xl border border-black/10 dark:border-white/10 bg-gray-50 dark:bg-[#111] p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {COMPETITIVE_PLATFORMS.map((platform) => (
              <label key={platform} className="block space-y-1 text-xs">
                <span className="font-medium text-gray-700 dark:text-zinc-300">
                  {COMPETITIVE_PLATFORM_LABELS[platform]}
                </span>
                <input
                  type="text"
                  placeholder={`${COMPETITIVE_PLATFORM_LABELS[platform]} username`}
                  aria-label={`${COMPETITIVE_PLATFORM_LABELS[platform]} username`}
                  value={draftHandles[platform] ?? ""}
                  onChange={(e) =>
                    setDraftHandles((prev) => ({ ...prev, [platform]: e.target.value }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#0a0a0a] text-xs text-gray-900 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-500/40"
                />
              </label>
            ))}
          </div>

          {validationError && (
            <p role="alert" className="text-xs text-rose-400 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{validationError}</span>
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 text-black hover:bg-sky-400 transition-colors"
            >
              Save Handles
            </button>
          </div>
        </form>
      )}

      {requestError && (
        <div
          role="status"
          data-testid="cp-request-error"
          className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
        >
          {requestError}
        </div>
      )}

      {activeEntries.length === 0 ? (
        <p className="text-xs text-[#A1A1AA]">
          No problem-solving usernames added yet. Click &ldquo;Add Handles&rdquo; to display your LeetCode, Codeforces, or CodeChef rating and solved counts.
        </p>
      ) : isLoading && visibleProfiles.length === 0 ? (
        <div className="flex items-center gap-2 text-xs text-[#A1A1AA] py-2">
          <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
          <span>Fetching public problem-solving stats…</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {visibleProfiles.map((item) => (
            <div
              key={`${item.platform}-${item.username}`}
              data-testid={`cp-platform-${item.platform}`}
              className="rounded-xl border border-black/10 dark:border-white/10 bg-gray-50/70 dark:bg-[#111] p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-gray-900 dark:text-white">
                  {item.platformLabel}
                </span>
                {item.profileUrl ? (
                  <a
                    href={item.profileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:underline truncate"
                  >
                    <span className="truncate">@{item.username}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="text-[11px] text-[#A1A1AA]">@{item.username}</span>
                )}
              </div>

              {item.status === "ok" ? (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                      <Award className="w-3 h-3 text-amber-400" aria-hidden="true" /> Rating
                    </div>
                    <div className="text-base font-bold text-gray-900 dark:text-white tabular-nums">
                      {item.rating !== null ? item.rating.toLocaleString("en-US") : "Unrated"}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[#A1A1AA]">
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" aria-hidden="true" /> Solved
                    </div>
                    <div className="text-base font-bold text-gray-900 dark:text-white tabular-nums">
                      {item.solvedCount !== null
                        ? item.solvedCount.toLocaleString("en-US")
                        : "—"}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-rose-400 pt-1">
                  {item.error || "Unable to fetch profile data."}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
