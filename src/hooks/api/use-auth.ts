import { useSyncExternalStore } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, extractData } from "@/lib/api-client";
import { createClient } from "@/lib/supabase/client";
import type {
  Achievement,
  Activity,
  Badge,
  DeveloperRating,
  DeveloperStats,
  LanguageStat,
  Repository,
} from "@/types";

export interface UserRatingSummary extends Partial<DeveloperRating> {
  streak?: number;
}

export interface User {
  id: string;
  githubId?: string | null;
  username: string;
  role?: "USER" | "ADMIN";
  email?: string | null;
  name: string | null;
  avatar: string | null;
  bio: string | null;
  joinedAt?: string;
  isOnline?: boolean;
  twoFactorEnabled?: boolean;
  location?: string | null;
  company?: string | null;
  website?: string | null;
  githubUrl?: string | null;
  socialLinks?: Array<{ url: string }> | null;
  rating?: UserRatingSummary;
  stats?: Partial<DeveloperStats>;
  badges?: Badge[];
  achievements?: Achievement[];
  repositories?: Repository[];
  activities?: Activity[];
  languages?: LanguageStat[];
  streak?: number;
  longestStreak?: number;
}

const AUTH_SESSION_EVENT = "devbattle-auth-token-changed";
const AUTH_SESSION_FLAG_KEY = "devbattle_session_active";
const LEGACY_TOKEN_KEY = "devbattle_token";

function subscribeToAuthToken(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(AUTH_SESSION_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(AUTH_SESSION_EVENT, onChange);
  };
}

function getAuthTokenSnapshot() {
  return (
    localStorage.getItem(AUTH_SESSION_FLAG_KEY) === "1" ||
    Boolean(localStorage.getItem(LEGACY_TOKEN_KEY))
  );
}

function getServerAuthTokenSnapshot() {
  return false;
}

export function useHasAuthToken() {
  return useSyncExternalStore(
    subscribeToAuthToken,
    getAuthTokenSnapshot,
    getServerAuthTokenSnapshot,
  );
}

export function markAuthSession() {
  localStorage.setItem(AUTH_SESSION_FLAG_KEY, "1");
  localStorage.removeItem(LEGACY_TOKEN_KEY);
  window.dispatchEvent(new Event(AUTH_SESSION_EVENT));
}

export function clearAuthSession() {
  localStorage.removeItem(AUTH_SESSION_FLAG_KEY);
  localStorage.removeItem(LEGACY_TOKEN_KEY);
  window.dispatchEvent(new Event(AUTH_SESSION_EVENT));
}

/** @deprecated Auth tokens are stored in httpOnly cookies; only tracks non-secret session state. */
export function saveAuthToken(_token?: string) {
  markAuthSession();
}

export function clearAuthToken() {
  clearAuthSession();
}

/**
 * One-time migration for legacy localStorage JWT sessions: upgrades the token into an
 * httpOnly cookie via /auth/session/migrate and removes devbattle_token from localStorage.
 */
export async function migrateLegacyAuthSession(): Promise<boolean> {
  if (typeof window === "undefined") {
    return false;
  }
  const legacyToken = localStorage.getItem(LEGACY_TOKEN_KEY);
  if (!legacyToken) {
    return false;
  }
  localStorage.removeItem(LEGACY_TOKEN_KEY);
  try {
    await apiClient.post(
      "/auth/session/migrate",
      {},
      {
        headers: {
          Authorization: `Bearer ${legacyToken}`,
        },
      },
    );
    markAuthSession();
    return true;
  } catch {
    clearAuthSession();
    return false;
  }
}

export function useCurrentUser() {
  return useQuery({
    queryKey: ["auth", "current-user"],
    queryFn: async (): Promise<User | null> => {
      // 1. Check Supabase Auth session first
      try {
        const supabase = createClient();
        const {
          data: { user: sbUser },
        } = await supabase.auth.getUser();

        if (sbUser) {
          const username =
            sbUser.user_metadata?.user_name ||
            sbUser.user_metadata?.preferred_username ||
            sbUser.email?.split("@")[0] ||
            "code-with-abhi-i5";

          // Try fetching full developer profile from backend by username
          try {
            const response = await apiClient.get(`/users/${username}`);
            const backendUser = extractData<User>(response);
            if (backendUser && backendUser.username) {
              return backendUser;
            }
          } catch (backendErr) {
            console.warn(
              `Could not fetch backend profile for ${username}, using Supabase metadata:`,
              backendErr,
            );
          }

          // Fallback to Supabase metadata if backend endpoint is unavailable
          return {
            id: sbUser.id,
            githubId: sbUser.user_metadata?.provider_id || sbUser.id,
            username: username,
            name:
              sbUser.user_metadata?.full_name ||
              sbUser.user_metadata?.name ||
              username,
            avatar: sbUser.user_metadata?.avatar_url || null,
            bio: sbUser.user_metadata?.bio || "Full-stack Developer",
            rating: {
              overall: 118,
              level: 10,
              xp: 9220,
              xpToNextLevel: 10000,
              rank: 1,
              tier: "Gold",
              growthScore: 65,
              totalDevelopers: 250000,
            },
            stats: {
              totalCommits: 447,
              totalPRs: 41,
              totalIssues: 35,
              totalStars: 20,
              streak: 9,
            },
            achievements: [],
          };
        }
      } catch (err) {
        console.warn("Supabase auth session check failed:", err);
      }

      // 2. Migrate any legacy localStorage session, then check httpOnly cookie session
      if (typeof window !== "undefined") {
        await migrateLegacyAuthSession();
        if (localStorage.getItem(AUTH_SESSION_FLAG_KEY) === "1") {
          try {
            const response = await apiClient.get("/users/profile");
            return extractData<User>(response);
          } catch (sessionErr) {
            console.warn("Cookie session profile fetch failed:", sessionErr);
          }
        }
      }

      // 3. Fallback to default user profile so dashboard never renders a blank screen
      try {
        const response = await apiClient.get("/users/code-with-abhi-i5");
        const defaultUser = extractData<User>(response);
        if (defaultUser) return defaultUser;
      } catch {
        // Ignore fallback error
      }

      return null;
    },
    retry: false,
    staleTime: 1000 * 60 * 5, // 5 minutes
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      try {
        await apiClient.post("/auth/logout", {});
      } catch {
        // Ignore backend logout errors so local session state still clears
      }
      if (typeof window !== "undefined") {
        clearAuthSession();
      }
      try {
        const supabase = createClient();
        await supabase.auth.signOut();
      } catch (e) {
        console.warn("Sign out error:", e);
      }
    },
    onSuccess: () => {
      queryClient.setQueryData(["auth", "current-user"], null);
      queryClient.clear();
      if (typeof window !== "undefined") {
        window.location.href = "/login";
      }
    },
  });
}
