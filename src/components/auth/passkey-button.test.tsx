import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { PasskeyButton } from './passkey-button';

describe('PasskeyButton', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('calls onSuccess when navigator.credentials.get resolves a credential', async () => {
    const fakeCredential = { id: 'cred-1', type: 'public-key' } as Credential;
    const onSuccess = vi.fn();

    Object.defineProperty(window, 'PublicKeyCredential', {
      value: vi.fn(),
      configurable: true,
    });
    Object.defineProperty(navigator, 'credentials', {
      value: { get: vi.fn().mockResolvedValue(fakeCredential) },
      configurable: true,
    });

    render(<PasskeyButton onSuccess={onSuccess} />);
    fireEvent.click(screen.getByRole('button'));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(fakeCredential);
      expect(screen.getByText('Hardware passkey verified')).toBeInTheDocument();
    });
  });

  it('wraps non-Error rejections into an Error instance', async () => {
    const onError = vi.fn();

    Object.defineProperty(window, 'PublicKeyCredential', {
      value: vi.fn(),
      configurable: true,
    });
    Object.defineProperty(navigator, 'credentials', {
      value: { get: vi.fn().mockRejectedValue('aborted') },
      configurable: true,
    });

    render(<PasskeyButton onError={onError} />);
    fireEvent.click(screen.getByRole('button'));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError.mock.calls[0][0]).toBeInstanceOf(Error);
      expect(screen.getByText('Passkey ceremony aborted')).toBeInTheDocument();
    });
  });
});
