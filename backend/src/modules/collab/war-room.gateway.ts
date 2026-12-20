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
import { KanbanService, KanbanTask } from './kanban.service';
import {
  WsJwtAuthGuard,
  WsRateLimitGuard,
  WsConnectionRateLimiter,
  authenticateWsHandshake,
  enforceWsEventSecurity,
} from '../../common/security/ws-security';

@UseGuards(WsJwtAuthGuard, WsRateLimitGuard)
@WebSocketGateway({
  cors: WS_CORS_OPTIONS,
  namespace: '/war-room',
})
export class WarRoomGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(WarRoomGateway.name);
  private readonly rateLimiter = new WsConnectionRateLimiter(
    'WarRoomGateway',
    { windowMs: 10_000, maxEvents: 30, maxAbuseStrikes: 3 },
  );

  constructor(private readonly kanbanService: KanbanService) {}

  handleConnection(client: Socket) {
    authenticateWsHandshake(client, this.logger, 'WarRoomGateway', this.rateLimiter);
  }

  handleDisconnect(client: Socket) {
    this.rateLimiter.clear(client?.id);
  }

  @SubscribeMessage('kanban:card_moved')
  async handleCardMoved(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      warRoomId: string;
      taskId: string;
      targetColumn: KanbanTask['column'];
      position: number;
    },
  ) {
    const guard = enforceWsEventSecurity(
      client,
      this.logger,
      'WarRoomGateway',
      'kanban:card_moved',
      this.rateLimiter,
    );
    if (!guard.allowed) {
      return { success: false, error: 'Unauthorized or rate limited' };
    }

    const updated = await this.kanbanService.moveTask(
      payload.taskId,
      payload.targetColumn,
      payload.position,
    );

    if (updated) {
      this.server.to(payload.warRoomId).emit('kanban:sync', updated);
    }
    return { success: true };
  }
}
