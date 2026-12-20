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
import { Logger, UseGuards } from '@nestjs/common';
import { WS_CORS_OPTIONS } from '../../common/config/ws-cors';
import {
  WsJwtAuthGuard,
  WsRateLimitGuard,
  WsConnectionRateLimiter,
  authenticateWsHandshake,
  enforceWsEventSecurity,
  assertWsActorMatchesUser,
  markAuthorizedWsRoom,
} from '../../common/security/ws-security';

export interface RealtimeNotification {
  id: string;
  userId: string;
  type:
    | 'BATTLE_INVITE'
    | 'NEW_FOLLOWER'
    | 'ACHIEVEMENT_UNLOCKED'
    | 'STREAK_WARNING';
  title: string;
  message: string;
  createdAt: string;
  isRead: boolean;
}

@UseGuards(WsJwtAuthGuard, WsRateLimitGuard)
@WebSocketGateway({
  cors: WS_CORS_OPTIONS,
  namespace: '/notifications',
})
export class NotificationsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(NotificationsGateway.name);
  private userSockets: Map<string, string[]> = new Map(); // userId -> socketIds
  private readonly rateLimiter = new WsConnectionRateLimiter(
    'NotificationsGateway',
    { windowMs: 10_000, maxEvents: 30, maxAbuseStrikes: 3 },
  );

  handleConnection(client: Socket) {
    const authUser = authenticateWsHandshake(
      client,
      this.logger,
      'NotificationsGateway',
      this.rateLimiter,
    );
    if (!authUser) {
      return;
    }

    const requestedUserId = client.handshake?.query?.userId as string | undefined;
    if (requestedUserId && requestedUserId !== authUser.sub) {
      this.logger.warn(
        `[WS_ROOM_DENIED] gateway=NotificationsGateway socket=${client.id} authUser=${authUser.sub} requestedUser=${requestedUserId}`,
      );
      client.emit?.('auth_error', {
        code: 'FORBIDDEN',
        message: 'Cannot subscribe to another user notification channel',
      });
      client.disconnect?.(true);
      return;
    }

    const userId = authUser.sub;
    const existing = this.userSockets.get(userId) || [];
    if (!existing.includes(client.id)) {
      this.userSockets.set(userId, [...existing, client.id]);
    }
    const roomName = `notifications:user:${userId}`;
    markAuthorizedWsRoom(client, roomName);
    void client.join?.(roomName);
    this.logger.log(`Client connected: ${client.id} for user ${userId}`);
  }

  handleDisconnect(client: Socket) {
    this.rateLimiter.clear(client?.id);
    for (const [userId, sockets] of this.userSockets.entries()) {
      const filtered = sockets.filter((id) => id !== client.id);
      if (filtered.length > 0) {
        this.userSockets.set(userId, filtered);
      } else {
        this.userSockets.delete(userId);
      }
    }
  }

  @SubscribeMessage('notifications:subscribe')
  handleSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload?: { userId?: string },
  ) {
    const guard = enforceWsEventSecurity(
      client,
      this.logger,
      'NotificationsGateway',
      'notifications:subscribe',
      this.rateLimiter,
    );
    if (!guard.allowed) {
      return { subscribed: false, error: 'Unauthorized or rate limited' };
    }

    if (
      !assertWsActorMatchesUser(
        client,
        payload?.userId,
        this.logger,
        'NotificationsGateway',
      )
    ) {
      return { subscribed: false, error: 'Forbidden room subscription' };
    }

    const targetUserId = guard.user?.sub || payload?.userId;
    if (!targetUserId) {
      return { subscribed: false, error: 'Authentication required' };
    }

    const roomName = `notifications:user:${targetUserId}`;
    markAuthorizedWsRoom(client, roomName);
    void client.join?.(roomName);
    return { subscribed: true, room: roomName };
  }

  /**
   * Broadcasts real-time notification event to user's active sockets
   */
  dispatchToUser(userId: string, notification: RealtimeNotification) {
    const socketIds = this.userSockets.get(userId) || [];
    for (const socketId of socketIds) {
      this.server?.to(socketId)?.emit('notification', notification);
    }
  }
}
