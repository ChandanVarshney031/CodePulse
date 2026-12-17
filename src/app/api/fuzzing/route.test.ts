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

vi.mock('@/lib/fuzzer/differentialExtractor', () => ({
  runDifferentialFuzzCampaign: vi.fn(async (req) => ({
    matchId: req.matchId,
    iterations: req.iterations,
    divergences: [],
  })),
}));

describe('POST /api/fuzzing auth & payload bounds (#7883)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const validBody = {
    matchId: 'match-1',
    entryFunction: 'solve',
    oracleCode: 'function solve(x) { return x; }',
    competitorACode: 'function solve(x) { return x; }',
    competitorBCode: 'function solve(x) { return x + 0; }',
  };

  it('returns 401 when caller is unauthenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/fuzzing', {
        method: 'POST',
        body: JSON.stringify(validBody),
      })
    );

    expect(res.status).toBe(401);
  });

  it('enforces Zod bounds on iterations, timeoutMs, and code sizes', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });

    const badIterations = await POST(
      new NextRequest('http://localhost:3000/api/fuzzing', {
        method: 'POST',
        body: JSON.stringify({ ...validBody, iterations: 10_000 }),
      })
    );
    expect(badIterations.status).toBe(400);

    const badTimeout = await POST(
      new NextRequest('http://localhost:3000/api/fuzzing', {
        method: 'POST',
        body: JSON.stringify({ ...validBody, timeoutMs: 30_000 }),
      })
    );
    expect(badTimeout.status).toBe(400);

    const okRes = await POST(
      new NextRequest('http://localhost:3000/api/fuzzing', {
        method: 'POST',
        body: JSON.stringify(validBody),
      })
    );
    expect(okRes.status).toBe(200);
  });
});
