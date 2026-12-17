import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

class CdcRouterTester {
  constructor(walListener, redisStreams) {
    this.walListener = walListener;
    this.redisStreams = redisStreams;
    this.targetStreams = new Set();
    this.totalRouted = 0;
    this.failedCount = 0;
    this.lastLatency = 0;
    this.latencySamples = [];
    this.sub10msCount = 0;
    this.unsubscribeListener = undefined;
  }

  onModuleInit() {
    if (this.unsubscribeListener) {
      this.unsubscribeListener();
      this.unsubscribeListener = undefined;
    }
    this.unsubscribeListener = this.walListener.subscribe(async (change) => {
      await this.routeWalChange(change);
    });
  }

  onModuleDestroy() {
    if (this.unsubscribeListener) {
      this.unsubscribeListener();
      this.unsubscribeListener = undefined;
    }
  }

  async routeWalChange(change) {
    const routeStart = performance.now();
    const streamKey = `stream:cdc:${change.table.toLowerCase()}`;
    const event = {
      eventId: `${change.lsn}-${change.xid}`,
      deliveryLatencyMs: 0,
      aggregateType: change.table,
    };

    let publishSucceeded = false;
    try {
      await this.redisStreams.xadd(streamKey, event);
      publishSucceeded = true;
    } catch {
      this.failedCount++;
    }

    const deliveryLatency = Math.round((performance.now() - routeStart) * 100) / 100;
    event.deliveryLatencyMs = deliveryLatency;

    if (publishSucceeded) {
      this.targetStreams.add(streamKey);
      this.totalRouted++;
      this.lastLatency = deliveryLatency;
      this.latencySamples.push(deliveryLatency);
      if (deliveryLatency < 10.0) this.sub10msCount++;
    }
    return event;
  }

  getTelemetry() {
    const totalAttempts = this.totalRouted + this.failedCount;
    const slaMetPct = totalAttempts > 0 ? (this.sub10msCount / totalAttempts) * 100 : 100;
    return {
      totalEventsRouted: this.totalRouted,
      failedEventsCount: this.failedCount,
      activeTargetStreams: Array.from(this.targetStreams),
      lastDeliveryLatencyMs: this.lastLatency,
      sub10msSlaMetPercentage: Math.round(slaMetPct * 10) / 10,
    };
  }
}

describe('CdcEventRouterService Latency, Failure Telemetry & Listeners (Issue #8162)', () => {
  it('measures latency after xadd and excludes failed xadd from totalEventsRouted and SLA', async () => {
    const subscribers = new Set();
    const wal = {
      subscribe: (cb) => {
        subscribers.add(cb);
        return () => subscribers.delete(cb);
      },
      emit: async (change) => {
        for (const cb of subscribers) await cb(change);
      },
    };

    let xaddCalls = 0;
    let mode = 'slow';
    const redis = {
      xadd: async () => {
        xaddCalls++;
        if (mode === 'slow') {
          await new Promise((r) => setTimeout(r, 20));
          return '1-0';
        }
        if (mode === 'fail') {
          throw new Error('Redis down');
        }
        return '2-0';
      },
    };

    const router = new CdcRouterTester(wal, redis);
    router.onModuleInit();
    router.onModuleInit(); // duplicate init must not double-subscribe

    await wal.emit({ lsn: '0/1', xid: 1, table: 'Battle' });
    assert.equal(xaddCalls, 1);
    const t1 = router.getTelemetry();
    assert.equal(t1.totalEventsRouted, 1);
    assert.ok(t1.lastDeliveryLatencyMs >= 15);
    assert.equal(t1.sub10msSlaMetPercentage, 0);

    mode = 'fail';
    await wal.emit({ lsn: '0/2', xid: 2, table: 'FailedTable' });
    const t2 = router.getTelemetry();
    assert.equal(t2.totalEventsRouted, 1);
    assert.equal(t2.failedEventsCount, 1);
    assert.equal(t2.activeTargetStreams.includes('stream:cdc:failedtable'), false);

    router.onModuleDestroy();
  });
});
