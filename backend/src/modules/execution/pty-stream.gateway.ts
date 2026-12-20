import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
  WsException,
} from '@nestjs/websockets';
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UseGuards,
} from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import * as jwt from 'jsonwebtoken';
import { Server, Socket } from 'socket.io';
import { WS_CORS_OPTIONS } from '../../common/config/ws-cors';
import {
  WsJwtAuthGuard,
  WsRateLimitGuard,
  WsConnectionRateLimiter,
  authenticateWsHandshake,
} from '../../common/security/ws-security';

interface TerminalSession {
  sessionId: string;
  socketId: string;
  userId: string;
  containerId: string;
  startedAt: number;
  lastActiveAt: number;
}

interface AuthenticatedSocketData {
  user?: {
    sub: string;
    username?: string;
  };
}

function resolveWsJwtSecret(): string | null {
  if (process.env.JWT_SECRET) {
    return process.env.JWT_SECRET;
  }
  if (process.env.NODE_ENV === 'production') {
    return null;
  }
  return 'dev-fallback-secret-codepulse-key-management-32b';
}

function extractSocketToken(client: Socket): string | null {
  const authToken = client.handshake?.auth?.token as unknown;
  if (typeof authToken === 'string' && authToken.trim()) {
    return authToken.startsWith('Bearer ')
      ? authToken.slice(7).trim()
      : authToken.trim();
  }
  const authHeader = client.handshake?.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function verifySocketJwt(
  client: Socket,
): { sub: string; username?: string } | null {
  const token = extractSocketToken(client);
  const secret = resolveWsJwtSecret();
  if (!token || !secret) {
    return null;
  }
  try {
    const decoded = jwt.verify(token, secret);
    if (
      !decoded ||
      typeof decoded !== 'object' ||
      typeof decoded.sub !== 'string'
    ) {
      return null;
    }
    return {
      sub: decoded.sub,
      username:
        typeof decoded.username === 'string' ? decoded.username : undefined,
    };
  } catch {
    return null;
  }
}

@Injectable()
export class PtyWsJwtGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const client = context.switchToWs().getClient<Socket>();
    const data = client.data as AuthenticatedSocketData | undefined;
    if (data?.user?.sub) {
      return true;
    }
    const verified = verifySocketJwt(client);
    if (!verified) {
      throw new WsException('Unauthorized PTY socket connection');
    }
    client.data = {
      ...(client.data as Record<string, unknown>),
      user: verified,
    };
    return true;
  }
}

@WebSocketGateway({
  namespace: '/pty',
  cors: WS_CORS_OPTIONS,
})
export class PtyStreamGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(PtyStreamGateway.name);
  private sessions: Map<string, TerminalSession> = new Map();
  private readonly rateLimiter = new WsConnectionRateLimiter(
    'PtyStreamGateway',
    { windowMs: 10_000, maxEvents: 120, maxAbuseStrikes: 3 },
  );

  @WebSocketServer()
  server!: Server;

  handleConnection(client: Socket) {
    const user = authenticateWsHandshake(
      client,
      this.logger,
      'PtyStreamGateway',
      this.rateLimiter,
    );
    if (!user) {
      return;
    }
    this.logger.log(`PTY Client connected: ${client.id} (user: ${user.sub})`);
  }

  handleDisconnect(client: Socket) {
    this.rateLimiter.clear(client?.id);
    this.logger.log(`PTY Client disconnected: ${client.id}`);
    const session = Array.from(this.sessions.values()).find(
      (s) => s.socketId === client.id,
    );
    if (session) {
      this.sessions.delete(session.sessionId);
      this.logger.log(
        `Terminated ephemeral container session for ${session.sessionId}`,
      );
    }
  }

  @UseGuards(PtyWsJwtGuard, WsRateLimitGuard)
  @SubscribeMessage('pty:init')
  handleInit(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { userId?: string; sessionId?: string },
  ) {
    const authData = client.data as AuthenticatedSocketData | undefined;
    const authenticatedUserId = authData?.user?.sub;
    if (!authenticatedUserId) {
      throw new WsException('Unauthorized PTY session initialization');
    }
    const sessionId = payload?.sessionId || `pty-sess-${randomUUID()}`;
    const session: TerminalSession = {
      sessionId,
      socketId: client.id,
      userId: authenticatedUserId,
      containerId: `ephemeral-box-${randomBytes(4).toString('hex')}`,
      startedAt: Date.now(),
      lastActiveAt: Date.now(),
    };

    this.sessions.set(sessionId, session);
    client.emit('pty:ready', {
      sessionId,
      containerId: session.containerId,
      banner:
        'Connected to CodePulse Ephemeral PTY Sandbox (xterm.js WebGL)\r\n$ ',
    });
  }

  @UseGuards(PtyWsJwtGuard, WsRateLimitGuard)
  @SubscribeMessage('pty:input')
  handleInput(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { sessionId: string; data: string },
  ) {
    const session = this.sessions.get(payload.sessionId);
    if (!session || session.socketId !== client.id) return;
    session.lastActiveAt = Date.now();

    // Echo input back with simple carriage return execution demonstration
    if (payload.data === '\r') {
      client.emit('pty:output', {
        sessionId: payload.sessionId,
        data: '\r\n$ ',
      });
    } else {
      client.emit('pty:output', {
        sessionId: payload.sessionId,
        data: payload.data,
      });
    }
  }

  @UseGuards(PtyWsJwtGuard, WsRateLimitGuard)
  @SubscribeMessage('pty:resize')
  handleResize(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { sessionId: string; cols: number; rows: number },
  ) {
    const session = this.sessions.get(payload.sessionId);
    if (!session || session.socketId !== client.id) return;
    this.logger.debug(`Terminal resized: ${payload.cols}x${payload.rows}`);
  }
}
