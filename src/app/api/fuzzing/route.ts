import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { runDifferentialFuzzCampaign } from '@/lib/fuzzer/differentialExtractor';

const MAX_CODE_LENGTH = 50_000;
const MAX_ITERATIONS = 100;
const MAX_TIMEOUT_MS = 2_000;

const FuzzRequestSchema = z.object({
    matchId: z.string().trim().min(1).max(128),
    entryFunction: z.string().trim().min(1).max(128),
    oracleCode: z.string().trim().min(1).max(MAX_CODE_LENGTH),
    competitorACode: z.string().trim().min(1).max(MAX_CODE_LENGTH),
    competitorBCode: z.string().trim().min(1).max(MAX_CODE_LENGTH),
    iterations: z.number().int().min(1).max(MAX_ITERATIONS).optional(),
    timeoutMs: z.number().int().min(10).max(MAX_TIMEOUT_MS).optional(),
});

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

export async function POST(request: NextRequest) {
    const user = await requireAuthenticatedUser();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const rawBody = (await request.json()) as unknown;
        const parsed = FuzzRequestSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                {
                    error: 'Invalid or out-of-bounds differential fuzzing payload.',
                    details: parsed.error.issues.map((issue) => issue.message),
                },
                { status: 400 }
            );
        }

        const body = parsed.data;

        const report = await runDifferentialFuzzCampaign({
            matchId: body.matchId,
            entryFunction: body.entryFunction,
            oracleCode: body.oracleCode,
            competitorACode: body.competitorACode,
            competitorBCode: body.competitorBCode,
            iterations: body.iterations ?? 24,
            timeoutMs: body.timeoutMs ?? 120,
        });

        return NextResponse.json(report, { status: 200 });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Differential fuzzing failed';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}