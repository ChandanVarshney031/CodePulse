'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import QRCode from 'qrcode';
import { Award, Download, ShieldCheck, QrCode, Loader2, Sparkles } from 'lucide-react';
import { apiClient, extractData } from '@/lib/api-client';
import { useCurrentUser } from '@/hooks/api/use-auth';

export interface MilestoneCertificate {
  id: string;
  recipientName: string;
  recipientUsername: string;
  achievementTitle: string;
  category: string;
  issuedAt: string;
  sha256Fingerprint: string;
  issuer: string;
}

export default function CertificatesPage() {
  const { data: user, isLoading: isUserLoading } = useCurrentUser();
  const [fetchedCerts, setFetchedCerts] = useState<{
    userId: string;
    items: MilestoneCertificate[];
  } | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [qrState, setQrState] = useState<{ path: string; url: string } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    if (isUserLoading || !user) return;
    const activeUserId = user.id;

    async function loadCertificates() {
      try {
        const res = await apiClient.get('/certificates/me');
        const list = extractData<MilestoneCertificate[]>(res);
        if (!cancelled) {
          setFetchedCerts({
            userId: activeUserId,
            items: Array.isArray(list) ? list : [],
          });
          setSelectedIndex(0);
        }
      } catch {
        if (!cancelled) {
          setFetchedCerts({ userId: activeUserId, items: [] });
        }
      }
    }

    void loadCertificates();
    return () => {
      cancelled = true;
    };
  }, [user, isUserLoading]);

  const isLoadingCerts = Boolean(user) && fetchedCerts?.userId !== user?.id;
  const certificates =
    user && fetchedCerts?.userId === user.id ? fetchedCerts.items : [];
  const selectedCert = certificates[selectedIndex] ?? null;
  const verifyPath = selectedCert ? `/verify/${selectedCert.id}` : '';
  const qrDataUrl =
    verifyPath && qrState?.path === verifyPath ? qrState.url : null;

  useEffect(() => {
    if (!verifyPath) {
      return;
    }
    let cancelled = false;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const verifyUrl = origin ? `${origin}${verifyPath}` : verifyPath;

    QRCode.toDataURL(verifyUrl, {
      width: 128,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) {
          setQrState({ path: verifyPath, url });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrState(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [verifyPath]);

  if (isUserLoading || isLoadingCerts) {
    return (
      <div
        data-testid="certificates-loading"
        className="container mx-auto py-16 px-4 max-w-4xl flex flex-col items-center justify-center gap-3 text-muted-foreground"
      >
        <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
        <p className="text-sm">Loading earned milestone certificates...</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-10 px-4 max-w-4xl space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground flex items-center gap-3">
            <Award className="h-8 w-8 text-amber-400" />
            Milestone Certificates
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Verifiable, tamper-proof proof of engineering excellence backed by cryptographic SHA-256 signatures.
          </p>
        </div>
        {selectedCert && (
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition shadow"
          >
            <Download className="h-4 w-4" /> Export PDF
          </button>
        )}
      </div>

      {!selectedCert ? (
        <div
          data-testid="certificates-empty"
          className="rounded-2xl border border-border bg-card/60 p-10 text-center space-y-4"
        >
          <Sparkles className="h-10 w-10 text-amber-400 mx-auto" />
          <h2 className="text-xl font-bold text-foreground">
            No Milestone Certificates Earned Yet
          </h2>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">
            Complete coding challenges, reach 100+ commits or 500+ XP, and unlock verifiable NSoC milestone credentials.
          </p>
          <Link
            href="/challenges"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition"
          >
            Explore Challenges
          </Link>
        </div>
      ) : (
        <>
          {certificates.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {certificates.map((cert, idx) => (
                <button
                  key={cert.id}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    idx === selectedIndex
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-card border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {cert.achievementTitle}
                </button>
              ))}
            </div>
          )}

          {/* Certificate Frame Preview */}
          <div className="relative rounded-2xl border-4 border-amber-500/30 bg-gradient-to-br from-card via-card/90 to-background p-10 md:p-14 shadow-2xl overflow-hidden backdrop-blur-xl">
            <div className="absolute top-0 right-0 w-48 h-48 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-48 h-48 bg-primary/10 rounded-full blur-3xl pointer-events-none" />

            <div className="text-center space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-mono font-semibold uppercase tracking-widest">
                <ShieldCheck className="h-3.5 w-3.5" /> Official NSoC Credential
              </div>

              <div className="space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  This Certificate is Proudly Awarded To
                </h2>
                <div className="text-3xl md:text-5xl font-black text-foreground tracking-tight font-serif">
                  {selectedCert.recipientName}
                </div>
                <p className="text-sm font-mono text-primary font-medium">@{selectedCert.recipientUsername}</p>
              </div>

              <div className="max-w-xl mx-auto py-4 border-y border-border/60">
                <p className="text-sm text-muted-foreground leading-relaxed">
                  In recognition of extraordinary performance, architectural leadership, and successful contribution during the
                </p>
                <div className="text-lg md:text-xl font-bold text-amber-300 mt-1">
                  {selectedCert.achievementTitle}
                </div>
              </div>

              {/* Verification Badge & Cryptographic Proof */}
              <div className="pt-6 grid grid-cols-1 md:grid-cols-3 gap-6 items-center text-left border-t border-border/40">
                <div>
                  <div className="text-[11px] font-mono text-muted-foreground uppercase">Issuer</div>
                  <div className="text-xs font-semibold text-foreground">{selectedCert.issuer}</div>
                  <div className="text-[11px] font-mono text-muted-foreground mt-1">
                    Issued: {new Date(selectedCert.issuedAt).toLocaleDateString()}
                  </div>
                </div>

                <div className="text-center">
                  <a
                    href={verifyPath}
                    aria-label={`Verify certificate ${selectedCert.id}`}
                    className="inline-block p-2 rounded-xl bg-background/80 border border-border shadow-sm hover:border-primary/50 transition"
                  >
                    {qrDataUrl ? (
                      <Image
                        src={qrDataUrl}
                        alt={`QR code linking to ${verifyPath}`}
                        width={56}
                        height={56}
                        unoptimized
                        className="h-14 w-14 mx-auto rounded"
                      />
                    ) : (
                      <QrCode className="h-12 w-12 text-primary mx-auto" />
                    )}
                    <div className="text-[9px] font-mono text-muted-foreground mt-1">Scan to Verify</div>
                  </a>
                </div>

                <div className="text-right">
                  <div className="text-[11px] font-mono text-muted-foreground uppercase">Certificate ID</div>
                  <div className="text-xs font-mono font-bold text-foreground">{selectedCert.id}</div>
                  <div className="text-[10px] font-mono text-muted-foreground truncate mt-1 max-w-[200px] ml-auto">
                    SHA: {selectedCert.sha256Fingerprint.substring(0, 16)}...
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
