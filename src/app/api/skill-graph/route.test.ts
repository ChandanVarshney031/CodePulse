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

vi.mock('@/lib/graph/neo4jPropertyGraph', () => ({
  loadPropertyGraphSnapshot: vi.fn(() => ({
    developers: [
      {
        developerId: 'dev_abhi_01',
        handle: 'abhi',
        fullName: 'Abhi',
        roleTitle: 'Engineer',
      },
    ],
  })),
  ingestDeveloperTelemetry: vi.fn(async (payload) => ({
    accepted: true,
    developerId: payload.developerId,
  })),
}));

vi.mock('@/lib/graph/gnnEmbeddingEngine', () => ({
  buildDeveloperIntelligenceReport: vi.fn((developerId: string) => ({
    developerId,
    skills: [],
  })),
}));

describe('/api/skill-graph auth guard (#7887)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when GET or POST is called without an authenticated user', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const getRes = await GET(
      new NextRequest('http://localhost:3000/api/skill-graph')
    );
    expect(getRes.status).toBe(401);

    const postRes = await POST(
      new NextRequest('http://localhost:3000/api/skill-graph', {
        method: 'POST',
        body: JSON.stringify({
          developerId: 'dev-1',
          handle: 'alice',
          conceptTelemetry: [],
        }),
      })
    );
    expect(postRes.status).toBe(401);
  });

  it('allows authenticated GET and POST requests', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });

    const getRes = await GET(
      new NextRequest('http://localhost:3000/api/skill-graph?developerId=dev_abhi_01')
    );
    expect(getRes.status).toBe(200);

    const postRes = await POST(
      new NextRequest('http://localhost:3000/api/skill-graph', {
        method: 'POST',
        body: JSON.stringify({
          developerId: 'dev_abhi_01',
          handle: 'abhi',
          conceptTelemetry: [],
        }),
      })
    );
    expect(postRes.status).toBe(200);
  });
});
