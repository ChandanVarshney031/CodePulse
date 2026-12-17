import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
    getOrSeedMemoryReport,
    ingestAndAnalyzeMemoryBatch,
} from '@/lib/profiler/memoryTelemetryEngine';
import type { SandboxMemoryBatch } from '@/types/memoryProfiler';

const MAX_EBPF_EVENTS = 5_000;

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

export async function GET(request: NextRequest) {
    const user = await requireAuthenticatedUser();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const runId = request.nextUrl.searchParams.get('runId') || 'run_live_904';
        const report = getOrSeedMemoryReport(runId);
        return NextResponse.json(report, { status: 200 });
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load memory profile';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function POST(request: NextRequest) {
    const user = await requireAuthenticatedUser();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const batch = (await request.json()) as Partial<SandboxMemoryBatch>;

        if (typeof batch.runId !== 'string' || !batch.runId.trim() || !Array.isArray(batch.ebpfEvents)) {
            return NextResponse.json(
                { error: 'Payload must include `runId` and `ebpfEvents` array.' },
                { status: 400 }
            );
        }

        if (batch.ebpfEvents.length > MAX_EBPF_EVENTS) {
            return NextResponse.json(
                { error: `ebpfEvents exceeds maximum of ${MAX_EBPF_EVENTS} events.` },
                { status: 413 }
            );
        }

        const report = ingestAndAnalyzeMemoryBatch({
            runId: batch.runId,
            filePath: batch.filePath || 'sandbox.ts',
            v8Profile: batch.v8Profile,
            ebpfEvents: batch.ebpfEvents,
        });

        return NextResponse.json(report, { status: 200 });
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Memory telemetry ingestion failed';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}