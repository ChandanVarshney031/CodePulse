import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { streamCommentaryChunks } from '@/lib/commentary/commentaryAgent';
import type { BattleTelemetryEvent, CommentatorPersona } from '@/types/neuralCommentary';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 20;
const MAX_TRACKED_USERS = 5_000;

interface RateLimitBucket {
    count: number;
    resetAt: number;
}

const userRateBuckets = new Map<string, RateLimitBucket>();

async function requireAuthenticatedUser() {
    try {
        const supabase = await createClient();
        const {
            data: { user },
            error,
        } = await supabase.auth.getUser();
        if (error || !user) {
            return null;
        }
        return user;
    } catch {
        return null;
    }
}

function consumeUserRateLimit(userId: string): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();

    if (userRateBuckets.size > MAX_TRACKED_USERS) {
        for (const [key, bucket] of userRateBuckets.entries()) {
            if (bucket.resetAt <= now) {
                userRateBuckets.delete(key);
            }
        }
    }

    const existing = userRateBuckets.get(userId);
    if (!existing || existing.resetAt <= now) {
        userRateBuckets.set(userId, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
        return { allowed: true, retryAfterSec: 0 };
    }

    if (existing.count >= MAX_REQUESTS_PER_WINDOW) {
        const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
        return { allowed: false, retryAfterSec };
    }

    existing.count += 1;
    return { allowed: true, retryAfterSec: 0 };
}

export async function POST(request: NextRequest) {
    const user = await requireAuthenticatedUser();
    if (!user) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
        });
    }

    const rate = consumeUserRateLimit(user.id);
    if (!rate.allowed) {
        return new Response(
            JSON.stringify({ error: 'Rate limit exceeded for commentary stream.' }),
            {
                status: 429,
                headers: {
                    'Content-Type': 'application/json',
                    'Retry-After': String(rate.retryAfterSec),
                },
            }
        );
    }

    let body: {
        event?: BattleTelemetryEvent;
        preferredPersona?: CommentatorPersona;
    };
    try {
        body = (await request.json()) as {
            event?: BattleTelemetryEvent;
            preferredPersona?: CommentatorPersona;
        };
    } catch {
        return new Response(JSON.stringify({ error: 'Invalid JSON request body' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
        });
    }

    if (!body.event || !body.event.matchId) {
        return new Response(JSON.stringify({ error: 'Missing BattleTelemetryEvent payload' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
        });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
        async start(controller) {
            try {
                for await (const chunk of streamCommentaryChunks(body.event!, body.preferredPersona)) {
                    controller.enqueue(encoder.encode(`${JSON.stringify(chunk)}\n`));
                }
            } catch (err) {
                const msg = err instanceof Error ? err.message : 'Commentary stream error';
                controller.enqueue(encoder.encode(`${JSON.stringify({ error: msg })}\n`));
            } finally {
                controller.close();
            }
        },
    });

    return new Response(stream, {
        status: 200,
        headers: {
            'Content-Type': 'application/x-ndjson; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
        },
    });
}