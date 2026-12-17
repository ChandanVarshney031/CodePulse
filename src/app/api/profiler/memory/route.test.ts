import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';

const mockGetUser = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock('@/lib/profiler/memoryTelemetryEngine', () => ({
  getOrSeedMemoryReport: vi.fn((runId: string) => ({ runId, hotspots: [] })),
  ingestAndAnalyzeMemoryBatch: vi.fn(({ runId }: { runId: string }) => ({
    runId,
    hotspots: [],
  })),
}));

describe('/api/profiler/memory auth guard (#7885)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 for unauthenticated GET and POST requests', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const getRes = await GET(
      new NextRequest('http://localhost:3000/api/profiler/memory')
    );
    expect(getRes.status).toBe(401);

    const postRes = await POST(
      new NextRequest('http://localhost:3000/api/profiler/memory', {
        method: 'POST',
        body: JSON.stringify({ runId: 'run-1', ebpfEvents: [] }),
      })
    );
    expect(postRes.status).toBe(401);
  });

  it('allows authenticated GET and POST memory telemetry requests', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });

    const getRes = await GET(
      new NextRequest('http://localhost:3000/api/profiler/memory?runId=run-1')
    );
    expect(getRes.status).toBe(200);

    const postRes = await POST(
      new NextRequest('http://localhost:3000/api/profiler/memory', {
        method: 'POST',
        body: JSON.stringify({ runId: 'run-1', ebpfEvents: [] }),
      })
    );
    expect(postRes.status).toBe(200);
  });
});
