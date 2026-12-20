import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, Optional, UseGuards } from '@nestjs/common';
import { WS_CORS_OPTIONS } from '../../common/config/ws-cors';
import { WhiteboardService, VectorShape } from './whiteboard.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  WsJwtAuthGuard,
  WsRateLimitGuard,
  WsConnectionRateLimiter,
  authenticateWsHandshake,
  enforceWsEventSecurity,
  assertWsActorMatchesUser,
  authorizeBattleAccess,
  isAuthorizedForWsRoom,
  markAuthorizedWsRoom,
} from '../../common/security/ws-security';

@UseGuards(WsJwtAuthGuard, WsRateLimitGuard)
@WebSocketGateway({
  cors: WS_CORS_OPTIONS,
  namespace: '/whiteboard',
})
export class WhiteboardGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(WhiteboardGateway.name);
  private readonly rateLimiter = new WsConnectionRateLimiter(
    'WhiteboardGateway',
    { windowMs: 10_000, maxEvents: 60, maxAbuseStrikes: 3 },
  );

  constructor(
    private readonly whiteboardService: WhiteboardService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  handleConnection(client: Socket) {
    const authUser = authenticateWsHandshake(
      client,
      this.logger,
      'WhiteboardGateway',
      this.rateLimiter,
    );
    if (!authUser && (client?.handshake || typeof client?.disconnect === 'function')) {
      return;
    }
    this.logger.log(`Whiteboard client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.rateLimiter.clear(client?.id);
    this.logger.log(`Whiteboard client disconnected: ${client.id}`);
    const battleId = client.data?.battleId;
    if (battleId) {
      client.to(`whiteboard:${battleId}`).emit('whiteboard:peer_left', {
        clientId: client.id,
      });
    }
  }

  /**
   * Joins a live collaborative match whiteboard room
   */
  @SubscribeMessage('whiteboard:join')
  handleJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { battleId: string; userId: string },
  ) {
    const guard = enforceWsEventSecurity(
      client,
      this.logger,
      'WhiteboardGateway',
      'whiteboard:join',
      this.rateLimiter,
    );
    if (!guard.allowed) {
      return { event: 'auth_error', data: { message: 'Unauthorized or rate limited' } } as any;
    }
    if (!assertWsActorMatchesUser(client, payload?.userId, this.logger, 'WhiteboardGateway')) {
      return { event: 'auth_error', data: { message: 'Forbidden' } } as any;
    }

    const { battleId } = payload;
    const userId = guard.user?.sub || payload.userId;

    if (guard.user?.sub && this.prisma) {
      return authorizeBattleAccess({
        battleId,
        userId: guard.user.sub,
        mode: 'player',
        logger: this.logger,
        gatewayName: 'WhiteboardGateway',
        prisma: this.prisma,
      }).then((authz) => {
        if (!authz.allowed) {
          client.emit?.('auth_error', { code: 'FORBIDDEN', message: authz.reason });
          return { event: 'auth_error', data: { message: authz.reason } } as any;
        }
        return this.completeWhiteboardJoin(client, battleId, userId);
      });
    }

    return this.completeWhiteboardJoin(client, battleId, userId);
  }

  private completeWhiteboardJoin(client: Socket, battleId: string, userId: string) {
    client.data = client.data || {};
    client.data.battleId = battleId;
    client.data.userId = userId;
    const roomKey = `whiteboard:${battleId}`;
    markAuthorizedWsRoom(client, roomKey);
    client.join(roomKey);

    const board = this.whiteboardService.getOrCreateWhiteboard(battleId);

    return {
      event: 'whiteboard:init',
      data: {
        battleId,
        shapes: board.shapes,
        version: board.version,
      },
    };
  }

  /**
   * Shape creation/mutation broadcast with spatial indexing and lock-free reconciliation
   */
  @SubscribeMessage('whiteboard:shape_update')
  handleShapeUpdate(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { battleId: string; shape: VectorShape },
  ) {
    const guard = enforceWsEventSecurity(
      client,
      this.logger,
      'WhiteboardGateway',
      'whiteboard:shape_update',
      this.rateLimiter,
    );
    if (!guard.allowed) {
      return { status: 'rate_limited' };
    }
    const { battleId, shape } = payload;
    if (guard.user?.sub && !isAuthorizedForWsRoom(client, `whiteboard:${battleId}`)) {
      return { status: 'forbidden', error: 'Join whiteboard room first' };
    }
    const { shape: updatedShape, snapshotVersion } = this.whiteboardService.applyShapeUpdate(
      battleId,
      shape,
    );

    // Broadcast shape update to teammates in the battle room
    client.to(`whiteboard:${battleId}`).emit('whiteboard:shape_update', {
      battleId,
      shape: updatedShape,
      snapshotVersion,
    });

    return { status: 'ack', version: snapshotVersion };
  }

  /**
   * Shape deletion broadcast
   */
  @SubscribeMessage('whiteboard:shape_delete')
  handleShapeDelete(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { battleId: string; shapeId: string },
  ) {
    const guard = enforceWsEventSecurity(
      client,
      this.logger,
      'WhiteboardGateway',
      'whiteboard:shape_delete',
      this.rateLimiter,
    );
    if (!guard.allowed) {
      return { status: 'rate_limited' };
    }
    const { battleId, shapeId } = payload;
    if (guard.user?.sub && !isAuthorizedForWsRoom(client, `whiteboard:${battleId}`)) {
      return { status: 'forbidden', error: 'Join whiteboard room first' };
    }
    const deleted = this.whiteboardService.deleteShape(battleId, shapeId);

    if (deleted) {
      client.to(`whiteboard:${battleId}`).emit('whiteboard:shape_delete', {
        battleId,
        shapeId,
      });
    }

    return { status: deleted ? 'deleted' : 'not_found' };
  }

  /**
   * Spatial query subscription: returns only shapes within viewer's visible viewport
   */
  @SubscribeMessage('whiteboard:viewport_query')
  handleViewportQuery(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      battleId: string;
      bbox: { minX: number; minY: number; maxX: number; maxY: number };
    },
  ) {
    const { battleId, bbox } = payload;
    const shapes = this.whiteboardService.getShapesInViewport(battleId, bbox);
    return { status: 'ok', shapes };
  }

  /**
   * Export completed whiteboard designs upon match conclusion
   */
  @SubscribeMessage('whiteboard:export')
  async handleExport(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { battleId: string; format: 'svg' | 'mermaid' | 'all' },
  ) {
    const { battleId, format = 'all' } = payload;

    const svg = ['svg', 'all'].includes(format)
      ? this.whiteboardService.exportToSvg(battleId)
      : undefined;
    const mermaid = ['mermaid', 'all'].includes(format)
      ? this.whiteboardService.exportToMermaid(battleId)
      : undefined;

    // Save snapshot in database
    await this.whiteboardService.saveSnapshotToDb(battleId);

    return {
      status: 'exported',
      battleId,
      svg,
      mermaid,
    };
  }
}
