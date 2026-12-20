import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { GATEWAY_OPTIONS } from '@nestjs/websockets/constants';
import { ExecutionContext, Logger } from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import * as jwt from 'jsonwebtoken';
import type { Socket } from 'socket.io';
import { WS_CORS_OPTIONS } from '../config/ws-cors';
import {
  WsJwtAuthGuard,
  WsRateLimitGuard,
  WsConnectionRateLimiter,
  authenticateWsHandshake,
  verifyWsAccessToken,
} from './ws-security';
import { NotificationsGateway } from '../../modules/notifications/notifications.gateway';
import { BattlesGateway } from '../../modules/battles/battles.gateway';
import { BattleRoomGateway } from '../../modules/battles/battle-room.gateway';
import { HypeStormGateway } from '../../modules/battles/hype-storm.gateway';
import { WebRtcSignalingGateway } from '../../modules/battles/webrtc-signaling.gateway';
import { CrdtRelayGateway } from '../../modules/battles/crdt-relay.gateway';
import { CrdtCollabGateway } from '../../modules/collab/crdt-collab.gateway';
import { CrdtCollabService } from '../../modules/collab/crdt-collab.service';
import { WhiteboardGateway } from '../../modules/collab/whiteboard.gateway';
import { WhiteboardService } from '../../modules/collab/whiteboard.service';
import { WarRoomGateway } from '../../modules/collab/war-room.gateway';
import { SignalingGateway } from '../../modules/collab/signaling.gateway';
import { CasterStudioGateway } from '../../modules/esports/caster-studio.gateway';
import { VadSignalingGateway } from '../../modules/audio/vad-signaling.gateway';
import { QuicRelayGateway } from '../../modules/networking/quic-relay.gateway';
import { VoiceAssistantGateway } from '../../modules/ai/voice-assistant.gateway';
import { VoiceCodeAssistantGateway } from '../../modules/ai/voice-code-assistant.gateway';
import {
  GraphqlFederationGatewayService,
  GraphqlSubscriptionsGateway,
} from '../../modules/graphql/federation-gateway';

const TEST_SECRET = 'dev-fallback-secret-codepulse-key-management-32b';

function signToken(payload: Record<string, unknown>, options?: jwt.SignOptions): string {
  return jwt.sign(payload, TEST_SECRET, options);
}

function createMockSocket(
  id: string,
  handshake: Record<string, unknown> = { auth: {}, headers: {}, query: {} },
) {
  const joinedRooms = new Set<string>();
  const toEmit = jest.fn();
  const sock: any = {
    id,
    handshake,
    data: {},
    rooms: joinedRooms,
    join: jest.fn((room: string) => {
      joinedRooms.add(room);
    }),
    leave: jest.fn((room: string) => {
      joinedRooms.delete(room);
    }),
    emit: jest.fn(),
    disconnect: jest.fn(),
    to: jest.fn().mockReturnValue({ emit: toEmit }),
    _toEmit: toEmit,
  };
  return sock as Socket & {
    emit: jest.Mock;
    disconnect: jest.Mock;
    join: jest.Mock;
    _toEmit: jest.Mock;
  };
}

describe('Realtime WebSocket Security: Auth, Room AuthZ & Flood Protection (#8663)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['NotificationsGateway', NotificationsGateway],
    ['BattlesGateway', BattlesGateway],
    ['BattleRoomGateway', BattleRoomGateway],
    ['HypeStormGateway', HypeStormGateway],
    ['WebRtcSignalingGateway', WebRtcSignalingGateway],
    ['CrdtRelayGateway', CrdtRelayGateway],
    ['CrdtCollabGateway', CrdtCollabGateway],
    ['WhiteboardGateway', WhiteboardGateway],
    ['WarRoomGateway', WarRoomGateway],
    ['SignalingGateway', SignalingGateway],
    ['CasterStudioGateway', CasterStudioGateway],
    ['VadSignalingGateway', VadSignalingGateway],
    ['QuicRelayGateway', QuicRelayGateway],
    ['VoiceAssistantGateway', VoiceAssistantGateway],
    ['VoiceCodeAssistantGateway', VoiceCodeAssistantGateway],
    ['GraphqlSubscriptionsGateway', GraphqlSubscriptionsGateway],
  ])(
    '%s enforces WsJwtAuthGuard, WsRateLimitGuard, and restricted WS_CORS_OPTIONS',
    (_name, GatewayClass) => {
      const guards = Reflect.getMetadata(GUARDS_METADATA, GatewayClass) as unknown[];
      expect(guards).toContain(WsJwtAuthGuard);
      expect(guards).toContain(WsRateLimitGuard);

      const options = Reflect.getMetadata(GATEWAY_OPTIONS, GatewayClass) as {
        cors?: typeof WS_CORS_OPTIONS;
      };
      expect(options?.cors).toBe(WS_CORS_OPTIONS);
      expect(options?.cors?.origin).not.toBe('*');
    },
  );

  describe('Handshake JWT Extraction & Guard Rejection', () => {
    it('accepts valid tokens via auth.token, Bearer header, or httpOnly access cookie', () => {
      const token = signToken({ sub: 'user-1', username: 'alice' });

      const viaAuth = createMockSocket('s1', { auth: { token }, headers: {} });
      expect(verifyWsAccessToken(viaAuth)).toEqual({
        sub: 'user-1',
        username: 'alice',
        role: undefined,
      });

      const viaHeader = createMockSocket('s2', {
        auth: {},
        headers: { authorization: `Bearer ${token}` },
      });
      expect(verifyWsAccessToken(viaHeader)?.sub).toBe('user-1');

      const viaCookie = createMockSocket('s3', {
        auth: {},
        headers: { cookie: `foo=bar; access_token=${token}` },
      });
      expect(verifyWsAccessToken(viaCookie)?.sub).toBe('user-1');

      const viaHostCookie = createMockSocket('s4', {
        auth: {},
        headers: { cookie: `__Host-access_token=${token}` },
      });
      expect(verifyWsAccessToken(viaHostCookie)?.sub).toBe('user-1');
    });

    it('rejects missing, malformed, and expired tokens at handshake and in WsJwtAuthGuard', () => {
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      const logger = new Logger('TestWs');

      const missingSock = createMockSocket('s-missing');
      expect(authenticateWsHandshake(missingSock, logger, 'TestGateway')).toBeNull();
      expect(missingSock.disconnect).toHaveBeenCalledWith(true);
      expect(missingSock.emit).toHaveBeenCalledWith(
        'auth_error',
        expect.objectContaining({ code: 'UNAUTHORIZED' }),
      );

      const expired = signToken({ sub: 'user-1' }, { expiresIn: -10 });
      const expiredSock = createMockSocket('s-exp', {
        auth: { token: expired },
        headers: {},
      });
      expect(authenticateWsHandshake(expiredSock, logger, 'TestGateway')).toBeNull();
      expect(expiredSock.disconnect).toHaveBeenCalledWith(true);

      const badSig = jwt.sign({ sub: 'user-1' }, 'wrong-secret');
      const badSock = createMockSocket('s-bad', {
        auth: { token: badSig },
        headers: {},
      });
      expect(authenticateWsHandshake(badSock, logger, 'TestGateway')).toBeNull();
      expect(badSock.disconnect).toHaveBeenCalledWith(true);
      expect(warnSpy).toHaveBeenCalled();

      const guard = new WsJwtAuthGuard();
      const ctx = {
        switchToWs: () => ({
          getClient: () => createMockSocket('s-guard-bad', { auth: { token: 'invalid' }, headers: {} }),
        }),
      } as unknown as ExecutionContext;
      expect(() => guard.canActivate(ctx)).toThrow(WsException);
    });
  });

  describe('NotificationsGateway User Isolation & Flood Control', () => {
    it('rejects anonymous query.userId spoofing and isolates notifications to verified user', () => {
      const gateway = new NotificationsGateway();
      const serverEmit = jest.fn();
      gateway.server = { to: jest.fn().mockReturnValue({ emit: serverEmit }) } as any;

      // Anonymous client passing ?userId=victim must be rejected
      const anonClient = createMockSocket('sock-anon', {
        auth: {},
        headers: {},
        query: { userId: 'victim-1' },
      });
      gateway.handleConnection(anonClient);
      expect(anonClient.disconnect).toHaveBeenCalledWith(true);

      // Authenticated attacker trying to spoof ?userId=victim-1 must also be rejected
      const attackerToken = signToken({ sub: 'attacker-1', username: 'eve' });
      const spoofClient = createMockSocket('sock-spoof', {
        auth: { token: attackerToken },
        headers: {},
        query: { userId: 'victim-1' },
      });
      gateway.handleConnection(spoofClient);
      expect(spoofClient.disconnect).toHaveBeenCalledWith(true);

      // Victim connects with valid JWT -> receives own notifications only
      const victimToken = signToken({ sub: 'victim-1', username: 'alice' });
      const victimClient = createMockSocket('sock-victim', {
        auth: { token: victimToken },
        headers: {},
        query: {},
      });
      gateway.handleConnection(victimClient);
      expect(victimClient.disconnect).not.toHaveBeenCalled();
      expect(victimClient.join).toHaveBeenCalledWith('notifications:user:victim-1');

      gateway.dispatchToUser('victim-1', {
        id: 'notif-1',
        userId: 'victim-1',
        type: 'BATTLE_INVITE',
        title: 'Challenge',
        message: 'You were challenged',
        createdAt: new Date().toISOString(),
        isRead: false,
      });

      expect(gateway.server.to).toHaveBeenCalledTimes(1);
      expect(gateway.server.to).toHaveBeenCalledWith('sock-victim');
      expect(serverEmit).toHaveBeenCalledTimes(1);
    });

    it('rate-limits and disconnects abusive notification subscribers', () => {
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const gateway = new NotificationsGateway();
      const token = signToken({ sub: 'user-flood' });
      const client = createMockSocket('sock-flood', {
        auth: { token },
        headers: {},
        query: {},
      });
      gateway.handleConnection(client);

      for (let i = 0; i < 30; i++) {
        const res = gateway.handleSubscribe(client, { userId: 'user-flood' });
        expect(res.subscribed).toBe(true);
      }

      // Strikes 1 and 2 emit rate_limited and log warning
      expect(gateway.handleSubscribe(client, { userId: 'user-flood' }).subscribed).toBe(false);
      expect(gateway.handleSubscribe(client, { userId: 'user-flood' }).subscribed).toBe(false);
      expect(client.disconnect).not.toHaveBeenCalled();

      // Strike 3 triggers abuse disconnect
      expect(gateway.handleSubscribe(client, { userId: 'user-flood' }).subscribed).toBe(false);
      expect(client.emit).toHaveBeenCalledWith(
        'rate_limited',
        expect.objectContaining({ event: 'notifications:subscribe' }),
      );
      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(warnSpy).toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalled();
    });
  });

  describe('BattlesGateway, BattleRoomGateway, HypeStorm & Collab Room Authorization', () => {
    it('rejects unauthenticated connections on BattlesGateway, BattleRoomGateway, HypeStormGateway, and GraphqlSubscriptionsGateway', () => {
      const battlesGw = new BattlesGateway();
      const arenaGw = new BattleRoomGateway();
      const hypeGw = new HypeStormGateway();
      const gqlGw = new GraphqlSubscriptionsGateway(
        new GraphqlFederationGatewayService(),
      );

      for (const gw of [battlesGw, arenaGw, hypeGw, gqlGw]) {
        const bad = createMockSocket(`anon-${Math.random()}`);
        gw.handleConnection(bad);
        expect(bad.disconnect).toHaveBeenCalledWith(true);
      }
    });

    it('authorizes battle joins by participant/private-room membership and blocks non-members', async () => {
      const mockPrisma = {
        battle: {
          findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
            if (where.id === 'battle-1') {
              return { challengerId: 'player-a', opponentId: 'player-b' };
            }
            return null;
          }),
        },
        privateBattleRoom: {
          findUnique: jest.fn(async ({ where }: { where: { battleId?: string } }) => {
            if (where.battleId === 'battle-private') {
              return {
                hostId: 'player-a',
                roomCode: 'BTL-999',
                passcodeHash: 'hashed',
              };
            }
            return null;
          }),
        },
      };
      const mockRoomService = {
        getRoom: jest.fn(async () => ({
          hostId: 'player-a',
          players: { 'player-a': {}, 'player-b': {} },
          spectators: {},
        })),
      };

      const gateway = new BattlesGateway(
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        mockRoomService as any,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        mockPrisma as any,
      );
      gateway.server = { to: jest.fn().mockReturnValue({ emit: jest.fn() }) } as any;

      // Outsider fails to join battle-1 as a player
      const outsiderToken = signToken({ sub: 'outsider-x', username: 'eve' });
      const outsider = createMockSocket('sock-eve', {
        auth: { token: outsiderToken },
        headers: {},
      });
      gateway.handleConnection(outsider);
      await gateway.handlePlayerJoin(
        { battleId: 'battle-1', userId: 'outsider-x', username: 'eve' },
        outsider,
      );
      expect(outsider.join).not.toHaveBeenCalled();
      expect(outsider.emit).toHaveBeenCalledWith(
        'error',
        expect.objectContaining({ code: 'FORBIDDEN' }),
      );

      // Outsider trying to send keystroke without authorized room join is blocked
      gateway.handleKeystroke(outsider, {
        battleId: 'battle-1',
        userId: 'outsider-x',
        delta: 'exploit',
      });
      expect(outsider.emit).toHaveBeenCalledWith(
        'error',
        expect.objectContaining({ code: 'FORBIDDEN' }),
      );

      // Legitimate participant joins battle-1
      const playerAToken = signToken({ sub: 'player-a', username: 'alice' });
      const playerA = createMockSocket('sock-alice', {
        auth: { token: playerAToken },
        headers: {},
      });
      gateway.handleConnection(playerA);
      await gateway.handlePlayerJoin(
        { battleId: 'battle-1', userId: 'player-a', username: 'alice' },
        playerA,
      );
      expect(playerA.join).toHaveBeenCalledWith('battle:battle-1');

      // Impersonating another userId in payload is blocked
      await gateway.handlePlayerJoin(
        { battleId: 'battle-1', userId: 'player-b', username: 'alice' },
        playerA,
      );
      expect(playerA.emit).toHaveBeenCalledWith(
        'error',
        expect.objectContaining({ code: 'FORBIDDEN' }),
      );

      // Outsider cannot request spectator stream for a private battle room
      await gateway.handleSpectatorStreamRequest(outsider, {
        battleId: 'battle-private',
        spectatorId: 'outsider-x',
      });
      expect(outsider.join).not.toHaveBeenCalledWith('spectator:battle-private');
    });

    it('enforces room membership in CrdtCollabGateway, WhiteboardGateway, and WebRtcSignalingGateway', async () => {
      const mockPrisma = {
        shadowCodingSession: {
          findUnique: jest.fn(async () => ({
            mentorId: 'mentor-1',
            apprenticeId: 'apprentice-1',
          })),
        },
        battle: {
          findUnique: jest.fn(async () => ({
            challengerId: 'player-a',
            opponentId: 'player-b',
          })),
        },
        privateBattleRoom: {
          findUnique: jest.fn(async () => null),
        },
      };

      const collabGw = new CrdtCollabGateway(
        new CrdtCollabService(),
        mockPrisma as any,
      );
      const whiteboardGw = new WhiteboardGateway(
        new WhiteboardService(mockPrisma as any),
        mockPrisma as any,
      );
      const webrtcGw = new WebRtcSignalingGateway(mockPrisma as any);
      webrtcGw.server = { to: jest.fn().mockReturnValue({ emit: jest.fn() }) } as any;

      const intruder = createMockSocket('sock-intruder', {
        auth: { token: signToken({ sub: 'intruder-1' }) },
        headers: {},
      });
      collabGw.handleConnection(intruder);
      whiteboardGw.handleConnection(intruder);
      webrtcGw.handleConnection(intruder);

      const collabRes = await collabGw.handleJoin(intruder, {
        docId: 'session-1',
        clientId: 99,
        userId: 'intruder-1',
      });
      expect(collabRes.event).toBe('auth_error');
      expect(intruder.join).not.toHaveBeenCalled();

      const wbRes = await whiteboardGw.handleJoin(intruder, {
        battleId: 'battle-1',
        userId: 'intruder-1',
      });
      expect(wbRes.event).toBe('auth_error');
      expect(
        whiteboardGw.handleShapeUpdate(intruder, {
          battleId: 'battle-1',
          shape: { id: 's1', type: 'rect', x: 0, y: 0 },
        } as any),
      ).toMatchObject({ status: 'forbidden' });

      await webrtcGw.handleJoin(intruder, {
        battleId: 'battle-1',
        userId: 'intruder-1',
        username: 'eve',
      });
      expect(intruder.join).not.toHaveBeenCalled();
      webrtcGw.handleOffer(intruder, {
        battleId: 'battle-1',
        targetId: 'sock-target',
        sdp: { type: 'offer', sdp: 'v=0' },
      });
      expect(webrtcGw.server.to).not.toHaveBeenCalled();
    });

    it('disconnects abusive event flooders in WsConnectionRateLimiter & HypeStormGateway', () => {
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();

      const limiter = new WsConnectionRateLimiter('FloodUnit', {
        windowMs: 10_000,
        maxEvents: 5,
        maxAbuseStrikes: 3,
      });
      const logger = new Logger('FloodUnit');
      const sock = createMockSocket('sock-abuse', {
        auth: { token: signToken({ sub: 'user-abuse' }) },
        headers: {},
      });
      authenticateWsHandshake(sock, logger, 'FloodUnit', limiter);

      for (let i = 0; i < 5; i++) {
        expect(limiter.consume(sock, 'ping', logger).allowed).toBe(true);
      }
      expect(limiter.consume(sock, 'ping', logger)).toMatchObject({
        allowed: false,
        abused: false,
        strikes: 1,
      });
      expect(limiter.consume(sock, 'ping', logger)).toMatchObject({
        allowed: false,
        abused: false,
        strikes: 2,
      });
      expect(limiter.consume(sock, 'ping', logger)).toMatchObject({
        allowed: false,
        abused: true,
        strikes: 3,
      });
      expect(sock.disconnect).toHaveBeenCalledWith(true);
      expect(warnSpy).toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalled();

      // Verify HypeStormGateway disconnects a flooding client after 63 events
      const hypeGw = new HypeStormGateway();
      const hypeFlooder = createMockSocket('sock-hype-flood', {
        auth: { token: signToken({ sub: 'spectator-flood' }) },
        headers: {},
      });
      hypeGw.handleConnection(hypeFlooder);
      for (let i = 0; i < 63; i++) {
        hypeGw.handleSpectatorReact(hypeFlooder, {
          battleId: 'b-public',
          emoji: '🔥',
        });
      }
      expect(hypeFlooder.emit).toHaveBeenCalledWith(
        'rate_limited',
        expect.objectContaining({ event: 'spectator:react' }),
      );
      expect(hypeFlooder.disconnect).toHaveBeenCalledWith(true);
      hypeGw.onModuleDestroy();
    });
  });
});
