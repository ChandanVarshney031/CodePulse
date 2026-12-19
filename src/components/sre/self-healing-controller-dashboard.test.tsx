import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { SelfHealingControllerDashboard } from './self-healing-controller-dashboard';
import { apiClient } from '@/lib/api-client';
import { PriorityTier } from '@/lib/sre/self-healing-types';

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('SelfHealingControllerDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches live SRE telemetry, autoscaler, load-shedding, and chaos endpoints on mount', async () => {
    vi.mocked(apiClient.get)
      .mockResolvedValueOnce({
        data: {
          currentQueueDepth: 88,
          currentEventLoopLagMs: 3.1,
          currentP99LatencyMs: 19,
          queueVelocityItemsPerSec: 1.2,
          predictedQueueDepth3m: 140,
          predictedEventLoopLag3m: 5,
          predictedP99Latency3m: 28,
          predictedQueueDepth5m: 190,
          predictedEventLoopLag5m: 7,
          predictedP99Latency5m: 34,
          isSaturationImminent: false,
          timeToSaturationSeconds: null,
          saturationTrigger: 'NONE',
          confidenceScorePct: 95,
          generatedAt: '2026-12-17T10:00:00.000Z',
        },
      })
      .mockResolvedValueOnce({
        data: {
          deployments: [
            {
              deploymentName: 'live-worker-pool',
              currentReplicas: 4,
              desiredReplicas: 4,
              minReplicas: 2,
              maxReplicas: 16,
              targetQueuePerReplica: 100,
              lastScaleTimestamp: 1700000000000,
              scaleReason: 'Steady state',
              isScalingUp: false,
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: {
          telemetry: {
            currentPressureLevel: 'NOMINAL',
            activeBattleSocketsProtected: 12,
            battleSocketPacketLossPct: 0,
            totalJobsEvaluated: 100,
            totalJobsAdmitted: 100,
            totalJobsThrottled: 0,
            totalJobsDropped: 0,
            tierBreakdown: {
              [PriorityTier.TIER_0_BATTLE_SOCKETS]: { admitted: 20, throttled: 0, dropped: 0 },
              [PriorityTier.TIER_1_USER_INTERACTIVE]: { admitted: 80, throttled: 0, dropped: 0 },
              [PriorityTier.TIER_2_BACKGROUND_EVAL]: { admitted: 0, throttled: 0, dropped: 0 },
              [PriorityTier.TIER_3_NON_CRITICAL]: { admitted: 0, throttled: 0, dropped: 0 },
            },
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          stats: {
            activeCanaries: 1,
            totalExperimentsRun: 5,
            totalDeadlocksPrevented: 0,
            canaryIsolationEvents: 0,
            averageDeadlockDetectionMs: 12,
            canaryPods: [],
          },
          recentIncidents: [],
        },
      });

    render(<SelfHealingControllerDashboard />);

    await waitFor(() => {
      expect(screen.getByText('live-worker-pool')).toBeInTheDocument();
    });
    expect(screen.queryByText('codepulse-worker-fleet')).not.toBeInTheDocument();
    expect(apiClient.get).toHaveBeenCalledWith('/sre/self-healing/telemetry');
    expect(apiClient.get).toHaveBeenCalledWith('/sre/self-healing/autoscaler');
    expect(apiClient.get).toHaveBeenCalledWith('/sre/self-healing/load-shedding');
    expect(apiClient.get).toHaveBeenCalledWith('/sre/self-healing/canary-chaos');
  });

  it('displays an alert when SRE controller API calls fail', async () => {
    vi.mocked(apiClient.get).mockRejectedValueOnce(new Error('SRE endpoint unreachable'));

    render(<SelfHealingControllerDashboard />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('SRE endpoint unreachable');
    });
  });
});
