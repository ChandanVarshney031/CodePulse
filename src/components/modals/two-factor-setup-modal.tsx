"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Shield, Check, Copy, ArrowRight, AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { apiClient, extractData } from "@/lib/api-client";

interface TwoFactorGenerateResponse {
  secret: string;
  otpauthUrl: string;
  qrCodeDataUrl: string;
}

interface TwoFactorEnableResponse {
  enabled: boolean;
  backupCodes: string[];
  message?: string;
}

interface TwoFactorSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  username: string;
  onSuccess?: () => void;
}

export function TwoFactorSetupModal({
  isOpen,
  onClose,
  username,
  onSuccess,
}: TwoFactorSetupModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [otp, setOtp] = useState("");
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [secret, setSecret] = useState("");
  const [otpauthUrl, setOtpauthUrl] = useState("");
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    void (async () => {
      try {
        const res = await apiClient.post("/auth/2fa/generate", {});
        const data = extractData<TwoFactorGenerateResponse>(res);
        if (!cancelled && data?.secret) {
          setSecret(data.secret);
          setOtpauthUrl(data.otpauthUrl || "");
          setQrCodeDataUrl(data.qrCodeDataUrl || "");
          setErrorMessage(null);
        } else if (!cancelled) {
          setErrorMessage("Server did not return a TOTP enrollment secret.");
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error ? err.message : "Failed to initialize 2FA setup.";
          setErrorMessage(msg);
          toast.error(msg);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setStep(1);
      setOtp("");
      setSecret("");
      setOtpauthUrl("");
      setQrCodeDataUrl("");
      setRecoveryCodes([]);
      setErrorMessage(null);
      setIsVerifying(false);
      onClose();
    }
  };

  const handleCopySecret = async () => {
    if (!secret) return;
    await navigator.clipboard.writeText(secret);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  };

  const handleVerify = async () => {
    const normalizedOtp = otp.trim();
    if (!/^\d{6}$/.test(normalizedOtp)) {
      setErrorMessage("Enter a valid 6-digit numeric verification code.");
      return;
    }

    setIsVerifying(true);
    setErrorMessage(null);

    try {
      const res = await apiClient.post("/auth/2fa/enable", { code: normalizedOtp });
      const data = extractData<TwoFactorEnableResponse>(res);

      if (!data?.enabled || !Array.isArray(data.backupCodes)) {
        throw new Error("Two-factor verification failed on server.");
      }

      setRecoveryCodes(data.backupCodes);
      setStep(3);
      toast.success(data.message || "Two-factor authentication enabled.");
      onSuccess?.();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Invalid verification code.";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-lg bg-slate-950 border-white/10 text-white p-6 sm:p-8 rounded-3xl">
        <DialogHeader className="space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 mb-1">
            <Shield className="w-6 h-6" />
          </div>
          <DialogTitle className="text-xl font-bold">Two-Factor Authentication Setup</DialogTitle>
          <DialogDescription className="text-slate-400 text-sm">
            Protect your CodePulse developer account with TOTP authenticator app verification.
          </DialogDescription>
        </DialogHeader>

        {errorMessage && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs"
          >
            {errorMessage}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-6 pt-2">
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/5 space-y-3">
              <span className="text-xs uppercase font-bold tracking-wider text-slate-400">
                Step 1: Scan QR or Enter Secret
              </span>
              <div className="flex flex-col items-center justify-center p-4 bg-white rounded-xl">
                {qrCodeDataUrl ? (
                  <Image
                    src={qrCodeDataUrl}
                    alt={`2FA QR code for ${username}`}
                    width={160}
                    height={160}
                    unoptimized
                    className="w-40 h-40 rounded"
                  />
                ) : (
                  <div className="w-40 h-40 bg-slate-900 flex items-center justify-center text-xs text-slate-300 font-mono text-center p-2 rounded">
                    {otpauthUrl || "Generating TOTP enrollment secret..."}
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/10">
                <span className="font-mono text-xs text-cyan-300 select-all">
                  {secret || "Loading secret..."}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopySecret()}
                  disabled={!secret}
                  className="text-xs flex items-center gap-1 text-slate-300 hover:text-white disabled:opacity-40"
                >
                  {copiedSecret ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedSecret ? "Copied" : "Copy"}
                </button>
              </div>
            </div>

            <Button
              onClick={() => setStep(2)}
              disabled={!secret}
              className="w-full bg-cyan-600 hover:bg-cyan-500 text-white font-bold py-2.5 rounded-xl"
            >
              Next: Verify Code <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6 pt-2">
            <div className="space-y-2">
              <span className="text-xs uppercase font-bold tracking-wider text-slate-400">
                Step 2: Enter 6-Digit Passcode
              </span>
              <p className="text-xs text-slate-400">
                Enter the code displayed in Google Authenticator, 1Password, or Authy.
              </p>
              <Input
                maxLength={6}
                placeholder="123456"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                className="text-center font-mono text-2xl tracking-[0.4em] bg-black/40 border-white/15 text-white h-14 rounded-2xl"
              />
            </div>

            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={() => setStep(1)}
                disabled={isVerifying}
                className="flex-1 bg-white/5 border-white/10 text-white"
              >
                Back
              </Button>
              <Button
                onClick={() => void handleVerify()}
                disabled={!/^\d{6}$/.test(otp) || isVerifying}
                className="flex-1 bg-cyan-600 hover:bg-cyan-500 text-white font-bold"
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  "Activate 2FA"
                )}
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-6 pt-2">
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs flex gap-2.5 items-start">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Save your emergency recovery codes. Each code can only be used once if you lose device access.
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-black/40 p-4 rounded-2xl border border-white/10 font-mono text-xs text-center text-slate-300">
              {recoveryCodes.map((code) => (
                <div key={code} className="p-2 rounded bg-white/5 border border-white/5">
                  {code}
                </div>
              ))}
            </div>

            <Button
              onClick={() => handleOpenChange(false)}
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 rounded-xl"
            >
              Done & Protected
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
