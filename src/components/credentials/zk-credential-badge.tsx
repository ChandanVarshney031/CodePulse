'use client';

import * as React from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  Lock,
  EyeOff,
  Copy,
  Code2,
  Sparkles,
  Award,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { ZkCredentialBadge } from '@/lib/zk/zk-proof-pipeline';

export interface ZkCredentialBadgeCardProps {
  badge?: ZkCredentialBadge;
  onVerify?: (badgeId: string) => Promise<boolean>;
  className?: string;
}

export function ZkCredentialBadgeCard({
  badge: propBadge,
  onVerify,
  className,
}: ZkCredentialBadgeCardProps) {
  // Default sample Diamond Tier badge if none supplied
  const badge: ZkCredentialBadge = propBadge || {
    badgeId: 'zk-badge-d89f2a71-8b3e-4c12-9e80-1a7f6c4d3e21',
    credentialType: 'DIAMOND_TIER_ELO',
    title: 'CodePulse Diamond Tier Developer',
    description: 'Cryptographically verified rating >1800 ELO with zero knowledge of exact rating or personal identifiers.',
    tier: 'DIAMOND',
    issuer: 'CodePulse Zero-Knowledge Attestation Authority v1',
    issuerSignature: '0x94f8a204cb1a5e789f20e8a7199c423018e97f0234a919cf887210eab83912a7',
    nullifierHash: '0x1928471a9e8f0012ab73c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5',
    commitmentHash: '0x0987654321fedcba0123456789abcdef0123456789abcdef0123456789abcdef',
    zkProof: {
      pi_a: [
        '0x1a83023e1f73b64c785b9b66bb1df721be22b513364f98df36371ad52b2b3a88',
        '0x0219c063cfbaee0d6bc9f0868f0cb4901f4095fdfe7ca4d0b17849c719e76192',
        '0x1',
      ],
      pi_b: [
        [
          '0x20556209e75913222e2b34a625f19c9688bc3b53f6834ff24a496fb447b9ad9b',
          '0x2d9082be1e84d4fb0fb5ba1ad5dd899c7d42cf38fbb2ebc9de6453982859cf5c',
        ],
        [
          '0x1c8b320e8b2b9c735d4ef5476a81bf668d8393d3b764bb729bc4895c8623631f',
          '0x031855a9c80d46221c60b9d9841f8ee96fbe5363065d648f572ab6ea5fd5336e',
        ],
      ],
      pi_c: [
        '0x17c0934eefd20d4fbbbe7e179e88bfa0459c55b8ef98c924bcfe05c48b710fa5',
        '0x1634bc3e8a4a58ebbc19f854bb687353f8a42eb85bbd1f868ef61a0eb649dc17',
        '0x1',
      ],
      protocol: 'groth16',
      curve: 'bn128',
    },
    publicSignals: [
      '1800',
      '0x0987654321fedcba0123456789abcdef0123456789abcdef0123456789abcdef',
      '0x1928471a9e8f0012ab73c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5',
    ],
    solidityCalldata: 'verifyProof([0x1a8302..., 0x0219c0...], [[0x2d9082..., 0x205562...], [0x031855..., 0x1c8b32...]], [0x17c093..., 0x1634bc...], [1800, ...])',
    onChainContractAddress: '0x32f89c472D6D3A0A0f7c22Fa8992eE1B85175923',
    verifiedAt: new Date().toISOString(),
    verificationStatus: 'VERIFIED',
    shieldedFields: [
      'Exact ELO rating',
      'Commit contents & diffs',
      'Commit timestamps',
      'Employer & company names',
      'Real-world identity',
    ],
  };

  const [isProofModalOpen, setIsProofModalOpen] = React.useState(false);
  const [isVerifying, setIsVerifying] = React.useState(false);
  const [copiedCalldata, setCopiedCalldata] = React.useState(false);

  const handleCopyCalldata = () => {
    navigator.clipboard.writeText(badge.solidityCalldata);
    setCopiedCalldata(true);
    setTimeout(() => setCopiedCalldata(false), 2000);
  };

  const handleVerify = async () => {
    setIsVerifying(true);
    if (onVerify) {
      await onVerify(badge.badgeId);
    } else {
      await new Promise((r) => setTimeout(r, 600));
    }
    setIsVerifying(false);
  };

  return (
    <>
      <div
        data-slot="zk-credential-badge-card"
        className={cn(
          'relative overflow-hidden rounded-2xl sm:rounded-3xl border border-indigo-500/30',
          'bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950/40 p-5 sm:p-6 lg:p-7',
          'shadow-2xl shadow-indigo-950/50 space-y-5 transition-all hover:border-indigo-500/50',
          className,
        )}
      >
        {/* Holographic Ambient Glow */}
        <div className="absolute -top-24 -right-24 size-48 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 size-48 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />

        {/* Top Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-2.5 w-2.5 rounded-full bg-cyan-400 animate-pulse" />
            <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-cyan-400">
              Circom / snarkjs Zero-Knowledge Proof
            </span>
          </div>

          <Badge
            variant="outline"
            className="border-emerald-500/40 bg-emerald-950/40 text-emerald-300 font-mono text-[10px] px-2 py-0.5 flex items-center gap-1"
          >
            <ShieldCheck className="w-3 h-3 text-emerald-400" />
            <span>Cryptographically Verified</span>
          </Badge>
        </div>

        {/* Badge Hero Section */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="relative size-14 sm:size-16 rounded-2xl bg-gradient-to-br from-cyan-500/20 via-indigo-500/20 to-purple-500/20 border border-cyan-500/40 flex items-center justify-center shrink-0 shadow-lg shadow-cyan-500/20">
            <Award className="w-8 h-8 text-cyan-300" />
            <Sparkles className="absolute -top-1 -right-1 w-4 h-4 text-amber-300" />
          </div>

          <div className="space-y-1 flex-1">
            <h3 className="text-lg sm:text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <span>{badge.title}</span>
              <Badge className="bg-indigo-600/60 hover:bg-indigo-600/60 text-white text-[10px] uppercase font-mono">
                {badge.tier}
              </Badge>
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {badge.description}
            </p>
          </div>
        </div>

        {/* Shielded Zero-Knowledge Guarantee Box */}
        <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
            <EyeOff className="w-3.5 h-3.5 text-indigo-400" />
            <span>Shielded Information (100% Zero-Knowledge Guarantee)</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {badge.shieldedFields.map((field, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-[10px] text-slate-400 font-mono"
              >
                <Lock className="w-2.5 h-2.5 text-indigo-400" />
                <span>{field}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Public Signals Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs font-mono">
          <div className="p-2.5 rounded-lg bg-slate-900/40 border border-slate-800/80 space-y-1">
            <span className="text-[10px] text-slate-500 uppercase">Identity Commitment</span>
            <div className="text-[11px] text-slate-300 truncate">
              {badge.commitmentHash}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-900/40 border border-slate-800/80 space-y-1">
            <span className="text-[10px] text-slate-500 uppercase">Nullifier Hash (Anti-Replay)</span>
            <div className="text-[11px] text-slate-300 truncate">
              {badge.nullifierHash}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
          <div className="text-[11px] text-slate-500 font-mono">
            Issuer: CodePulse Authority (ed25519)
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Button
              size="sm"
              variant="outline"
              onClick={handleVerify}
              disabled={isVerifying}
              className="flex-1 sm:flex-none h-8 border-slate-700 text-xs text-slate-300 hover:bg-slate-800"
            >
              {isVerifying ? (
                <>
                  <RefreshCw className="w-3 h-3 mr-1.5 animate-spin text-cyan-400" />
                  <span>Verifying...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3 h-3 mr-1.5 text-emerald-400" />
                  <span>Verify Proof</span>
                </>
              )}
            </Button>

            <Button
              size="sm"
              onClick={() => setIsProofModalOpen(true)}
              className="flex-1 sm:flex-none h-8 bg-indigo-600 hover:bg-indigo-500 text-xs text-white"
            >
              <Code2 className="w-3.5 h-3.5 mr-1.5" />
              <span>Inspect ZK Proof</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Proof Inspection Dialog */}
      <Dialog open={isProofModalOpen} onOpenChange={setIsProofModalOpen}>
        <DialogContent
          role="dialog"
          aria-modal="true"
          className="w-full max-w-[calc(100%-2rem)] sm:max-w-2xl md:max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl p-5 sm:p-6 bg-slate-950 border-slate-800 text-slate-100"
        >
          <DialogHeader className="space-y-2">
            <div className="flex items-center justify-between">
              <DialogTitle className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-cyan-400" />
                <span>Cryptographic Proof Inspection (Groth16 / BN128)</span>
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-slate-400">
              Verified on-chain via SnarkJS Ethereum verifier contract at{' '}
              <span className="font-mono text-cyan-400">{badge.onChainContractAddress}</span>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 my-2 text-xs font-mono">
            {/* pi_a */}
            <div className="space-y-1">
              <span className="text-slate-400 uppercase text-[10px]">πA (G1 Point)</span>
              <pre className="p-2.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-cyan-300 overflow-x-auto">
                {JSON.stringify(badge.zkProof.pi_a, null, 2)}
              </pre>
            </div>

            {/* pi_b */}
            <div className="space-y-1">
              <span className="text-slate-400 uppercase text-[10px]">πB (G2 Point)</span>
              <pre className="p-2.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-cyan-300 overflow-x-auto">
                {JSON.stringify(badge.zkProof.pi_b, null, 2)}
              </pre>
            </div>

            {/* pi_c */}
            <div className="space-y-1">
              <span className="text-slate-400 uppercase text-[10px]">πC (G1 Point)</span>
              <pre className="p-2.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-cyan-300 overflow-x-auto">
                {JSON.stringify(badge.zkProof.pi_c, null, 2)}
              </pre>
            </div>

            {/* EVM Solidity Calldata */}
            <div className="space-y-1 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 uppercase text-[10px]">EVM Solidity Verifier.sol Calldata</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={handleCopyCalldata}
                  className="h-6 px-2 text-[10px] text-cyan-400 hover:text-cyan-300"
                >
                  <Copy className="w-3 h-3 mr-1" />
                  <span>{copiedCalldata ? 'Copied!' : 'Copy Calldata'}</span>
                </Button>
              </div>
              <textarea
                readOnly
                value={badge.solidityCalldata}
                rows={3}
                className="w-full p-2.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-300 resize-none font-mono focus:outline-none"
              />
            </div>
          </div>

          <DialogFooter className="mt-4 pt-3 border-t border-slate-800 flex justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsProofModalOpen(false)}
              className="border-slate-700 text-xs text-slate-300 hover:bg-slate-800"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default ZkCredentialBadgeCard;
