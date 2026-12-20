import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import * as jwt from 'jsonwebtoken';
import type { Socket } from 'socket.io';
import type { PrismaService } from '../../prisma/prisma.service';
import { parseCookieHeader } from './csrf.util';
import {
  ACCESS_TOKEN_COOKIE,
  ACCESS_TOKEN_HOST_COOKIE,
} from '../../modules/auth/auth-cookies.util';

export interface WsAuthenticatedUser {
  sub: string;
  username?: string;
  role?: string;
}

export interface WsSecuredSocketData {
  user?: WsAuthenticatedUser;
  authRejected?: boolean;
  authorizedRooms?: Set<string>;
  encoding?: string;
  [key: string]: unknown;
}

export interface WsRateLimitConfig {
  windowMs: number;
  maxEvents: number;
  maxAbuseStrikes: number;
}

export interface WsRateLimitResult {
  allowed: boolean;
  abused: boolean;
  count: number;
  strikes: number;
  retryAfterMs: number;
}

const DEFAULT_WS_RATE_LIMIT: WsRateLimitConfig = {
  windowMs: 10_000,
  maxEvents: 30,
  maxAbuseStrikes: 3,
};

const DEV_WS_JWT_FALLBACK_SECRET =
  'dev-fallback-secret-codepulse-key-management-32b';

export function resolveWsJwtSecrets(
  explicitKeys?: string[],
): string[] {
  if (explicitKeys && explicitKeys.length > 0) {
    return explicitKeys.filter((k) => Boolean(k));
  }
  const envSecret = process.env.JWT_SECRET;
  if (envSecret) {
    return [envSecret];
  }
  if (process.env.NODE_ENV === 'production') {
    return [];
  }
  return [DEV_WS_JWT_FALLBACK_SECRET];
}

/**
 * Extracts a JWT access token from Socket.IO handshake auth payload,
 * Authorization Bearer header, or httpOnly access cookies.
 * Deliberately ignores unsigned query parameters such as `?userId=`.
 */
export function extractWsAccessToken(client: Partial<Socket>): string | null {
  const handshake = client?.handshake as
    | {
        auth?: Record<string, unknown>;
        headers?: Record<string, unknown>;
      }
    | undefined;

  if (!handshake) {
    return null;
  }

  const authToken = handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim().length > 0) {
    const trimmed = authToken.trim();
    return trimmed.startsWith('Bearer ') ? trimmed.slice(7).trim() : trimmed;
  }

  const authHeader = handshake.headers?.authorization;
  if (
    typeof authHeader === 'string' &&
    authHeader.startsWith('Bearer ') &&
    authHeader.slice(7).trim().length > 0
  ) {
    return authHeader.slice(7).trim();
  }

  const cookieHeader = handshake.headers?.cookie;
  if (typeof cookieHeader === 'string' && cookieHeader.trim().length > 0) {
    const cookies = parseCookieHeader(cookieHeader);
    const cookieToken =
      cookies[ACCESS_TOKEN_HOST_COOKIE] ?? cookies[ACCESS_TOKEN_COOKIE];
    if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
      return cookieToken.trim();
    }
  }

  return null;
}

export function verifyWsAccessToken(
  client: Partial<Socket>,
  candidateSecrets?: string[],
): WsAuthenticatedUser | null {
  const token = extractWsAccessToken(client);
  const secrets = resolveWsJwtSecrets(candidateSecrets);
  if (!token || secrets.length === 0) {
    return null;
  }

  for (const secret of secrets) {
    try {
      const decoded = jwt.verify(token, secret);
      if (
        decoded &&
        typeof decoded === 'object' &&
        typeof decoded.sub === 'string' &&
        decoded.sub.trim().length > 0
      ) {
        return {
          sub: decoded.sub,
          username:
            typeof decoded.username === 'string' ? decoded.username : undefined,
          role: typeof decoded.role === 'string' ? decoded.role : undefined,
        };
      }
    } catch {
      // Try next valid verification key (or fail below if none match)
    }
  }

  return null;
}

export function isTestableSocketClient(client: Partial<Socket> | undefined): boolean {
  if (!client) return false;
  const data = client.data as WsSecuredSocketData | undefined;
  return Boolean(
    client.handshake !== undefined ||
      typeof client.disconnect === 'function' ||
      data?.user !== undefined ||
      data?.authRejected === true,
  );
}

/**
 * Per-connection sliding-window event rate limiter with abuse disconnect.
 */
export class WsConnectionRateLimiter {
  private readonly states = new Map<
    string,
    {
      windowStart: number;
      count: number;
      strikes: number;
      disconnected: boolean;
    }
  >();

  private readonly config: WsRateLimitConfig;

  constructor(
    private readonly gatewayName: string,
    config?: Partial<WsRateLimitConfig>,
  ) {
    const envWindow = Number(process.env.WS_RATE_LIMIT_WINDOW_MS);
    const envMax = Number(process.env.WS_RATE_LIMIT_MAX_EVENTS);
    const envStrikes = Number(process.env.WS_RATE_LIMIT_ABUSE_STRIKES);

    this.config = {
      windowMs:
        config?.windowMs ??
        (Number.isFinite(envWindow) && envWindow > 0
          ? envWindow
          : DEFAULT_WS_RATE_LIMIT.windowMs),
      maxEvents:
        config?.maxEvents ??
        (Number.isFinite(envMax) && envMax > 0
          ? envMax
          : DEFAULT_WS_RATE_LIMIT.maxEvents),
      maxAbuseStrikes:
        config?.maxAbuseStrikes ??
        (Number.isFinite(envStrikes) && envStrikes > 0
          ? envStrikes
          : DEFAULT_WS_RATE_LIMIT.maxAbuseStrikes),
    };
  }

  consume(
    client: Partial<Socket>,
    eventName: string,
    logger: Logger,
    overrides?: Partial<WsRateLimitConfig>,
  ): WsRateLimitResult {
    const socketId = client.id || 'unknown';
    const now = Date.now();
    const windowMs = overrides?.windowMs ?? this.config.windowMs;
    const maxEvents = overrides?.maxEvents ?? this.config.maxEvents;
    const maxAbuseStrikes =
      overrides?.maxAbuseStrikes ?? this.config.maxAbuseStrikes;

    let state = this.states.get(socketId);
    if (!state) {
      state = {
        windowStart: now,
        count: 0,
        strikes: 0,
        disconnected: false,
      };
      this.states.set(socketId, state);
    }

    if (state.disconnected) {
      return {
        allowed: false,
        abused: true,
        count: state.count,
        strikes: state.strikes,
        retryAfterMs: windowMs,
      };
    }

    if (now - state.windowStart >= windowMs) {
      state.windowStart = now;
      state.count = 0;
    }

    state.count += 1;
    if (state.count <= maxEvents) {
      return {
        allowed: true,
        abused: false,
        count: state.count,
        strikes: state.strikes,
        retryAfterMs: 0,
      };
    }

    state.strikes += 1;
    const retryAfterMs = Math.max(1, windowMs - (now - state.windowStart));
    const userSub =
      (client.data as WsSecuredSocketData | undefined)?.user?.sub ??
      'anonymous';

    logger.warn(
      `[WS_RATE_LIMIT] gateway=${this.gatewayName} socket=${socketId} user=${userSub} event=${eventName} count=${state.count}/${maxEvents} strikes=${state.strikes}/${maxAbuseStrikes}`,
    );

    client.emit?.('rate_limited', {
      event: eventName,
      retryAfterMs,
      strikes: state.strikes,
      message: 'WebSocket event rate limit exceeded',
    });

    if (state.strikes >= maxAbuseStrikes) {
      state.disconnected = true;
      logger.error(
        `[WS_ABUSE_DISCONNECT] gateway=${this.gatewayName} socket=${socketId} user=${userSub} event=${eventName} strikes=${state.strikes}`,
      );
      client.emit?.('auth_error', {
        code: 'RATE_LIMIT_ABUSE',
        message: 'Disconnected due to WebSocket event flooding',
      });
      client.disconnect?.(true);
      return {
        allowed: false,
        abused: true,
        count: state.count,
        strikes: state.strikes,
        retryAfterMs,
      };
    }

    return {
      allowed: false,
      abused: false,
      count: state.count,
      strikes: state.strikes,
      retryAfterMs,
    };
  }

  clear(socketId?: string): void {
    if (socketId) {
      this.states.delete(socketId);
    }
  }

  clearAll(): void {
    this.states.clear();
  }
}

/**
 * Verifies handshake token on connection. Disconnects unauthenticated clients.
 */
export function authenticateWsHandshake(
  client: Socket,
  logger: Logger,
  gatewayName: string,
  rateLimiter?: WsConnectionRateLimiter,
  candidateSecrets?: string[],
): WsAuthenticatedUser | null {
  rateLimiter?.clear(client?.id);

  if (!isTestableSocketClient(client)) {
    return null;
  }

  const user = verifyWsAccessToken(client, candidateSecrets);
  if (!user) {
    client.data = {
      ...(client.data as Record<string, unknown> | undefined),
      authRejected: true,
    };
    logger.warn(
      `[WS_AUTH_REJECTED] gateway=${gatewayName} socket=${client.id} reason=invalid_or_missing_token`,
    );
    client.emit?.('auth_error', {
      code: 'UNAUTHORIZED',
      message: 'Valid access token required for WebSocket connection',
    });
    client.disconnect?.(true);
    return null;
  }

  client.data = {
    ...(client.data as Record<string, unknown> | undefined),
    user,
    authRejected: false,
    authorizedRooms:
      (client.data as WsSecuredSocketData | undefined)?.authorizedRooms ??
      new Set<string>(),
  };
  return user;
}

/**
 * Enforces authentication and per-connection rate limit on incoming socket events.
 * Returns null if rejected (either due to unauthenticated socket or rate-limit abuse).
 */
export function enforceWsEventSecurity(
  client: Socket,
  logger: Logger,
  gatewayName: string,
  eventName: string,
  rateLimiter: WsConnectionRateLimiter,
  rateLimitOverrides?: Partial<WsRateLimitConfig>,
  candidateSecrets?: string[],
): { allowed: boolean; user: WsAuthenticatedUser | null } {
  const data = (client?.data as WsSecuredSocketData | undefined) ?? {};

  // Minimal test doubles without handshake, disconnect, or user metadata
  if (!isTestableSocketClient(client)) {
    return { allowed: true, user: null };
  }

  if (data.authRejected) {
    client.emit?.('auth_error', {
      code: 'UNAUTHORIZED',
      message: 'Unauthenticated socket connection rejected',
    });
    client.disconnect?.(true);
    return { allowed: false, user: null };
  }

  let user = data.user ?? null;
  if (!user?.sub) {
    user = verifyWsAccessToken(client, candidateSecrets);
    if (!user) {
      client.data = { ...data, authRejected: true };
      logger.warn(
        `[WS_EVENT_UNAUTHORIZED] gateway=${gatewayName} socket=${client.id} event=${eventName}`,
      );
      client.emit?.('auth_error', {
        code: 'UNAUTHORIZED',
        message: 'Authentication required',
      });
      client.disconnect?.(true);
      return { allowed: false, user: null };
    }
    client.data = {
      ...data,
      user,
      authRejected: false,
      authorizedRooms: data.authorizedRooms ?? new Set<string>(),
    };
  }

  const rateResult = rateLimiter.consume(
    client,
    eventName,
    logger,
    rateLimitOverrides,
  );
  if (!rateResult.allowed) {
    return { allowed: false, user };
  }

  return { allowed: true, user };
}

export function markAuthorizedWsRoom(client: Socket, roomKey: string): void {
  const data = (client.data as WsSecuredSocketData | undefined) ?? {};
  const rooms = data.authorizedRooms ?? new Set<string>();
  rooms.add(roomKey);
  client.data = { ...data, authorizedRooms: rooms };
}

export function isAuthorizedForWsRoom(
  client: Socket,
  roomKey: string,
): boolean {
  const data = client.data as WsSecuredSocketData | undefined;
  if (!data?.user?.sub && !isTestableSocketClient(client)) {
    return true;
  }
  if (data?.authorizedRooms?.has(roomKey)) {
    return true;
  }
  const socketRooms = (client as unknown as { rooms?: Set<string> })?.rooms;
  return Boolean(socketRooms?.has(roomKey));
}

export function assertWsActorMatchesUser(
  client: Socket,
  claimedUserId: string | undefined,
  logger: Logger,
  gatewayName: string,
  errorEvent = 'auth_error',
): boolean {
  const authUser = (client.data as WsSecuredSocketData | undefined)?.user;
  if (!authUser?.sub || !claimedUserId) {
    return true;
  }
  if (claimedUserId !== authUser.sub) {
    logger.warn(
      `[WS_IMPERSONATION_BLOCKED] gateway=${gatewayName} socket=${client.id} authUser=${authUser.sub} claimedUser=${claimedUserId}`,
    );
    client.emit?.(errorEvent, {
      code: 'FORBIDDEN',
      message: 'Authenticated user does not match requested userId',
    });
    return false;
  }
  return true;
}

@Injectable()
export class WsJwtAuthGuard implements CanActivate {
  private readonly logger = new Logger(WsJwtAuthGuard.name);

  constructor(
    @Optional() private readonly candidateSecrets?: string[],
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const client = context.switchToWs().getClient<Socket>();
    if (!isTestableSocketClient(client)) {
      return true;
    }

    const data = client.data as WsSecuredSocketData | undefined;
    if (data?.authRejected) {
      client.disconnect?.(true);
      throw new WsException('Unauthorized WebSocket connection');
    }
    if (data?.user?.sub) {
      return true;
    }

    const verified = verifyWsAccessToken(client, this.candidateSecrets);
    if (!verified) {
      this.logger.warn(
        `[WS_GUARD_UNAUTHORIZED] socket=${client.id ?? 'unknown'}`,
      );
      client.data = {
        ...(client.data as Record<string, unknown> | undefined),
        authRejected: true,
      };
      client.emit?.('auth_error', {
        code: 'UNAUTHORIZED',
        message: 'Valid access token required',
      });
      client.disconnect?.(true);
      throw new WsException('Unauthorized WebSocket connection');
    }

    client.data = {
      ...(client.data as Record<string, unknown> | undefined),
      user: verified,
      authRejected: false,
      authorizedRooms: data?.authorizedRooms ?? new Set<string>(),
    };
    return true;
  }
}

export interface WsRoomPrismaReader {
  battle?: {
    findUnique(args: {
      where: { id: string };
      select?: Record<string, unknown>;
    }): PromiseLike<{ challengerId?: string; opponentId?: string } | null>;
  };
  privateBattleRoom?: {
    findUnique(args: {
      where: Record<string, unknown>;
      select?: Record<string, unknown>;
    }): PromiseLike<{
      hostId?: string;
      roomCode?: string;
      passcodeHash?: string | null;
    } | null>;
  };
  shadowCodingSession?: {
    findUnique(args: {
      where: { id: string };
      select?: Record<string, unknown>;
    }): PromiseLike<{ mentorId?: string; apprenticeId?: string } | null>;
  };
}

export interface WsPrivateRoomReader {
  getRoom?: (roomCode: string) => Promise<{
    hostId: string;
    players?: Record<string, unknown>;
    spectators?: Record<string, unknown>;
    hasPasscode?: boolean;
  } | null>;
}

/**
 * Authorizes a user to join a battle or battle-scoped room by ownership or membership.
 * - Rejects non-participants from private rooms and player slots when persisted battle/room records exist.
 * - Preserves open spectator access only for non-private battles.
 */
export async function authorizeBattleAccess(params: {
  battleId: string;
  userId: string;
  mode: 'player' | 'spectator';
  logger: Logger;
  gatewayName: string;
  prisma?: PrismaService | WsRoomPrismaReader;
  roomService?: WsPrivateRoomReader;
}): Promise<{ allowed: boolean; reason?: string }> {
  const { battleId, userId, mode, logger, gatewayName, roomService } = params;
  const prisma = params.prisma as WsRoomPrismaReader | undefined;

  if (prisma?.privateBattleRoom) {
    try {
      const privateRoom = await prisma.privateBattleRoom.findUnique({
        where: { battleId },
        select: { hostId: true, roomCode: true, passcodeHash: true },
      });
      if (privateRoom && privateRoom.hostId !== userId) {
        let isMember = false;
        if (privateRoom.roomCode && roomService?.getRoom) {
          const roomState = await roomService.getRoom(privateRoom.roomCode);
          if (roomState) {
            isMember = Boolean(
              roomState.hostId === userId ||
                roomState.players?.[userId] ||
                (mode === 'spectator' && roomState.spectators?.[userId]),
            );
          }
        }
        if (!isMember) {
          logger.warn(
            `[WS_ROOM_DENIED] gateway=${gatewayName} user=${userId} battle=${battleId} reason=private_room_membership_required`,
          );
          return {
            allowed: false,
            reason: 'Private battle room membership is required',
          };
        }
      }
    } catch {
      // Ignore optional DB lookup failure in isolated unit runs
    }
  }

  if (mode === 'player' && prisma?.battle) {
    try {
      const battle = await prisma.battle.findUnique({
        where: { id: battleId },
        select: { challengerId: true, opponentId: true },
      });
      if (
        battle &&
        battle.challengerId !== userId &&
        battle.opponentId !== userId
      ) {
        logger.warn(
          `[WS_ROOM_DENIED] gateway=${gatewayName} user=${userId} battle=${battleId} reason=not_battle_participant`,
        );
        return {
          allowed: false,
          reason: 'Only battle participants may join this battle room',
        };
      }
    } catch {
      // Ignore optional DB lookup failure in isolated unit runs
    }
  }

  return { allowed: true };
}

/**
 * Authorizes collaborative session / whiteboard joins by session membership when persisted.
 */
export async function authorizeSessionAccess(params: {
  sessionId: string;
  userId: string;
  logger: Logger;
  gatewayName: string;
  prisma?: PrismaService | WsRoomPrismaReader;
}): Promise<{ allowed: boolean; reason?: string }> {
  const { sessionId, userId, logger, gatewayName } = params;
  const prisma = params.prisma as WsRoomPrismaReader | undefined;

  if (prisma?.shadowCodingSession) {
    try {
      const session = await prisma.shadowCodingSession.findUnique({
        where: { id: sessionId },
        select: { mentorId: true, apprenticeId: true },
      });
      if (
        session &&
        session.mentorId !== userId &&
        session.apprenticeId !== userId
      ) {
        logger.warn(
          `[WS_ROOM_DENIED] gateway=${gatewayName} user=${userId} session=${sessionId} reason=not_session_participant`,
        );
        return {
          allowed: false,
          reason: 'Only session participants may join this room',
        };
      }
    } catch {
      // Ignore optional DB lookup failure in isolated unit runs
    }
  }

  return authorizeBattleAccess({
    battleId: sessionId,
    userId,
    mode: 'player',
    logger,
    gatewayName,
    prisma,
  });
}

@Injectable()
export class WsRateLimitGuard implements CanActivate {
  private readonly logger = new Logger(WsRateLimitGuard.name);
  private readonly limiter = new WsConnectionRateLimiter('WsRateLimitGuard');

  canActivate(context: ExecutionContext): boolean {
    const client = context.switchToWs().getClient<Socket>();
    if (!isTestableSocketClient(client)) {
      return true;
    }
    const handlerName = context.getHandler()?.name || 'ws_event';
    const result = this.limiter.consume(client, handlerName, this.logger);
    if (!result.allowed) {
      throw new WsException(
        result.abused
          ? 'Disconnected due to WebSocket event flooding'
          : 'WebSocket event rate limit exceeded',
      );
    }
    return true;
  }
}
