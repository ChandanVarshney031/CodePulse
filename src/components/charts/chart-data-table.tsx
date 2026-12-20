'use client';

import { useId, useState } from 'react';
import { ChevronDown, ChevronUp, Table2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export type SeriesPatternKind =
  | 'solid'
  | 'dashed'
  | 'dotted'
  | 'dashdot'
  | 'striped';

export interface ChartSeriesPatternBadge {
  color?: string;
  pattern?: SeriesPatternKind;
  symbol?: string;
  label?: string;
}

export interface ChartDataColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
}

export interface ChartDataRow {
  id: string;
  cells: Record<string, string | number>;
  badge?: ChartSeriesPatternBadge;
}

interface ChartDataDisclosureProps {
  title: string;
  summary: string;
  columns: ChartDataColumn[];
  rows: ChartDataRow[];
  emptyMessage?: string;
  className?: string;
  open?: boolean;
  onOpenChange?: (nextOpen: boolean) => void;
  compact?: boolean;
}

function patternStyle(pattern: SeriesPatternKind | undefined, color: string) {
  if (pattern === 'dashed') {
    return {
      borderBottom: `2px dashed ${color}`,
      backgroundColor: 'transparent',
    };
  }
  if (pattern === 'dotted') {
    return {
      borderBottom: `2px dotted ${color}`,
      backgroundColor: 'transparent',
    };
  }
  if (pattern === 'dashdot') {
    return {
      borderBottom: `2px double ${color}`,
      backgroundColor: 'transparent',
    };
  }
  if (pattern === 'striped') {
    return {
      backgroundColor: color,
      backgroundImage:
        'repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(0,0,0,0.45) 2px, rgba(0,0,0,0.45) 4px)',
    };
  }
  return { backgroundColor: color };
}

/**
 * Shared accessible summary + keyboard-accessible "Show data table" toggle
 * with polite live-region announcements for assistive technology.
 */
export function ChartDataDisclosure({
  title,
  summary,
  columns,
  rows,
  emptyMessage = 'No data recorded for this chart.',
  className,
  open: controlledOpen,
  onOpenChange,
  compact = false,
}: ChartDataDisclosureProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const regionId = useId();

  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : internalOpen;

  const handleToggle = () => {
    const next = !isOpen;
    if (!isControlled) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
    setAnnouncement(
      next
        ? `${title} data table shown, ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}.`
        : `${title} data table hidden.`,
    );
  };

  return (
    <div
      className={cn(
        'border-t border-white/[0.06] pt-3 space-y-2.5',
        compact && 'pt-2 space-y-2',
        className,
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className="text-xs text-slate-400 leading-relaxed">{summary}</p>
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={isOpen}
          aria-controls={regionId}
          aria-label={`${isOpen ? 'Hide' : 'Show'} data table for ${title}`}
          className="inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 transition-colors cursor-pointer"
        >
          <Table2 className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
          <span>{isOpen ? 'Hide data table' : 'Show data table'}</span>
          {isOpen ? (
            <ChevronUp className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Screen-reader live announcement of toggle state */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      {isOpen && (
        <div
          id={regionId}
          className="overflow-x-auto rounded-xl border border-white/10 bg-black/30"
        >
          <table className="w-full text-left text-xs text-slate-200">
            <caption className="sr-only">{title} data table</caption>
            <thead className="border-b border-white/10 bg-white/[0.03] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    scope="col"
                    className={cn(
                      'py-2 px-3',
                      col.align === 'right' && 'text-right',
                    )}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="py-3 px-3 text-center text-slate-400 italic"
                  >
                    {emptyMessage}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="hover:bg-white/[0.02]">
                    {columns.map((col, colIdx) => {
                      const val = row.cells[col.key] ?? '';
                      const CellTag = colIdx === 0 ? 'th' : 'td';
                      return (
                        <CellTag
                          key={col.key}
                          {...(colIdx === 0 ? { scope: 'row' as const } : {})}
                          className={cn(
                            'py-2 px-3 font-medium',
                            colIdx === 0 && 'text-white font-semibold',
                            col.align === 'right' && 'text-right tabular-nums',
                          )}
                        >
                          {colIdx === 0 && row.badge ? (
                            <span className="inline-flex items-center gap-2">
                              <span
                                className="inline-flex items-center justify-center w-4 h-2.5 rounded-sm shrink-0"
                                style={patternStyle(
                                  row.badge.pattern,
                                  row.badge.color ?? '#38bdf8',
                                )}
                                aria-hidden="true"
                              />
                              {row.badge.symbol && (
                                <span
                                  className="text-[10px] font-mono text-slate-400"
                                  aria-hidden="true"
                                >
                                  {row.badge.symbol}
                                </span>
                              )}
                              <span>{val}</span>
                            </span>
                          ) : (
                            val
                          )}
                        </CellTag>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
