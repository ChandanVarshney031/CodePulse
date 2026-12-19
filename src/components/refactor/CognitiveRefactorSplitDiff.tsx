'use client';

import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
    AlertTriangle,
    ArrowRight,
    CheckCircle2,
    Code2,
    Gauge,
    Sparkles,
    Wand2,
} from 'lucide-react';
import type { CognitiveRefactorReport } from '@/types/cognitiveRefactor';

const SAMPLE_SMELLY_CODE = `export function evaluateOrderTier(user: any, items: any[]) {
  if (user !== null) {
    if (user.isActive === true) {
      if (user.tier === 'enterprise') {
        return 0.25;
      } else if (user.tier === 'pro') {
        return 0.15;
      } else if (user.tier === 'starter') {
        return 0.05;
      } else if (user.tier === 'enterprise') {
        return 0.25;
      }
      let total = 0;
      for (const item of items) {
        if (item.eligible && item.price > 0) {
          total += item.price;
        }
      }
      return total > 500 ? 0.1 : 0;
    }
  }
  return 0;
}`;

export interface CognitiveRefactorSplitDiffProps {
    initialSourceCode?: string;
    initialFilePath?: string;
}

export default function CognitiveRefactorSplitDiff({
    initialSourceCode = '',
    initialFilePath = '',
}: CognitiveRefactorSplitDiffProps = {}) {
    const [sourceCode, setSourceCode] = useState(initialSourceCode);
    const [filePath, setFilePath] = useState(initialFilePath);
    const isSampleDemo = sourceCode === SAMPLE_SMELLY_CODE;

    const refactorMutation = useMutation({
        mutationFn: async () => {
            const res = await fetch('/api/refactor/cognitive', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sourceCode, filePath }),
            });
            if (!res.ok) throw new Error(`Refactor API error (${res.status})`);
            return res.json() as Promise<CognitiveRefactorReport>;
        },
    });

    const report = refactorMutation.data;

    return (
        <div className="space-y-5 rounded-xl border border-slate-800 bg-slate-950 p-5 text-slate-100">
            {/* Header & Action Trigger */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div className="flex items-center gap-2.5">
                    <Wand2 className="h-5 w-5 text-cyan-400" />
                    <div>
                        <h2 className="text-sm font-semibold text-slate-100">
                            Tree-Sitter AST Cognitive Complexity Reduction Engine
                        </h2>
                        <p className="text-xs text-slate-400">
                            Automated Arrow anti-pattern flattening, strategy extraction, functional pipelines & benchmarks
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    disabled={refactorMutation.isPending || !sourceCode.trim()}
                    onClick={() => refactorMutation.mutate()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                    <Sparkles className="h-3.5 w-3.5" />
                    {refactorMutation.isPending ? 'Analyzing AST & Refactoring...' : 'Reduce Cognitive Complexity'}
                </button>
            </div>

            {/* Input Buffer */}
            <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-mono">
                        <Code2 className="h-3.5 w-3.5 text-cyan-400" />
                        <input
                            type="text"
                            placeholder="e.g. src/services/orderPricing.ts"
                            value={filePath}
                            onChange={(e) => setFilePath(e.target.value)}
                            className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-slate-200 focus:border-cyan-500 focus:outline-none"
                        />
                        {isSampleDemo && (
                            <span className="rounded bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 text-[10px] text-amber-300">
                                Sample Demo
                            </span>
                        )}
                    </span>
                    <button
                        type="button"
                        onClick={() => {
                            setSourceCode(SAMPLE_SMELLY_CODE);
                            if (!filePath) setFilePath('src/services/orderPricing.ts');
                        }}
                        className="text-cyan-400 hover:underline"
                    >
                        Load Smelly Sample
                    </button>
                </div>

                <textarea
                    rows={9}
                    value={sourceCode}
                    onChange={(e) => setSourceCode(e.target.value)}
                    placeholder="Paste TypeScript/JavaScript source code here or click 'Load Smelly Sample' to preview AST refactoring..."
                    spellCheck={false}
                    className="w-full rounded-xl border border-slate-800 bg-[#060a12] p-3 font-mono text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                />
            </div>

            {refactorMutation.isError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-300">
                    {(refactorMutation.error as Error).message}
                </div>
            )}

            {report && (
                <>
                    {/* Cognitive Complexity Score Reduction & Performance Benchmark Strip */}
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
                        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-3.5">
                            <div className="text-slate-400">Cognitive Complexity Score</div>
                            <div className="mt-1 flex items-center gap-2 font-mono text-lg font-bold">
                                <span className="text-rose-400">{report.beforeComplexity}</span>
                                <ArrowRight className="h-4 w-4 text-slate-500" />
                                <span className="text-emerald-400">{report.afterComplexity}</span>
                                <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-xs text-emerald-300">
                                    -{report.reductionPct}%
                                </span>
                            </div>
                        </div>

                        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                            <div className="flex items-center gap-1.5 text-slate-400">
                                <Gauge className="h-3.5 w-3.5 text-cyan-400" />
                                <span>Micro-Benchmark ({report.benchmark.iterations} runs)</span>
                            </div>
                            <div className="mt-1 font-mono text-sm font-semibold text-slate-100">
                                {report.benchmark.beforeMeanMs}ms → {report.benchmark.afterMeanMs}ms
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-cyan-300">
                                P95: {report.benchmark.beforeP95Ms}ms → {report.benchmark.afterP95Ms}ms (
                                {report.benchmark.throughputDeltaPct >= 0
                                    ? `+${report.benchmark.throughputDeltaPct}% faster`
                                    : `${report.benchmark.throughputDeltaPct}%`}
                                )
                            </div>
                        </div>

                        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                            <div className="text-slate-400">Decision Branches & Smells</div>
                            <div className="mt-1 font-mono text-sm font-semibold text-slate-100">
                                Branches: {report.benchmark.branchesEvaluatedBefore} →{' '}
                                {report.benchmark.branchesEvaluatedAfter}
                            </div>
                            <div className="mt-0.5 text-[11px] text-amber-300">
                                {report.smellsDetected.length} smell(s) remediated
                            </div>
                        </div>
                    </div>

                    {/* Detected Code Smells & Applied AST Transforms */}
                    {report.smellsDetected.length > 0 && (
                        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 text-xs">
                            {report.smellsDetected.map((smell) => (
                                <div
                                    key={smell.id}
                                    className="rounded-lg border border-slate-800 bg-slate-900/80 p-3"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                                            <AlertTriangle className="h-3.5 w-3.5" />
                                            {smell.title}
                                        </span>
                                        <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                                            {smell.appliedTransform.replace(/_/g, ' ')}
                                        </span>
                                    </div>
                                    <p className="mt-1 text-[11px] text-slate-300">{smell.description}</p>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Interactive Side-by-Side Split Diff Viewer */}
                    <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#05080f]">
                        <div className="grid grid-cols-2 border-b border-slate-800 bg-slate-900/80 px-3 py-2 text-[11px] font-semibold">
                            <span className="text-rose-300">
                                BEFORE (Cognitive Complexity: {report.beforeComplexity})
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-emerald-300">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                AFTER (Cognitive Complexity: {report.afterComplexity})
                            </span>
                        </div>

                        <div className="max-h-96 overflow-auto font-mono text-[11px]">
                            {report.splitDiffRows.map((row) => (
                                <div
                                    key={row.rowNumber}
                                    className="grid grid-cols-2 border-b border-slate-900/80"
                                >
                                    {/* Left (Before) */}
                                    <div
                                        className={`flex gap-2 px-2.5 py-0.5 ${row.changeType === 'removed' || row.changeType === 'modified'
                                                ? 'bg-rose-950/35 text-rose-200'
                                                : 'text-slate-400'
                                            }`}
                                    >
                                        <span className="w-6 shrink-0 select-none text-right text-slate-600">
                                            {row.beforeLineNumber ?? ''}
                                        </span>
                                        <pre className="whitespace-pre-wrap break-all">{row.beforeText}</pre>
                                    </div>

                                    {/* Right (After) */}
                                    <div
                                        className={`flex gap-2 border-l border-slate-800/80 px-2.5 py-0.5 ${row.changeType === 'added' || row.changeType === 'modified'
                                                ? 'bg-emerald-950/35 text-emerald-200'
                                                : 'text-slate-200'
                                            }`}
                                    >
                                        <span className="w-6 shrink-0 select-none text-right text-slate-600">
                                            {row.afterLineNumber ?? ''}
                                        </span>
                                        <pre className="whitespace-pre-wrap break-all">{row.afterText}</pre>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}