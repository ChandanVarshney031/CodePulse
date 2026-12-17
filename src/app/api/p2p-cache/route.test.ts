import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST, PUT } from './route';

const mockGetUser = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock('@/lib/cache/merkleCasDag', () => ({
  buildContentAddressableDag: vi.fn(({ artifactKey }: { artifactKey: string }) => ({
    manifest: { rootCid: `cid_${artifactKey}`, chunks: [] },
    blockMap: new Map(),
  })),
}));

describe('/api/p2p-cache auth guard (#7885)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated GET, POST, and PUT requests with 401', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const getRes = await GET(new NextRequest('http://localhost:3000/api/p2p-cache'));
    expect(getRes.status).toBe(401);

    const postRes = await POST(
      new NextRequest('http://localhost:3000/api/p2p-cache', {
        method: 'POST',
        body: JSON.stringify({ action: 'announce_peer', peer: { peerId: 'p1' } }),
      })
    );
    expect(postRes.status).toBe(401);

    const putRes = await PUT(
      new NextRequest('http://localhost:3000/api/p2p-cache', {
        method: 'PUT',
        body: JSON.stringify({
          fromPeerId: 'p1',
          toPeerId: 'p2',
          signalType: 'offer',
          payload: {},
        }),
      })
    );
    expect(putRes.status).toBe(401);
  });

  it('allows authenticated peer inspection and signaling', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });

    const getRes = await GET(new NextRequest('http://localhost:3000/api/p2p-cache'));
    expect(getRes.status).toBe(200);

    const putRes = await PUT(
      new NextRequest('http://localhost:3000/api/p2p-cache', {
        method: 'PUT',
        body: JSON.stringify({
          fromPeerId: 'p1',
          toPeerId: 'p2',
          signalType: 'offer',
          payload: {},
        }),
      })
    );
    expect(putRes.status).toBe(200);
  });
});
