import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import QRCode from 'qrcode';
import CertificatesPage from './page';

const mockGet = vi.fn();
const mockUseCurrentUser = vi.fn();

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    get: (...args: unknown[]) => mockGet(...args),
  },
  extractData: <T,>(res: { data?: T } | T): T =>
    res && typeof res === 'object' && 'data' in res ? (res.data as T) : (res as T),
}));

vi.mock('@/hooks/api/use-auth', () => ({
  useCurrentUser: () => mockUseCurrentUser(),
}));

describe('CertificatesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseCurrentUser.mockReturnValue({
      data: { id: 'u1', username: 'dipak', name: 'Dipak Kand' },
      isLoading: false,
    });
  });

  it('loads earned certificates dynamically and generates a scannable QR code linking to /verify/[id]', async () => {
    const mockDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ';
    const toDataURLSpy = vi.spyOn(QRCode, 'toDataURL').mockResolvedValue(mockDataUrl as never);
    mockGet.mockResolvedValue({
      data: [
        {
          id: 'CP-CERT-NSOC26-9F82A',
          recipientName: 'Dipak Kand',
          recipientUsername: 'dipak',
          achievementTitle: 'NSoC 2026 Core Contributor - Distinction',
          category: 'NSOC_COMPLETION',
          issuedAt: '2026-05-15T00:00:00.000Z',
          sha256Fingerprint: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
          issuer: 'Nexus Spring of Code (NSoC) & CodePulse Foundation',
        },
      ],
    });

    render(<CertificatesPage />);

    const expectedPath = '/verify/CP-CERT-NSOC26-9F82A';
    const expectedUrl = `${window.location.origin}${expectedPath}`;

    await waitFor(() => {
      expect(toDataURLSpy).toHaveBeenCalledWith(
        expectedUrl,
        expect.objectContaining({
          width: 128,
          margin: 1,
        }),
      );
    });

    expect(screen.getByText('Dipak Kand')).toBeInTheDocument();
    const img = await screen.findByAltText(`QR code linking to ${expectedPath}`);
    expect(img).toHaveAttribute('src', mockDataUrl);

    const verifyLink = screen.getByRole('link', {
      name: /verify certificate CP-CERT-NSOC26-9F82A/i,
    });
    expect(verifyLink).toHaveAttribute('href', expectedPath);
  });

  it('renders an empty state when user has no earned milestone certificates', async () => {
    mockGet.mockResolvedValue({ data: [] });

    render(<CertificatesPage />);

    expect(await screen.findByTestId('certificates-empty')).toBeInTheDocument();
    expect(screen.getByText(/No Milestone Certificates Earned Yet/i)).toBeInTheDocument();
  });
});
