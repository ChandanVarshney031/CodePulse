import React from "react";
import { ImageResponse } from "next/og";

export const OG_IMAGE_SIZE = {
  width: 1200,
  height: 630,
} as const;

export const OG_CACHE_HEADERS = {
  "Cache-Control":
    "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
} as const;

export interface OgProfileSummary {
  username: string;
  name: string;
  score: number;
  tier: string;
  rankTitle: string;
  totalCommits: number;
  totalStars: number;
  totalPRs: number;
  isFallback: boolean;
}

const DEFAULT_FALLBACK_PROFILE: OgProfileSummary = {
  username: "developer",
  name: "CodePulse Developer",
  score: 0,
  tier: "CODEPULSE",
  rankTitle: "Developer Analytics",
  totalCommits: 0,
  totalStars: 0,
  totalPRs: 0,
  isFallback: true,
};

/**
 * Escapes HTML/XML-sensitive characters and strips control characters
 * from dynamic strings before rendering into OG cards.
 */
export function sanitizeOgText(value: unknown, maxLength = 64): string {
  const raw = typeof value === "string" ? value : String(value ?? "");
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .trim();
  return cleaned.slice(0, maxLength) || "Unknown";
}

function deriveTier(score: number): string {
  if (score >= 90) return "LEGENDARY";
  if (score >= 75) return "DIAMOND";
  if (score >= 50) return "GOLD";
  if (score >= 25) return "SILVER";
  return "BRONZE";
}

export async function fetchProfileOgData(
  rawUsername?: string,
): Promise<OgProfileSummary> {
  const username = (rawUsername ?? "").trim();
  if (!username || !/^[a-zA-Z0-9-]{1,39}$/.test(username)) {
    return DEFAULT_FALLBACK_PROFILE;
  }

  const backendBase =
    process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL;
  const githubToken = process.env.GITHUB_TOKEN || "";

  if (backendBase) {
    try {
      const url = `${backendBase.replace(/\/$/, "")}/github/developer?username=${encodeURIComponent(username)}`;
      const res = await fetch(url, {
        headers: githubToken ? { Authorization: `Bearer ${githubToken}` } : {},
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const payload = await res.json();
        const data = payload?.data ?? payload;
        if (data?.username) {
          const score = typeof data.score === "number" ? data.score : 50;
          return {
            username: sanitizeOgText(data.username, 39),
            name: sanitizeOgText(data.name || data.username, 48),
            score,
            tier: deriveTier(score),
            rankTitle: sanitizeOgText(
              data.globalRank?.title || "Top Contributor",
              40,
            ),
            totalCommits: Number(data.stats?.totalCommits ?? 0),
            totalStars: Number(data.stats?.totalStars ?? 0),
            totalPRs: Number(data.stats?.totalPRs ?? 0),
            isFallback: false,
          };
        }
      }
    } catch {
      // Fall through to GitHub API or default fallback
    }
  }

  try {
    const res = await fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
        },
        signal: AbortSignal.timeout(4000),
      },
    );
    if (res.ok) {
      const user = (await res.json()) as {
        login?: string;
        name?: string | null;
        public_repos?: number;
        followers?: number;
      };
      if (user?.login) {
        return {
          username: sanitizeOgText(user.login, 39),
          name: sanitizeOgText(user.name || user.login, 48),
          score: 70,
          tier: "GOLD",
          rankTitle: "GitHub Developer",
          totalCommits: Number(user.public_repos ?? 0),
          totalStars: Number(user.followers ?? 0),
          totalPRs: 0,
          isFallback: false,
        };
      }
    }
  } catch {
    // Return default fallback on network error or unknown user
  }

  return DEFAULT_FALLBACK_PROFILE;
}

export function createProfileOgResponse(profile: OgProfileSummary): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background:
            "linear-gradient(135deg, #020617 0%, #0f172a 55%, #1e1b4b 100%)",
          color: "#f8fafc",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div style={{ fontSize: 28, fontWeight: 800, color: "#38bdf8" }}>
            CodePulse
          </div>
          <div
            style={{
              fontSize: 20,
              fontWeight: 700,
              padding: "8px 20px",
              borderRadius: 999,
              border: "1px solid rgba(56,189,248,0.4)",
              color: "#7dd3fc",
            }}
          >
            {sanitizeOgText(profile.tier, 20)}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 56, fontWeight: 900 }}>
            {sanitizeOgText(profile.name, 48)}
          </div>
          <div style={{ fontSize: 28, color: "#94a3b8" }}>
            @{sanitizeOgText(profile.username, 39)} •{" "}
            {sanitizeOgText(profile.rankTitle, 40)}
          </div>
        </div>

        <div style={{ display: "flex", gap: 48, fontSize: 24, color: "#cbd5e1" }}>
          <div>Score: {profile.score}</div>
          <div>Commits: {profile.totalCommits}</div>
          <div>Stars: {profile.totalStars}</div>
          <div>PRs: {profile.totalPRs}</div>
        </div>
      </div>
    ),
    {
      ...OG_IMAGE_SIZE,
      status: 200,
      headers: OG_CACHE_HEADERS,
    },
  );
}

export function createCompareOgResponse(
  left: OgProfileSummary,
  right: OgProfileSummary,
): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background:
            "linear-gradient(135deg, #020617 0%, #0f172a 55%, #172554 100%)",
          color: "#f8fafc",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ fontSize: 28, fontWeight: 800, color: "#38bdf8" }}>
          CodePulse Developer Comparison
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 32,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 44, fontWeight: 900 }}>
              @{sanitizeOgText(left.username, 30)}
            </div>
            <div style={{ fontSize: 26, color: "#38bdf8" }}>
              Score: {left.score} ({sanitizeOgText(left.tier, 16)})
            </div>
          </div>

          <div style={{ fontSize: 42, fontWeight: 900, color: "#64748b" }}>
            VS
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              gap: 8,
            }}
          >
            <div style={{ fontSize: 44, fontWeight: 900 }}>
              @{sanitizeOgText(right.username, 30)}
            </div>
            <div style={{ fontSize: 26, color: "#a78bfa" }}>
              Score: {right.score} ({sanitizeOgText(right.tier, 16)})
            </div>
          </div>
        </div>

        <div style={{ fontSize: 22, color: "#94a3b8" }}>
          Compare commits, stars, PR velocity, and engineering impact on CodePulse
        </div>
      </div>
    ),
    {
      ...OG_IMAGE_SIZE,
      status: 200,
      headers: OG_CACHE_HEADERS,
    },
  );
}
