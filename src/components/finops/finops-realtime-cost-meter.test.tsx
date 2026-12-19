import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { FinOpsRealtimeCostMeter } from './finops-realtime-cost-meter';
import { apiClient } from '@/lib/api-client';

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

describe('FinOpsRealtimeCostMeter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches live meter and forecast data from FinOps backend APIs', async () => {
    vi.mocked(apiClient.get)
      .mockResolvedValueOnce({
        data: {
          meter: {
            tenantId: 'tenant-1',
            orgId: 'org-1',
            totalCostMicrocents: '1250000000',
            totalCostUsd: 12.5,
            categoryBreakdownUsd: {
              CPU_EBPF: 5,
              MEMORY_EBPF: 2,
              DISK_IO_EBPF: 1,
              REDIS_MEMORY: 1.5,
              LLM_TOKENS: 3,
            },
            cpuCoreSeconds: 100,
            memoryPeakMb: 128,
            diskIoTotalMb: 64,
            redisMemoryMb: 32,
            llmTotalTokens: 15000,
            eventCount: 42,
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          forecast: {
            orgId: 'org-1',
            currentSpendUsd: 12.5,
            monthlyBudgetUsd: 100,
            burnRatePerDayUsd: 1.25,
            projectedMonthEndSpendUsd: 37.5,
            budgetUtilizationPct: 12.5,
            projectedUtilizationPct: 37.5,
            effectiveTier: 'NORMAL',
            activeMitigations: [],
            loadSheddingActive: false,
            rateLimitingActive: false,
          },
        },
      });

    render(<FinOpsRealtimeCostMeter tenantId="tenant-1" orgId="org-1" />);

    await waitFor(() => {
      expect(screen.getByText('$12.50')).toBeInTheDocument();
    });
    expect(screen.queryByText('$412.50')).not.toBeInTheDocument();
    expect(apiClient.get).toHaveBeenCalledWith('/finops/tenants/tenant-1/meter');
    expect(apiClient.get).toHaveBeenCalledWith('/finops/orgs/org-1/forecast');
  });

  it('displays an alert when FinOps API requests fail', async () => {
    vi.mocked(apiClient.get).mockRejectedValueOnce(new Error('FinOps service unavailable'));

    render(<FinOpsRealtimeCostMeter tenantId="tenant-1" orgId="org-1" />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('FinOps service unavailable');
    });
  });
});
