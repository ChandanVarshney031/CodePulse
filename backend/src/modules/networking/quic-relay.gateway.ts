import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger, UseGuards } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { WS_CORS_OPTIONS } from '../../common/config/ws-cors';
import {
  WsJwtAuthGuard,
  WsRateLimitGuard,
  WsConnectionRateLimiter,
  authenticateWsHandshake,
  enforceWsEventSecurity,
} from '../../common/security/ws-security';

@UseGuards(WsJwtAuthGuard, WsRateLimitGuard)
@WebSocketGateway({
  namespace: '/quic-relay',
  cors: WS_CORS_OPTIONS,
})
export class QuicRelayGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(QuicRelayGateway.name);
  private readonly rateLimiter = new WsConnectionRateLimiter(
    'QuicRelayGateway',
    { windowMs: 10_000, maxEvents: 120, maxAbuseStrikes: 3 },
  );

  @WebSocketServer()
  server!: Server;

  handleConnection(client: Socket) {
    const authUser = authenticateWsHandshake(
      client,
      this.logger,
      'QuicRelayGateway',
      this.rateLimiter,
    );
    if (!authUser && (client?.handshake || typeof client?.disconnect === 'function')) {
      return;
    }
    this.logger.log(`QUIC fallback relay connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.rateLimiter.clear(client?.id);
    this.logger.log(`QUIC fallback relay disconnected: ${client.id}`);
  }

  @SubscribeMessage('quic:datagram')
  handleDatagram(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: { battleId: string; frameId: number; keystroke: string },
  ) {
    const guard = enforceWsEventSecurity(
      client,
      this.logger,
      'QuicRelayGateway',
      'quic:datagram',
      this.rateLimiter,
    );
    if (!guard.allowed) return;
    // Broadcast datagram frame with sub-millisecond overhead
    client.to(payload.battleId).emit('quic:datagram:relay', payload);
  }
}
