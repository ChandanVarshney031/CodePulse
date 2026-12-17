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

vi.mock('@/lib/refactor/cognitiveComplexityEngine', () => ({
  reduceCognitiveComplexity: vi.fn(async (code: string) => ({
    refactoredCode: code,
    originalComplexity: 5,
    reducedComplexity: 2,
  })),
}));

describe('POST /api/refactor/cognitive (#7886)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when unauthenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/refactor/cognitive', {
        method: 'POST',
        body: JSON.stringify({ sourceCode: 'const a = 1;' }),
      })
    );

    expect(res.status).toBe(401);
  });

  it('executes refactoring for authenticated callers and enforces size cap', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });

    const okRes = await POST(
      new NextRequest('http://localhost:3000/api/refactor/cognitive', {
        method: 'POST',
        body: JSON.stringify({ sourceCode: 'const a = 1;' }),
      })
    );
    expect(okRes.status).toBe(200);

    const bigRes = await POST(
      new NextRequest('http://localhost:3000/api/refactor/cognitive', {
        method: 'POST',
        body: JSON.stringify({ sourceCode: 'x'.repeat(100_001) }),
      })
    );
    expect(bigRes.status).toBe(413);
  });
});
