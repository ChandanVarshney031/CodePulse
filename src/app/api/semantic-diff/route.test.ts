import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const mockGetUser = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock('@/lib/semantic-diff/treeSitterEngine', () => ({
  generateSemanticDiffReport: vi.fn(async (files: unknown[]) => ({
    fileCount: files.length,
    entities: [],
  })),
}));

describe('POST /api/semantic-diff (#7886)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when unauthenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/semantic-diff', {
        method: 'POST',
        body: JSON.stringify({
          files: [{ filePath: 'a.ts', beforeCode: 'a', afterCode: 'b' }],
        }),
      })
    );

    expect(res.status).toBe(401);
  });

  it('analyzes semantic diff when authenticated and rejects excessive file counts', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });

    const okRes = await POST(
      new NextRequest('http://localhost:3000/api/semantic-diff', {
        method: 'POST',
        body: JSON.stringify({
          files: [{ filePath: 'a.ts', beforeCode: 'a', afterCode: 'b' }],
        }),
      })
    );
    expect(okRes.status).toBe(200);

    const manyFiles = Array.from({ length: 26 }, (_, i) => ({
      filePath: `f${i}.ts`,
      beforeCode: 'a',
      afterCode: 'b',
    }));
    const capRes = await POST(
      new NextRequest('http://localhost:3000/api/semantic-diff', {
        method: 'POST',
        body: JSON.stringify({ files: manyFiles }),
      })
    );
    expect(capRes.status).toBe(413);
  });
});
