import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { TwoFactorSetupModal } from "./two-factor-setup-modal";
import { apiClient } from "@/lib/api-client";

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    post: vi.fn(),
  },
  extractData: vi.fn((res) => res?.data?.data ?? res?.data),
}));

describe("TwoFactorSetupModal (#7853)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads server-generated secret, verifies 6-digit OTP via backend, and renders server recovery codes", async () => {
    const mockPost = apiClient.post as ReturnType<typeof vi.fn>;
    mockPost
      .mockResolvedValueOnce({
        data: {
          data: {
            secret: "SERVERSECRET32CHARACTERBASE32KEY",
            otpauthUrl: "otpauth://totp/CodePulse:alice?secret=SERVERSECRET",
            qrCodeDataUrl: "data:image/png;base64,AAA",
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          data: {
            enabled: true,
            backupCodes: ["RCVD-1111", "RCVD-2222"],
            message: "Activated",
          },
        },
      });

    render(
      <TwoFactorSetupModal
        isOpen={true}
        onClose={vi.fn()}
        username="alice"
      />
    );

    expect(
      await screen.findByText("SERVERSECRET32CHARACTERBASE32KEY")
    ).toBeInTheDocument();
    expect(screen.queryByText("JBSWY3DPEHPK3PXP")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Next: Verify Code/i }));
    fireEvent.change(screen.getByPlaceholderText("123456"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Activate 2FA/i }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith("/auth/2fa/enable", {
        code: "654321",
      });
    });

    expect(await screen.findByText("RCVD-1111")).toBeInTheDocument();
    expect(screen.getByText("RCVD-2222")).toBeInTheDocument();
  });

  it("blocks progression when backend rejects an invalid OTP", async () => {
    const mockPost = apiClient.post as ReturnType<typeof vi.fn>;
    mockPost
      .mockResolvedValueOnce({
        data: {
          data: {
            secret: "SERVERSECRET32CHARACTERBASE32KEY",
            otpauthUrl: "otpauth://totp/CodePulse:alice",
            qrCodeDataUrl: "data:image/png;base64,AAA",
          },
        },
      })
      .mockRejectedValueOnce(new Error("Invalid 6-digit TOTP verification code."));

    render(
      <TwoFactorSetupModal
        isOpen={true}
        onClose={vi.fn()}
        username="alice"
      />
    );

    await screen.findByText("SERVERSECRET32CHARACTERBASE32KEY");
    fireEvent.click(screen.getByRole("button", { name: /Next: Verify Code/i }));
    fireEvent.change(screen.getByPlaceholderText("123456"), {
      target: { value: "000000" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Activate 2FA/i }));

    expect(
      await screen.findByText("Invalid 6-digit TOTP verification code.")
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Save your emergency recovery codes/i)
    ).not.toBeInTheDocument();
  });
});
