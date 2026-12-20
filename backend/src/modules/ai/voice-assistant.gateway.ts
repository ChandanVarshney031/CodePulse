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
  namespace: '/voice-assistant',
  cors: WS_CORS_OPTIONS,
})
export class VoiceAssistantGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(VoiceAssistantGateway.name);
  private readonly rateLimiter = new WsConnectionRateLimiter(
    'VoiceAssistantGateway',
    { windowMs: 10_000, maxEvents: 20, maxAbuseStrikes: 3 },
  );

  @WebSocketServer()
  server!: Server;

  handleConnection(client: Socket) {
    const authUser = authenticateWsHandshake(
      client,
      this.logger,
      'VoiceAssistantGateway',
      this.rateLimiter,
    );
    if (!authUser && (client?.handshake || typeof client?.disconnect === 'function')) {
      return;
    }
    this.logger.log(`Voice client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.rateLimiter.clear(client?.id);
    this.logger.log(`Voice client disconnected: ${client.id}`);
  }

  @SubscribeMessage('voice:query')
  async handleVoiceQuery(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { transcript: string; contextRepo?: string },
  ) {
    const guard = enforceWsEventSecurity(
      client,
      this.logger,
      'VoiceAssistantGateway',
      'voice:query',
      this.rateLimiter,
    );
    if (!guard.allowed) return;

    const { transcript, contextRepo } = payload;
    this.logger.log(`Processing voice query: "${transcript}" in repo: ${contextRepo || 'global'}`);

    // Simulate RAG vector embedding retrieval & TTS synthesis
    const verbalResponse = `Based on the architecture of ${contextRepo || 'this repository'}, the main module routes requests via NestJS gateways and persists state to PostgreSQL with Prisma ORM.`;

    client.emit('voice:response', {
      verbalResponse,
      referencedFiles: [
        'backend/src/app.module.ts',
        'backend/src/modules/battles/battles.gateway.ts',
        'backend/prisma/schema.prisma',
      ],
      timestamp: Date.now(),
    });
  }
}
