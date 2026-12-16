import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ROLES_KEY, RolesGuard, UserRole } from '../../common/guards/roles.guard';
import { AnycastIngressGatewayController } from './anycast-ingress-gateway/anycast-ingress-gateway.controller';
import { BbrCongestionControllerController } from './bbr-congestion-controller/bbr-congestion-controller.controller';
import { CasterStudioMultiplexerController } from './caster-studio-multiplexer/caster-studio-multiplexer.controller';
import { DeadSocketHarvesterController } from './dead-socket-harvester/dead-socket-harvester.controller';
import { DeltaCompressionScrubberController } from './delta-compression-scrubber/delta-compression-scrubber.controller';
import { PacketDeduplicationLayerController } from './packet-deduplication-layer/packet-deduplication-layer.controller';
import { ProtobufKeystrokeStreamerController } from './protobuf-keystroke-streamer/protobuf-keystroke-streamer.controller';
import { RollbackNetcodeEngineController } from './rollback-netcode-engine/rollback-netcode-engine.controller';
import { ShardedPubSubBackplaneController } from './sharded-pubsub-backplane/sharded-pubsub-backplane.controller';
import { SpatialAudioEngineController } from './spatial-audio-engine/spatial-audio-engine.controller';
import { SpectatorChatFilterController } from './spectator-chat-filter/spectator-chat-filter.controller';
import { SpectatorHypeAggregatorController } from './spectator-hype-aggregator/spectator-hype-aggregator.controller';
import { ThreatAwareRateLimiterController } from './threat-aware-rate-limiter/threat-aware-rate-limiter.controller';
import { TurnServerPoolAllocatorController } from './turn-server-pool-allocator/turn-server-pool-allocator.controller';
import { WebRtcSfuMeshController } from './webrtc-sfu-mesh/webrtc-sfu-mesh.controller';
import { WebSocketBackpressureMonitorController } from './websocket-backpressure-monitor/websocket-backpressure-monitor.controller';
import { WebSocketDrainageManagerController } from './websocket-drainage-manager/websocket-drainage-manager.controller';
import { WebSocketMigrationOrchestratorController } from './websocket-migration-orchestrator/websocket-migration-orchestrator.controller';
import { WebTransportQuicRelayController } from './webtransport-quic-relay/webtransport-quic-relay.controller';
import { ZeroCopySerializerController } from './zero-copy-serializer/zero-copy-serializer.controller';

describe('Network, RTC & WebSocket Controllers Routing & Guards (#8014)', () => {
  it.each([
    [AnycastIngressGatewayController, 'network/anycast-ingress-gateway'],
    [BbrCongestionControllerController, 'network/bbr-congestion-controller'],
    [CasterStudioMultiplexerController, 'network/caster-studio-multiplexer'],
    [DeadSocketHarvesterController, 'network/dead-socket-harvester'],
    [DeltaCompressionScrubberController, 'network/delta-compression-scrubber'],
    [PacketDeduplicationLayerController, 'network/packet-deduplication-layer'],
    [
      ProtobufKeystrokeStreamerController,
      'network/protobuf-keystroke-streamer',
    ],
    [RollbackNetcodeEngineController, 'network/rollback-netcode-engine'],
    [ShardedPubSubBackplaneController, 'network/sharded-pubsub-backplane'],
    [SpatialAudioEngineController, 'network/spatial-audio-engine'],
    [SpectatorChatFilterController, 'network/spectator-chat-filter'],
    [SpectatorHypeAggregatorController, 'network/spectator-hype-aggregator'],
    [ThreatAwareRateLimiterController, 'network/threat-aware-rate-limiter'],
    [TurnServerPoolAllocatorController, 'network/turn-server-pool-allocator'],
    [WebRtcSfuMeshController, 'network/webrtc-sfu-mesh'],
    [
      WebSocketBackpressureMonitorController,
      'network/websocket-backpressure-monitor',
    ],
    [
      WebSocketDrainageManagerController,
      'network/websocket-drainage-manager',
    ],
    [
      WebSocketMigrationOrchestratorController,
      'network/websocket-migration-orchestrator',
    ],
    [WebTransportQuicRelayController, 'network/webtransport-quic-relay'],
    [ZeroCopySerializerController, 'network/zero-copy-serializer'],
  ])(
    '%p mounts under %s without duplicate api/v1 prefix and enforces ADMIN JwtAuthGuard + RolesGuard',
    (ControllerClass, expectedPath) => {
      const path: unknown = Reflect.getMetadata(PATH_METADATA, ControllerClass);
      expect(path).toBe(expectedPath);
      const guards: unknown = Reflect.getMetadata(
        GUARDS_METADATA,
        ControllerClass,
      );
      expect(guards).toEqual(
        expect.arrayContaining([JwtAuthGuard, RolesGuard]),
      );
      const roles: unknown = Reflect.getMetadata(ROLES_KEY, ControllerClass);
      expect(roles).toEqual(
        expect.arrayContaining([UserRole.ADMIN, UserRole.SUPER_ADMIN]),
      );
    },
  );
});
