import { NextResponse } from 'next/server';
import {
  COMPETITIVE_PLATFORMS,
  fetchCompetitiveProfile,
  resolveCompetitiveCacheTtlMs,
  validateCompetitiveUsername,
  type CompetitivePlatform,
} from '@/lib/analytics/competitive-programming';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const entries: Array<{ platform: CompetitivePlatform; username: string }> = [];

  for (const platform of COMPETITIVE_PLATFORMS) {
    const raw = searchParams.get(platform);
    if (raw === null || raw.trim() === '') continue;

    const validation = validateCompetitiveUsername(platform, raw);
    if (!validation.valid) {
      return NextResponse.json(
        { error: validation.error, platform },
        { status: 400 },
      );
    }
    entries.push({ platform, username: validation.username });
  }

  if (entries.length === 0) {
    return NextResponse.json(
      { error: 'Provide at least one public handle (leetcode, codeforces, or codechef).' },
      { status: 400 },
    );
  }

  const profiles = await Promise.all(
    entries.map(({ platform, username }) =>
      fetchCompetitiveProfile(platform, username),
    ),
  );

  const ttlSeconds = Math.floor(resolveCompetitiveCacheTtlMs() / 1000);
  const hasSuccessfulProfile = profiles.some((p) => p.status === 'ok');

  return NextResponse.json(
    {
      profiles,
      cacheTtlSeconds: ttlSeconds,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': hasSuccessfulProfile
          ? `public, s-maxage=${ttlSeconds}, stale-while-revalidate=300`
          : 'private, no-store',
      },
    },
  );
}
