import { NextResponse } from 'next/server';
import {
  fetchStackOverflowProfile,
  isValidStackOverflowUserId,
} from '@/lib/analytics/stackoverflow';

export async function GET(
  _request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  const { userId } = await context.params;
  const decoded = decodeURIComponent(userId || '').trim();

  if (!isValidStackOverflowUserId(decoded)) {
    return NextResponse.json(
      { error: 'Stack Overflow userId must be a positive numeric ID' },
      { status: 400 },
    );
  }

  const summary = await fetchStackOverflowProfile(decoded);
  return NextResponse.json(summary, {
    status: 200,
    headers: {
      'Cache-Control': summary.quotaExhausted
        ? 'private, no-cache'
        : 'public, s-maxage=1800, stale-while-revalidate=300',
    },
  });
}
