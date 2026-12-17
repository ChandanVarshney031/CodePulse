import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { traceLeakedChallengeSource } from '@/lib/security/astWatermark';
import {
    compileZeroLeakageChallenge,
    verifyInsideHomomorphicWasmBoundary,
    type HomomorphicSessionKey,
} from '@/lib/security/homomorphicBoundary';
import type {
    EphemeralWasmBundle,
    HiddenAssertionVector,
    WatermarkIdentity,
} from '@/types/zeroLeakage';

const MAX_CODE_LENGTH = 50_000;
const MAX_ASSERTIONS = 50;
const MAX_ACTIVE_SESSIONS = 1_000;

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

// Ephemeral in-memory registry for active session keys & issued candidate watermarks
const activeSessions = new Map<
    string,
    { bundle: EphemeralWasmBundle; sessionKey: HomomorphicSessionKey; identity: WatermarkIdentity }
>();

/**
 * POST /api/challenges/compile
 * Compiles an ephemeral, steganographically watermarked, control-flow-flattened WASM
 * challenge bundle with encrypted homomorphic test commitments.
 */
export async function POST(request: NextRequest) {
    const user = await requireAuthenticatedUser();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = (await request.json()) as {
            candidateId?: string;
            sessionId?: string;
            challengeId?: string;
            starterCode?: string;
            hiddenAssertions?: HiddenAssertionVector[];
        };

        if (
            typeof body.candidateId !== 'string' ||
            !body.candidateId.trim() ||
            typeof body.sessionId !== 'string' ||
            !body.sessionId.trim() ||
            typeof body.challengeId !== 'string' ||
            !body.challengeId.trim() ||
            typeof body.starterCode !== 'string' ||
            !body.starterCode.trim()
        ) {
            return NextResponse.json(
                { error: 'Missing required fields: candidateId, sessionId, challengeId, starterCode' },
                { status: 400 }
            );
        }

        if (
            body.starterCode.length > MAX_CODE_LENGTH ||
            (body.hiddenAssertions && body.hiddenAssertions.length > MAX_ASSERTIONS)
        ) {
            return NextResponse.json(
                { error: 'Payload exceeds maximum allowed code size or assertion count.' },
                { status: 413 }
            );
        }

        const identity: WatermarkIdentity = {
            candidateId: body.candidateId,
            sessionId: body.sessionId,
            challengeId: body.challengeId,
            issuedAt: Date.now(),
        };

        // Default hidden assertions for kernel `y = x^2 + 3x + 7` when none supplied
        const hiddenAssertions: HiddenAssertionVector[] =
            body.hiddenAssertions && body.hiddenAssertions.length > 0
                ? body.hiddenAssertions
                : [
                    { id: 'vec_edge_zero', inputs: [0], expectedOutput: 7 },
                    { id: 'vec_prime_7', inputs: [7], expectedOutput: 77 },
                    { id: 'vec_negative_4', inputs: [-4], expectedOutput: 11 },
                    { id: 'vec_large_1024', inputs: [1024], expectedOutput: 1051655 },
                ];

        const { bundle, sessionKey } = compileZeroLeakageChallenge({
            starterCode: body.starterCode,
            identity,
            hiddenAssertions,
        });

        if (activeSessions.size >= MAX_ACTIVE_SESSIONS) {
            const oldestKey = activeSessions.keys().next().value;
            if (oldestKey !== undefined) {
                activeSessions.delete(oldestKey);
            }
        }
        activeSessions.set(bundle.bundleId, { bundle, sessionKey, identity });

        // Only encrypted commitments & ephemeral WASM binary are returned (never plaintext assertions)
        return NextResponse.json({ bundle, sessionKey }, { status: 200 });
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Zero-leakage compilation failed';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

/**
 * PUT /api/challenges/compile
 * Action "verify": runs encrypted homomorphic WASM verification proof.
 * Action "trace_leak": extracts cryptographic AST watermark from leaked code snippets.
 */
export async function PUT(request: NextRequest) {
    const user = await requireAuthenticatedUser();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = (await request.json()) as {
            action?: 'verify' | 'trace_leak';
            bundleId?: string;
            leakedSnippet?: string;
        };

        if (body.action === 'trace_leak') {
            if (body.leakedSnippet && body.leakedSnippet.length > MAX_CODE_LENGTH) {
                return NextResponse.json(
                    { error: 'Snippet exceeds maximum allowed size.' },
                    { status: 413 }
                );
            }
            const directory = [...activeSessions.values()].map((s) => s.identity);
            const report = traceLeakedChallengeSource(body.leakedSnippet || '', directory);
            return NextResponse.json(report, { status: 200 });
        }

        if (body.action === 'verify' && body.bundleId) {
            const record = activeSessions.get(body.bundleId);
            if (!record) {
                return NextResponse.json({ error: 'Unknown or expired bundleId' }, { status: 404 });
            }
            const proof = await verifyInsideHomomorphicWasmBoundary(record.bundle, record.sessionKey);
            return NextResponse.json(proof, { status: 200 });
        }

        return NextResponse.json({ error: 'Invalid action payload' }, { status: 400 });
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Verification or forensic trace failed';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}