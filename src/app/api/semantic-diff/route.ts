import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { generateSemanticDiffReport } from '@/lib/semantic-diff/treeSitterEngine';
import type { SemanticDiffFileInput } from '@/types/semanticDiff';

const MAX_FILES_PER_REQUEST = 25;
const MAX_FILE_CODE_LENGTH = 100_000;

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
        const body = (await request.json()) as { files?: SemanticDiffFileInput[] };

        if (!Array.isArray(body.files) || body.files.length === 0) {
            return NextResponse.json(
                { error: 'Request body must include a non-empty `files` array.' },
                { status: 400 }
            );
        }

        if (body.files.length > MAX_FILES_PER_REQUEST) {
            return NextResponse.json(
                { error: `Maximum ${MAX_FILES_PER_REQUEST} files allowed per request.` },
                { status: 413 }
            );
        }

        for (const file of body.files) {
            if (
                typeof file?.filePath !== 'string' ||
                typeof file?.beforeCode !== 'string' ||
                typeof file?.afterCode !== 'string'
            ) {
                return NextResponse.json(
                    { error: 'Each file entry must include string `filePath`, `beforeCode`, and `afterCode`.' },
                    { status: 400 }
                );
            }
            if (
                file.beforeCode.length > MAX_FILE_CODE_LENGTH ||
                file.afterCode.length > MAX_FILE_CODE_LENGTH
            ) {
                return NextResponse.json(
                    { error: 'File source exceeds maximum allowed size.' },
                    { status: 413 }
                );
            }
        }

        const report = await generateSemanticDiffReport(body.files);
        return NextResponse.json(report, { status: 200 });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Semantic diff analysis failed';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}