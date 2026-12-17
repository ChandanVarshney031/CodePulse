import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { reduceCognitiveComplexity } from '@/lib/refactor/cognitiveComplexityEngine';

const MAX_SOURCE_CODE_LENGTH = 100_000;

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
        const body = (await request.json()) as {
            sourceCode?: string;
            filePath?: string;
        };

        if (typeof body.sourceCode !== 'string' || !body.sourceCode.trim()) {
            return NextResponse.json(
                { error: 'Request payload must include non-empty `sourceCode`.' },
                { status: 400 }
            );
        }

        if (body.sourceCode.length > MAX_SOURCE_CODE_LENGTH) {
            return NextResponse.json(
                { error: 'Source code exceeds maximum allowed payload size.' },
                { status: 413 }
            );
        }

        const report = await reduceCognitiveComplexity(
            body.sourceCode,
            body.filePath || 'src/services/orderProcessor.ts'
        );

        return NextResponse.json(report, { status: 200 });
    } catch (err) {
        const message =
            err instanceof Error ? err.message : 'Cognitive complexity reduction failed';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}