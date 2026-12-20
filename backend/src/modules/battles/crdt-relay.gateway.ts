import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, Optional, UseGuards } from '@nestjs/common';
import { WS_CORS_OPTIONS } from '../../common/config/ws-cors';
import { PrismaService } from '../../prisma/prisma.service';
import { RoomService } from './room.service';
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

export interface CrdtRelayUpdatePayload {
  battleId: string;
  clientId: string;
  clock: number;
  ops: Array<{
    type: 'insert' | 'delete';
    id: string;
    char?: string;
    originId?: string | null;
  }>;
}

export interface CrdtCursorPayload {
  battleId: string;
  userId: string;
  username: string;
  color: string;
  lineNumber: number;
  column: number;
  selection?: {
    startLineNumber: number;
    startColumn: number;
    endLineNumber: number;
    endColumn: number;
  };
}

@UseGuards(WsJwtAuthGuard, WsRateLimitGuard)
@WebSocketGateway({ namespace: '/crdt-relay', cors: WS_CORS_OPTIONS })
export class CrdtRelayGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(CrdtRelayGateway.name);
  private readonly roomVectors = new Map<string, Record<string, number>>();
  private readonly clientRooms = new Map<string, string>();
  private readonly rateLimiter = new WsConnectionRateLimiter(
    'CrdtRelayGateway',
    { windowMs: 10_000, maxEvents: 120, maxAbuseStrikes: 3 },
  );

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly roomService?: RoomService,
  ) {}

  handleConnection(client: Socket) {
    const authUser = authenticateWsHandshake(
      client,
      this.logger,
      'CrdtRelayGateway',
      this.rateLimiter,
    );
    if (!authUser && (client?.handshake || typeof client?.disconnect === 'function')) {
      return;
    }
    this.logger.debug(`[CRDT-Relay] Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.rateLimiter.clear(client?.id);
    const battleId = this.clientRooms.get(client.id);
    if (battleId) {
      this.clientRooms.delete(client.id);
      this.server?.to(battleId).emit('crdt:cursor_left', { socketId: client.id });
    }
    this.logger.debug(`[CRDT-Relay] Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('crdt:join')
  handleJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { battleId: string; userId: string; username: string },
  ) {
    const guard = enforceWsEventSecurity(
      client,
      this.logger,
      'CrdtRelayGateway',
      'crdt:join',
      this.rateLimiter,
    );
    if (!guard.allowed) return { joined: false };
    if (!assertWsActorMatchesUser(client, data?.userId, this.logger, 'CrdtRelayGateway')) {
      return { joined: false, error: 'Forbidden' };
    }

    const battleId = data.battleId;
    const username = data.username || guard.user?.username || 'Player';

    if (guard.user?.sub && (this.prisma || this.roomService)) {
      return authorizeBattleAccess({
        battleId,
        userId: guard.user.sub,
        mode: 'player',
        logger: this.logger,
        gatewayName: 'CrdtRelayGateway',
        prisma: this.prisma,
        roomService: this.roomService,
      }).then((authz) => {
        if (!authz.allowed) {
          client.emit?.('auth_error', { code: 'FORBIDDEN', message: authz.reason });
          return { joined: false, error: authz.reason };
        }
        return this.completeCrdtJoin(client, battleId, username);
      });
    }

    return this.completeCrdtJoin(client, battleId, username);
  }

  private completeCrdtJoin(client: Socket, battleId: string, username: string) {
    markAuthorizedWsRoom(client, battleId);
    client.join(battleId);
    this.clientRooms.set(client.id, battleId);

    const roomVector = this.roomVectors.get(battleId) || {};
    client.emit('crdt:state_vector', { battleId, vector: roomVector });

    this.logger.log(`[CRDT-Relay] User ${username} joined room ${battleId}`);
    return { joined: true, battleId };
  }

  @SubscribeMessage('crdt:update')
  handleUpdate(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: CrdtRelayUpdatePayload,
  ) {
    const guard = enforceWsEventSecurity(
      client,
      this.logger,
      'CrdtRelayGateway',
      'crdt:update',
      this.rateLimiter,
    );
    if (!guard.allowed) return { acknowledged: false };
    if (guard.user?.sub && !isAuthorizedForWsRoom(client, data.battleId)) {
      client.emit?.('auth_error', { code: 'FORBIDDEN', message: 'Join room first' });
      return { acknowledged: false };
    }

    // Update server state vector
    const vector = this.roomVectors.get(data.battleId) || {};
    vector[data.clientId] = Math.max(vector[data.clientId] || 0, data.clock);
    this.roomVectors.set(data.battleId, vector);

    // Broadcast to other participants in the battle room
    client.to(data.battleId).emit('crdt:remote_update', data);
    return { acknowledged: true, clock: data.clock };
  }

  @SubscribeMessage('crdt:cursor')
  handleCursor(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: CrdtCursorPayload,
  ) {
    const guard = enforceWsEventSecurity(
      client,
      this.logger,
      'CrdtRelayGateway',
      'crdt:cursor',
      this.rateLimiter,
    );
    if (!guard.allowed) return;
    if (guard.user?.sub && !isAuthorizedForWsRoom(client, data.battleId)) {
      return;
    }

    // Broadcast remote cursor and selection position
    client.to(data.battleId).emit('crdt:remote_cursor', data);
  }

  @SubscribeMessage('crdt:sync_request')
  handleSyncRequest(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { battleId: string; clientVector: Record<string, number> },
  ) {
    const guard = enforceWsEventSecurity(
      client,
      this.logger,
      'CrdtRelayGateway',
      'crdt:sync_request',
      this.rateLimiter,
    );
    if (!guard.allowed) return;
    if (guard.user?.sub && !isAuthorizedForWsRoom(client, data.battleId)) {
      client.emit?.('auth_error', { code: 'FORBIDDEN', message: 'Join room first' });
      return;
    }

    const serverVector = this.roomVectors.get(data.battleId) || {};
    client.emit('crdt:sync_response', {
      battleId: data.battleId,
      serverVector,
    });
  }
}
