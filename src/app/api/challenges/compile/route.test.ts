import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST, PUT } from './route';

const mockGetUser = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock('@/lib/security/homomorphicBoundary', () => ({
  compileZeroLeakageChallenge: vi.fn(() => ({
    bundle: { bundleId: 'bundle-1', wasmBytesBase64: 'AA==' },
    sessionKey: { keyId: 'k1' },
  })),
  verifyInsideHomomorphicWasmBoundary: vi.fn(async () => ({
    verified: true,
    passedCount: 4,
  })),
}));

vi.mock('@/lib/security/astWatermark', () => ({
  traceLeakedChallengeSource: vi.fn(() => ({ matched: false })),
}));

describe('/api/challenges/compile auth guard (#7881)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const validPostBody = {
    candidateId: 'cand-1',
    sessionId: 'sess-1',
    challengeId: 'chal-1',
    starterCode: 'function solve(x) { return x; }',
  };

  it('returns 401 on unauthenticated POST and PUT calls', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const postRes = await POST(
      new NextRequest('http://localhost:3000/api/challenges/compile', {
        method: 'POST',
        body: JSON.stringify(validPostBody),
      })
    );
    expect(postRes.status).toBe(401);

    const putRes = await PUT(
      new NextRequest('http://localhost:3000/api/challenges/compile', {
        method: 'PUT',
        body: JSON.stringify({ action: 'verify', bundleId: 'bundle-1' }),
      })
    );
    expect(putRes.status).toBe(401);
  });

  it('compiles and verifies ephemeral challenges when authenticated', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });

    const postRes = await POST(
      new NextRequest('http://localhost:3000/api/challenges/compile', {
        method: 'POST',
        body: JSON.stringify(validPostBody),
      })
    );
    expect(postRes.status).toBe(200);

    const putRes = await PUT(
      new NextRequest('http://localhost:3000/api/challenges/compile', {
        method: 'PUT',
        body: JSON.stringify({ action: 'verify', bundleId: 'bundle-1' }),
      })
    );
    expect(putRes.status).toBe(200);
  });
});
