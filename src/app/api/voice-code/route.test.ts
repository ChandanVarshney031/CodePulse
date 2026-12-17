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

vi.mock('@/lib/voice/astVoiceCompiler', () => ({
  executeAstVoiceRefactoring: vi.fn(() => ({
    transformedText: 'const x = 1;',
    crdtDelta: { ops: [] },
  })),
}));

vi.mock('@/lib/voice/crdtDocumentSync', () => ({
  applyCrdtDelta: vi.fn((text: string) => text),
  createCrdtDeltaPacket: vi.fn(() => ({ ops: [] })),
  transformDeltaAgainstConcurrentPeer: vi.fn((delta) => delta),
}));

describe('POST /api/voice-code auth guard (#7887)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when unauthenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/voice-code', {
        method: 'POST',
        body: JSON.stringify({
          documentText: 'const x = 0;',
          transcript: 'rename x',
        }),
      })
    );

    expect(res.status).toBe(401);
  });

  it('processes valid voice refactoring for authenticated users and rejects oversized payloads', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });

    const okRes = await POST(
      new NextRequest('http://localhost:3000/api/voice-code', {
        method: 'POST',
        body: JSON.stringify({
          documentText: 'const x = 0;',
          transcript: 'rename x',
        }),
      })
    );
    expect(okRes.status).toBe(200);

    const bigRes = await POST(
      new NextRequest('http://localhost:3000/api/voice-code', {
        method: 'POST',
        body: JSON.stringify({
          documentText: 'a'.repeat(100_001),
          transcript: 'rename x',
        }),
      })
    );
    expect(bigRes.status).toBe(413);
  });
});
