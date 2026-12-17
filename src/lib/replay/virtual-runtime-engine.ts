/**
 * Client-Side Deterministic Virtual Runtime Engine
 *
 * Re-hydrates Monaco/CodeMirror editor buffers byte-for-byte at arbitrary
 * playback speeds (0.25x to 10x) with sub-16ms keyframe-accelerated seeking.
 */

import {
  BattleReplayTimeline,
  ReplayTimelineEvent,
  CrdtTransformEvent,
  ReplayTestExecutionEvent,
} from './deterministic-protobuf-serializer';

export type PlaybackSpeed = 0.25 | 0.5 | 1.0 | 1.5 | 2.0 | 4.0 | 10.0;

export interface VirtualPlayerState {
  playerId: string;
  code: string;
  cursorOffset: number;
  testsPassed: number;
  totalTests: number;
  lastTestResult?: ReplayTestExecutionEvent;
  isSpeaking: boolean;
  waveformEnergy: number;
  recentKeystroke?: string;
}

export interface VirtualRuntimeSnapshot {
  currentTimestampMs: number;
  durationMs: number;
  progressPercent: number;
  isPlaying: boolean;
  speed: PlaybackSpeed;
  challenger: VirtualPlayerState;
  opponent: VirtualPlayerState;
  activeEventsInFrame: ReplayTimelineEvent[];
}

export interface SandboxForkSnapshot {
  forkId: string;
  forkedAtTimestampMs: number;
  targetPlayerId: string;
  code: string;
  cursorOffset: number;
  testSuite: Array<{ id: string; name: string; input: string; expectedOutput: string }>;
  initialTestsPassed: number;
  totalTests: number;
}

interface KeyframeCheckpoint {
  timestampMs: number;
  eventIndex: number;
  challengerCode: string;
  opponentCode: string;
  challengerTestsPassed: number;
  opponentTestsPassed: number;
}

export class DeterministicVirtualRuntime {
  private timeline: BattleReplayTimeline;
  private currentTimestampMs = 0;
  private isPlaying = false;
  private speed: PlaybackSpeed = 1.0;

  // Active reconstructed states
  private challengerState: VirtualPlayerState;
  private opponentState: VirtualPlayerState;

  // Keyframes indexed every 5 seconds for sub-16ms seeking
  private readonly keyframes: KeyframeCheckpoint[] = [];
  private nextEventIndex = 0;

  private rafHandle: number | null = null;
  private lastRafWallTime: number | null = null;

  private subscribers = new Set<(snapshot: VirtualRuntimeSnapshot) => void>();

  constructor(timeline: BattleReplayTimeline) {
    this.timeline = timeline;

    const initCode = timeline.initialCode || {};
    this.challengerState = {
      playerId: timeline.challengerId,
      code: initCode[timeline.challengerId] || '// Initial challenge code\n',
      cursorOffset: 0,
      testsPassed: 0,
      totalTests: timeline.testSuite.length || 5,
      isSpeaking: false,
      waveformEnergy: 0,
    };

    this.opponentState = {
      playerId: timeline.opponentId,
      code: initCode[timeline.opponentId] || '// Initial challenge code\n',
      cursorOffset: 0,
      testsPassed: 0,
      totalTests: timeline.testSuite.length || 5,
      isSpeaking: false,
      waveformEnergy: 0,
    };

    this.precomputeKeyframes();
  }

  /**
   * Precomputes 5-second keyframe checkpoints across the timeline
   */
  private precomputeKeyframes(checkpointIntervalMs = 5000): void {
    let cCode = this.challengerState.code;
    let oCode = this.opponentState.code;
    let cPassed = 0;
    let oPassed = 0;

    let nextCheckpoint = 0;
    const events = this.timeline.events;

    this.keyframes.push({
      timestampMs: 0,
      eventIndex: 0,
      challengerCode: cCode,
      opponentCode: oCode,
      challengerTestsPassed: 0,
      opponentTestsPassed: 0,
    });

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];

      // Apply delta
      if (ev.crdt) {
        if (ev.crdt.playerId === this.timeline.challengerId) {
          cCode = this.applyCrdtDelta(cCode, ev.crdt);
        } else {
          oCode = this.applyCrdtDelta(oCode, ev.crdt);
        }
      }

      if (ev.testExecution?.passed) {
        if (ev.testExecution.playerId === this.timeline.challengerId) cPassed++;
        else oPassed++;
      }

      if (ev.timestampMs >= nextCheckpoint + checkpointIntervalMs) {
        nextCheckpoint = ev.timestampMs;
        this.keyframes.push({
          timestampMs: ev.timestampMs,
          eventIndex: i + 1,
          challengerCode: cCode,
          opponentCode: oCode,
          challengerTestsPassed: cPassed,
          opponentTestsPassed: oPassed,
        });
      }
    }
  }

  /**
   * Applies operational transformation character deltas byte-for-byte
   */
  private applyCrdtDelta(code: string, crdt: CrdtTransformEvent): string {
    const idx = Math.min(Math.max(0, crdt.index), code.length);

    if (crdt.type === 'insert') {
      const insertStr = crdt.char || '';
      return code.slice(0, idx) + insertStr + code.slice(idx);
    } else if (crdt.type === 'delete') {
      const len = crdt.length || 1;
      return code.slice(0, idx) + code.slice(idx + len);
    } else if (crdt.type === 'replace') {
      return crdt.char || '';
    }

    return code;
  }

  public play(): void {
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.lastRafWallTime = performance.now();
    this.tick();
  }

  public pause(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this.rafHandle !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
    this.notifySubscribers();
  }

  public setSpeed(speed: PlaybackSpeed): void {
    this.speed = speed;
    this.notifySubscribers();
  }

  /**
   * Seeks to exact millisecond in <16ms using keyframe indexing
   */
  public seek(targetTimestampMs: number): void {
    const clampedMs = Math.min(Math.max(0, targetTimestampMs), this.timeline.durationMs);
    this.currentTimestampMs = clampedMs;

    // Find nearest preceding keyframe
    let bestKeyframe = this.keyframes[0];
    for (let k = 0; k < this.keyframes.length; k++) {
      if (this.keyframes[k].timestampMs <= clampedMs) {
        bestKeyframe = this.keyframes[k];
      } else {
        break;
      }
    }

    // Restore state from keyframe
    this.challengerState.code = bestKeyframe.challengerCode;
    this.opponentState.code = bestKeyframe.opponentCode;
    this.challengerState.testsPassed = bestKeyframe.challengerTestsPassed;
    this.opponentState.testsPassed = bestKeyframe.opponentTestsPassed;
    this.nextEventIndex = bestKeyframe.eventIndex;

    // Fast-forward deltas from keyframe to target millisecond
    while (
      this.nextEventIndex < this.timeline.events.length &&
      this.timeline.events[this.nextEventIndex].timestampMs <= clampedMs
    ) {
      this.processEvent(this.timeline.events[this.nextEventIndex]);
      this.nextEventIndex++;
    }

    this.notifySubscribers();
  }

  private processEvent(ev: ReplayTimelineEvent): void {
    if (ev.crdt) {
      const isChallenger = ev.crdt.playerId === this.timeline.challengerId;
      const targetState = isChallenger ? this.challengerState : this.opponentState;
      targetState.code = this.applyCrdtDelta(targetState.code, ev.crdt);
      targetState.cursorOffset = ev.crdt.index;
    }

    if (ev.keystroke) {
      const isChallenger = ev.keystroke.playerId === this.timeline.challengerId;
      const targetState = isChallenger ? this.challengerState : this.opponentState;
      targetState.recentKeystroke = ev.keystroke.key;
      targetState.cursorOffset = ev.keystroke.cursorOffset;
    }

    if (ev.testExecution) {
      const isChallenger = ev.testExecution.playerId === this.timeline.challengerId;
      const targetState = isChallenger ? this.challengerState : this.opponentState;
      targetState.lastTestResult = ev.testExecution;
      if (ev.testExecution.passed) {
        targetState.testsPassed = Math.min(targetState.totalTests, targetState.testsPassed + 1);
      }
    }

    if (ev.voiceMarker) {
      const isChallenger = ev.voiceMarker.speakerId === this.timeline.challengerId;
      const targetState = isChallenger ? this.challengerState : this.opponentState;
      targetState.isSpeaking = ev.voiceMarker.isSpeaking;
      targetState.waveformEnergy = ev.voiceMarker.waveformEnergy;
    }
  }

  private tick = (): void => {
    if (!this.isPlaying) return;

    const now = performance.now();
    const deltaWallMs = this.lastRafWallTime ? now - this.lastRafWallTime : 16.6;
    this.lastRafWallTime = now;

    const advancedReplayMs = deltaWallMs * this.speed;
    const newTimestamp = this.currentTimestampMs + advancedReplayMs;

    if (newTimestamp >= this.timeline.durationMs) {
      this.seek(this.timeline.durationMs);
      this.pause();
      return;
    }

    this.currentTimestampMs = newTimestamp;

    // Process all events up to current timestamp
    while (
      this.nextEventIndex < this.timeline.events.length &&
      this.timeline.events[this.nextEventIndex].timestampMs <= newTimestamp
    ) {
      this.processEvent(this.timeline.events[this.nextEventIndex]);
      this.nextEventIndex++;
    }

    this.notifySubscribers();

    if (typeof requestAnimationFrame !== 'undefined') {
      this.rafHandle = requestAnimationFrame(this.tick);
    }
  };

  /**
   * Forks the exact sandbox state of a player at the current millisecond
   * into an isolated editable scratchpad
   */
  public forkSandbox(targetPlayerId: string): SandboxForkSnapshot {
    const isChallenger = targetPlayerId === this.timeline.challengerId;
    const state = isChallenger ? this.challengerState : this.opponentState;

    return {
      forkId: `fork-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      forkedAtTimestampMs: Math.round(this.currentTimestampMs),
      targetPlayerId,
      code: state.code,
      cursorOffset: state.cursorOffset,
      testSuite: [...this.timeline.testSuite],
      initialTestsPassed: state.testsPassed,
      totalTests: state.totalTests,
    };
  }

  public subscribe(callback: (snapshot: VirtualRuntimeSnapshot) => void): () => void {
    this.subscribers.add(callback);
    callback(this.getSnapshot());
    return () => this.subscribers.delete(callback);
  }

  private notifySubscribers(): void {
    const snap = this.getSnapshot();
    for (const sub of this.subscribers) {
      sub(snap);
    }
  }

  public getSnapshot(): VirtualRuntimeSnapshot {
    const duration = Math.max(1, this.timeline.durationMs);
    const progress = Number(((this.currentTimestampMs / duration) * 100).toFixed(2));

    return {
      currentTimestampMs: Math.round(this.currentTimestampMs),
      durationMs: this.timeline.durationMs,
      progressPercent: progress,
      isPlaying: this.isPlaying,
      speed: this.speed,
      challenger: { ...this.challengerState },
      opponent: { ...this.opponentState },
      activeEventsInFrame: [],
    };
  }
}
