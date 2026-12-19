import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { buildTopographyGraph } from '@/lib/topography/analyser';
import {
    getCachedTopographyGraph,
    getLiveTelemetry,
    setCachedTopographyGraph,
    updateLiveTelemetry,
} from '@/lib/topography/telemetry-store';
import type { LiveTelemetryPayload } from '@/types/topography';

function isWithinWorkspace(workspaceRoot: string, candidatePath: string): boolean {
    const relative = path.relative(workspaceRoot, candidatePath);
    return (
        relative === '' ||
        (!relative.startsWith('..') && !path.isAbsolute(relative))
    );
}

function resolveWorkspaceTargetDir(repoParam: string | null): string | null {
    const workspaceRoot = fs.realpathSync(process.cwd());
    if (!repoParam || !repoParam.trim()) {
        return workspaceRoot;
    }

    const candidate = path.resolve(workspaceRoot, repoParam.trim());
    if (!isWithinWorkspace(workspaceRoot, candidate)) {
        return null;
    }

    try {
        const realCandidate = fs.realpathSync(candidate);
        return isWithinWorkspace(workspaceRoot, realCandidate) ? realCandidate : null;
    } catch {
        // Defer non-existent/unreadable path error handling downstream only after containment check passes
        return candidate;
    }
}

export async function GET(request: NextRequest) {
    try {
        const repoParam = request.nextUrl.searchParams.get('repoPath');
        const forceRefresh = request.nextUrl.searchParams.get('refresh') === '1';
        const targetDir = resolveWorkspaceTargetDir(repoParam);
        if (!targetDir) {
            return NextResponse.json(
                { error: 'Invalid repoPath: path must remain inside workspace root' },
                { status: 400 }
            );
        }

        if (!forceRefresh) {
            const cached = getCachedTopographyGraph(targetDir);
            if (cached) {
                return NextResponse.json(cached, { status: 200 });
            }
        }

        const graph = await buildTopographyGraph(targetDir, getLiveTelemetry());
        setCachedTopographyGraph(targetDir, graph);
        return NextResponse.json(graph, { status: 200 });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown topography error';
        return NextResponse.json(
            { error: 'Failed to analyze repository topography', details: message },
            { status: 500 }
        );
    }
}

export async function POST(request: NextRequest) {
    try {
        const body = (await request.json()) as LiveTelemetryPayload;
        const telemetry = updateLiveTelemetry(body);
        return NextResponse.json({ ok: true, telemetry }, { status: 200 });
    } catch {
        return NextResponse.json({ error: 'Invalid telemetry payload' }, { status: 400 });
    }
}