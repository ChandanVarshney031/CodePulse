import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger, Optional, UseGuards } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { WS_CORS_OPTIONS } from '../../common/config/ws-cors';
import { PrismaService } from '../../prisma/prisma.service';
import {
  WsJwtAuthGuard,
  WsRateLimitGuard,
  WsConnectionRateLimiter,
  authenticateWsHandshake,
  enforceWsEventSecurity,
  authorizeBattleAccess,
  isAuthorizedForWsRoom,
  markAuthorizedWsRoom,
} from '../../common/security/ws-security';

@UseGuards(WsJwtAuthGuard, WsRateLimitGuard)
@WebSocketGateway({
  namespace: '/webrtc-signaling',
  cors: WS_CORS_OPTIONS,
})
export class SignalingGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(SignalingGateway.name);
  private readonly rateLimiter = new WsConnectionRateLimiter(
    'SignalingGateway',
    { windowMs: 10_000, maxEvents: 60, maxAbuseStrikes: 3 },
  );

  @WebSocketServer()
  server!: Server;

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  handleConnection(client: Socket) {
    const authUser = authenticateWsHandshake(
      client,
      this.logger,
      'SignalingGateway',
      this.rateLimiter,
    );
    if (!authUser && (client?.handshake || typeof client?.disconnect === 'function')) {
      return;
    }
    this.logger.log(`Signaling peer connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.rateLimiter.clear(client?.id);
    this.logger.log(`Signaling peer disconnected: ${client.id}`);
  }

  @SubscribeMessage('signal:join-battle')
  handleJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { battleId: string },
  ) {
    const guard = enforceWsEventSecurity(
      client,
      this.logger,
      'SignalingGateway',
      'signal:join-battle',
      this.rateLimiter,
    );
    if (!guard.allowed) return;

    if (guard.user?.sub && this.prisma) {
      return authorizeBattleAccess({
        battleId: payload.battleId,
        userId: guard.user.sub,
        mode: 'player',
        logger: this.logger,
        gatewayName: 'SignalingGateway',
        prisma: this.prisma,
      }).then((authz) => {
        if (!authz.allowed) {
          client.emit?.('auth_error', { code: 'FORBIDDEN', message: authz.reason });
          return;
        }
        markAuthorizedWsRoom(client, payload.battleId);
        client.join(payload.battleId);
        client
          .to(payload.battleId)
          .emit('signal:peer-joined', { peerId: client.id });
      });
    }

    markAuthorizedWsRoom(client, payload.battleId);
    client.join(payload.battleId);
    client
      .to(payload.battleId)
      .emit('signal:peer-joined', { peerId: client.id });
  }

  @SubscribeMessage('signal:offer-answer')
  handleSignal(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { battleId: string; signal: any },
  ) {
    const guard = enforceWsEventSecurity(
      client,
      this.logger,
      'SignalingGateway',
      'signal:offer-answer',
      this.rateLimiter,
    );
    if (!guard.allowed) return;
    if (guard.user?.sub && !isAuthorizedForWsRoom(client, payload.battleId)) {
      return;
    }

    client.to(payload.battleId).emit('signal:offer-answer', {
      senderId: client.id,
      signal: payload.signal,
    });
  }
}
