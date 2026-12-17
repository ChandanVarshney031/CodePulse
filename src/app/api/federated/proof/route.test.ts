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

vi.mock('@/lib/federated/federatedAggregator', () => ({
  issueProofOfEngineeringDigest: vi.fn((developerId: string, handle: string) => ({
    developerId,
    handle,
    ledgerSignature: 'sig',
  })),
  signWebhookEnvelope: vi.fn(() => 'signed'),
  ingestSignedFederatedWebhook: vi.fn(() => ({ accepted: true })),
  verifyProofOfEngineeringDigest: vi.fn(() => ({
    validSignature: true,
    validLedgerBlock: true,
  })),
}));

vi.mock('@/lib/federated/merkleAccumulator', () => ({
  verifyMerkleInclusionProof: vi.fn(() => true),
}));

describe('/api/federated/proof auth & schema guard (#7884)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated GET and POST requests with 401', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const getRes = await GET(
      new NextRequest('http://localhost:3000/api/federated/proof')
    );
    expect(getRes.status).toBe(401);

    const postRes = await POST(
      new NextRequest('http://localhost:3000/api/federated/proof', {
        method: 'POST',
        body: JSON.stringify({ action: 'simulate_signed_event' }),
      })
    );
    expect(postRes.status).toBe(401);
  });

  it('validates schema and allows authenticated digest issuance', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1', email: 'dev@codepulse.io' } },
      error: null,
    });

    const getRes = await GET(
      new NextRequest('http://localhost:3000/api/federated/proof')
    );
    expect(getRes.status).toBe(200);

    const badPost = await POST(
      new NextRequest('http://localhost:3000/api/federated/proof', {
        method: 'POST',
        body: JSON.stringify({ invalid: true }),
      })
    );
    expect(badPost.status).toBe(400);

    const simPost = await POST(
      new NextRequest('http://localhost:3000/api/federated/proof', {
        method: 'POST',
        body: JSON.stringify({ action: 'simulate_signed_event' }),
      })
    );
    expect(simPost.status).toBe(200);
  });
});
