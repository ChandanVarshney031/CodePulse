import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { parseCookieHeader } from '../../common/security/csrf.util';
import { RedisService } from '../../common/redis/redis.service';
import { PrismaService } from '../../prisma/prisma.service';

export const DISCORD_OAUTH_STATE_COOKIE = 'discord_oauth_state';
export const DISCORD_OAUTH_STATE_HOST_COOKIE = '__Host-discord_oauth_state';
export const DEFAULT_DISCORD_OAUTH_STATE_TTL_MS = 5 * 60 * 1000;
const DEV_FALLBACK_STATE_SECRET = 'dev-only-discord-oauth-state-secret';
const DISCORD_API_BASE = 'https://discord.com/api/v10';
const DISCORD_AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';

export interface DiscordUserIdentity {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
}

export interface IssuedDiscordOAuthState {
  state: string;
  cookieValue: string;
  expiresAt: number;
  ttlMs: number;
}

interface PendingDiscordStateRecord {
  userId: string;
  expiresAt: number;
}

interface SignedStateCookiePayload {
  stateHash: string;
  userId: string;
  exp: number;
}

export interface DiscordLinkStatus {
  linked: boolean;
  discordUserId?: string;
  discordUsername?: string;
  discordGlobalName?: string | null;
  discordAvatar?: string | null;
  linkedAt?: string;
}

@Injectable()
export class DiscordOAuthService {
  private readonly pendingStates = new Map<string, PendingDiscordStateRecord>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly configService?: ConfigService,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  private getConfig(key: string): string | undefined {
    const fromService = this.configService?.get<string>(key);
    return fromService !== undefined ? fromService : process.env[key];
  }

  private resolveSecret(): string {
    const configured =
      this.getConfig('DISCORD_OAUTH_STATE_SECRET') ||
      this.getConfig('JWT_SECRET');
    if (configured && configured.trim().length > 0) {
      return configured.trim();
    }
    if (this.getConfig('NODE_ENV') === 'production') {
      throw new Error(
        'DISCORD_OAUTH_STATE_SECRET or JWT_SECRET must be configured in production.',
      );
    }
    return DEV_FALLBACK_STATE_SECRET;
  }

  private resolveTtlMs(overrideTtlMs?: number): number {
    if (
      typeof overrideTtlMs === 'number' &&
      Number.isFinite(overrideTtlMs) &&
      overrideTtlMs > 0
    ) {
      return Math.floor(overrideTtlMs);
    }
    const configured = Number(this.getConfig('DISCORD_OAUTH_STATE_TTL_MS'));
    if (Number.isFinite(configured) && configured > 0) {
      return Math.floor(configured);
    }
    return DEFAULT_DISCORD_OAUTH_STATE_TTL_MS;
  }

  resolveFrontendUrl(): string {
    return (
      this.getConfig('FRONTEND_URL') ||
      this.getConfig('NEXT_PUBLIC_APP_URL') ||
      'http://localhost:3000'
    ).replace(/\/+$/, '');
  }

  private resolveCallbackUrl(): string {
    const configured = this.getConfig('DISCORD_CALLBACK_URL');
    if (configured && configured.trim().length > 0) {
      return configured.trim();
    }
    const port = this.getConfig('PORT') || '3001';
    return `http://localhost:${port}/api/v1/integrations/discord/oauth/callback`;
  }

  private hashState(state: string): string {
    return createHash('sha256').update(state, 'utf8').digest('base64url');
  }

  private constantTimeEquals(a: string, b: string): boolean {
    const aBuf = Buffer.from(a, 'utf8');
    const bBuf = Buffer.from(b, 'utf8');
    if (aBuf.length !== bBuf.length) {
      return false;
    }
    return timingSafeEqual(aBuf, bBuf);
  }

  private signCookiePayload(payload: SignedStateCookiePayload): string {
    const secret = this.resolveSecret();
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const sig = createHmac('sha256', secret)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  private verifyCookiePayload(
    cookieValue: string,
  ): SignedStateCookiePayload | null {
    const parts = cookieValue.split('.');
    if (parts.length !== 2) {
      return null;
    }
    const [encoded, sig] = parts;
    if (!encoded || !sig) {
      return null;
    }
    const expectedSig = createHmac('sha256', this.resolveSecret())
      .update(encoded)
      .digest('base64url');
    if (!this.constantTimeEquals(sig, expectedSig)) {
      return null;
    }
    try {
      const parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as Partial<SignedStateCookiePayload>;
      if (
        typeof parsed.stateHash !== 'string' ||
        typeof parsed.userId !== 'string' ||
        typeof parsed.exp !== 'number'
      ) {
        return null;
      }
      return {
        stateHash: parsed.stateHash,
        userId: parsed.userId,
        exp: parsed.exp,
      };
    } catch {
      return null;
    }
  }

  private isHttpsRequest(req: Request): boolean {
    return Boolean(
      req.secure ||
        req.headers?.['x-forwarded-proto'] === 'https' ||
        this.getConfig('NODE_ENV') === 'production',
    );
  }

  private stateRedisKey(stateHash: string): string {
    return `oauth:discord:state:${stateHash}`;
  }

  private pruneExpiredMemoryStates(now: number): void {
    for (const [key, entry] of this.pendingStates.entries()) {
      if (entry.expiresAt <= now) {
        this.pendingStates.delete(key);
      }
    }
  }

  private async storePendingState(
    stateHash: string,
    userId: string,
    expiresAt: number,
    ttlMs: number,
  ): Promise<void> {
    const now = Date.now();
    this.pruneExpiredMemoryStates(now);
    const redis = this.redisService?.getClient();
    if (redis) {
      try {
        await redis.set(
          this.stateRedisKey(stateHash),
          JSON.stringify({ userId, expiresAt }),
          'PX',
          ttlMs,
        );
        return;
      } catch {
        // Fallback to local single-use store when Redis is unavailable
      }
    }
    this.pendingStates.set(stateHash, { userId, expiresAt });
  }

  private async consumePendingState(
    stateHash: string,
  ): Promise<PendingDiscordStateRecord | null> {
    const now = Date.now();
    this.pruneExpiredMemoryStates(now);
    const redis = this.redisService?.getClient();
    if (redis) {
      try {
        const key = this.stateRedisKey(stateHash);
        const raw = await redis.getdel(key);
        if (raw) {
          const parsed = JSON.parse(raw) as PendingDiscordStateRecord;
          if (parsed.expiresAt > now) {
            return parsed;
          }
          return null;
        }
      } catch {
        // Fallback to local store
      }
    }

    const entry = this.pendingStates.get(stateHash);
    if (!entry) {
      return null;
    }
    this.pendingStates.delete(stateHash);
    if (entry.expiresAt <= now) {
      return null;
    }
    return entry;
  }

  async issueState(
    userId: string,
    overrideTtlMs?: number,
  ): Promise<IssuedDiscordOAuthState> {
    if (!userId || !userId.trim()) {
      throw new UnauthorizedException('Authentication is required.');
    }
    const ttlMs = this.resolveTtlMs(overrideTtlMs);
    const state = randomBytes(32).toString('base64url');
    const stateHash = this.hashState(state);
    const expiresAt = Date.now() + ttlMs;

    await this.storePendingState(stateHash, userId, expiresAt, ttlMs);
    const cookieValue = this.signCookiePayload({
      stateHash,
      userId,
      exp: expiresAt,
    });

    return {
      state,
      cookieValue,
      expiresAt,
      ttlMs,
    };
  }

  attachStateCookie(
    req: Request,
    res: Response,
    cookieValue: string,
    ttlMs: number,
  ): void {
    const isSecure = this.isHttpsRequest(req);
    const cookieOptions = {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: isSecure,
      path: '/',
      maxAge: ttlMs,
    };

    if (typeof res.cookie === 'function') {
      if (isSecure) {
        res.cookie(DISCORD_OAUTH_STATE_HOST_COOKIE, cookieValue, {
          ...cookieOptions,
          secure: true,
        });
      }
      res.cookie(DISCORD_OAUTH_STATE_COOKIE, cookieValue, cookieOptions);
    }
  }

  extractStateCookie(req: Request): string | undefined {
    const reqCookies = (req as Request & { cookies?: Record<string, string> })
      .cookies;
    if (reqCookies) {
      if (reqCookies[DISCORD_OAUTH_STATE_HOST_COOKIE]) {
        return reqCookies[DISCORD_OAUTH_STATE_HOST_COOKIE];
      }
      if (reqCookies[DISCORD_OAUTH_STATE_COOKIE]) {
        return reqCookies[DISCORD_OAUTH_STATE_COOKIE];
      }
    }
    const parsed = parseCookieHeader(req.headers?.cookie);
    return (
      parsed[DISCORD_OAUTH_STATE_HOST_COOKIE] ||
      parsed[DISCORD_OAUTH_STATE_COOKIE]
    );
  }

  clearStateCookie(req: Request, res: Response): void {
    if (typeof res.clearCookie !== 'function') {
      return;
    }
    const isSecure = this.isHttpsRequest(req);
    const clearOptions = {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: isSecure,
      path: '/',
    };
    res.clearCookie(DISCORD_OAUTH_STATE_COOKIE, clearOptions);
    if (isSecure) {
      res.clearCookie(DISCORD_OAUTH_STATE_HOST_COOKIE, {
        ...clearOptions,
        secure: true,
      });
    }
  }

  buildAuthorizeUrl(state: string): string {
    const clientId = this.getConfig('DISCORD_CLIENT_ID');
    if (!clientId || !clientId.trim()) {
      throw new ServiceUnavailableException(
        'Discord OAuth is not configured on this server.',
      );
    }
    const url = new URL(DISCORD_AUTHORIZE_URL);
    url.searchParams.set('client_id', clientId.trim());
    url.searchParams.set('redirect_uri', this.resolveCallbackUrl());
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'identify');
    url.searchParams.set('state', state);
    url.searchParams.set('prompt', 'consent');
    return url.toString();
  }

  async verifyAndConsumeState(params: {
    state?: string;
    cookieValue?: string;
    expectedUserId?: string;
  }): Promise<{ userId: string }> {
    const trimmedState = params.state?.trim();
    if (!trimmedState) {
      throw new UnauthorizedException(
        'Missing Discord OAuth state parameter.',
      );
    }
    if (!params.cookieValue) {
      throw new UnauthorizedException(
        'Missing Discord OAuth state cookie. Please restart linking from Settings.',
      );
    }

    const cookiePayload = this.verifyCookiePayload(params.cookieValue);
    if (!cookiePayload) {
      throw new UnauthorizedException('Invalid Discord OAuth state cookie.');
    }

    if (cookiePayload.exp <= Date.now()) {
      await this.consumePendingState(cookiePayload.stateHash);
      throw new UnauthorizedException(
        'Discord OAuth state has expired. Please try linking again.',
      );
    }

    const presentedHash = this.hashState(trimmedState);
    if (!this.constantTimeEquals(presentedHash, cookiePayload.stateHash)) {
      throw new UnauthorizedException(
        'Discord OAuth state mismatch detected. Request rejected.',
      );
    }

    const consumed = await this.consumePendingState(presentedHash);
    if (!consumed) {
      throw new UnauthorizedException(
        'Discord OAuth state is invalid, expired, or has already been used.',
      );
    }

    if (
      params.expectedUserId &&
      consumed.userId !== params.expectedUserId
    ) {
      throw new UnauthorizedException(
        'Discord OAuth state does not belong to the signed-in user.',
      );
    }

    return { userId: consumed.userId };
  }

  async exchangeCodeForDiscordUser(
    code: string,
  ): Promise<DiscordUserIdentity> {
    const clientId = this.getConfig('DISCORD_CLIENT_ID');
    const clientSecret = this.getConfig('DISCORD_CLIENT_SECRET');
    if (!clientId || !clientSecret) {
      throw new ServiceUnavailableException(
        'Discord OAuth credentials are not configured on this server.',
      );
    }

    const body = new URLSearchParams({
      client_id: clientId.trim(),
      client_secret: clientSecret.trim(),
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.resolveCallbackUrl(),
    });

    const tokenResponse = await fetch(`${DISCORD_API_BASE}/oauth2/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (!tokenResponse.ok) {
      throw new UnauthorizedException(
        'Failed to exchange Discord authorization code.',
      );
    }

    const tokenPayload = (await tokenResponse.json()) as {
      access_token?: string;
    };
    if (!tokenPayload.access_token) {
      throw new UnauthorizedException('Discord OAuth did not return a token.');
    }

    const userResponse = await fetch(`${DISCORD_API_BASE}/users/@me`, {
      headers: {
        Authorization: `Bearer ${tokenPayload.access_token}`,
      },
    });

    if (!userResponse.ok) {
      throw new UnauthorizedException('Failed to fetch Discord user profile.');
    }

    const discordUser = (await userResponse.json()) as Partial<DiscordUserIdentity>;
    if (!discordUser.id || !discordUser.username) {
      throw new UnauthorizedException('Incomplete Discord profile returned.');
    }

    return {
      id: discordUser.id,
      username: discordUser.username,
      global_name: discordUser.global_name ?? null,
      avatar: discordUser.avatar ?? null,
    };
  }

  async linkDiscordIdentity(
    userId: string,
    identity: DiscordUserIdentity,
  ): Promise<DiscordLinkStatus> {
    const existingByDiscordId = await this.prisma.discordLink.findUnique({
      where: { discordUserId: identity.id },
    });

    if (existingByDiscordId && existingByDiscordId.userId !== userId) {
      throw new ConflictException(
        'This Discord account is already linked to another CodePulse user.',
      );
    }

    const saved = await this.prisma.discordLink.upsert({
      where: { userId },
      create: {
        userId,
        discordUserId: identity.id,
        discordUsername: identity.username,
        discordGlobalName: identity.global_name ?? null,
        discordAvatar: identity.avatar ?? null,
      },
      update: {
        discordUserId: identity.id,
        discordUsername: identity.username,
        discordGlobalName: identity.global_name ?? null,
        discordAvatar: identity.avatar ?? null,
      },
    });

    return {
      linked: true,
      discordUserId: saved.discordUserId,
      discordUsername: saved.discordUsername,
      discordGlobalName: saved.discordGlobalName,
      discordAvatar: saved.discordAvatar,
      linkedAt: saved.linkedAt.toISOString(),
    };
  }

  async completeOAuthCallback(params: {
    req: Request;
    res: Response;
    code?: string;
    state?: string;
    expectedUserId?: string;
  }): Promise<DiscordLinkStatus> {
    const cookieValue = this.extractStateCookie(params.req);
    this.clearStateCookie(params.req, params.res);

    const { userId } = await this.verifyAndConsumeState({
      state: params.state,
      cookieValue,
      expectedUserId: params.expectedUserId,
    });

    const trimmedCode = params.code?.trim();
    if (!trimmedCode) {
      throw new BadRequestException('Missing Discord authorization code.');
    }

    const identity = await this.exchangeCodeForDiscordUser(trimmedCode);
    return this.linkDiscordIdentity(userId, identity);
  }

  async getLinkStatus(userId: string): Promise<DiscordLinkStatus> {
    const link = await this.prisma.discordLink.findUnique({
      where: { userId },
    });
    if (!link) {
      return { linked: false };
    }
    return {
      linked: true,
      discordUserId: link.discordUserId,
      discordUsername: link.discordUsername,
      discordGlobalName: link.discordGlobalName,
      discordAvatar: link.discordAvatar,
      linkedAt: link.linkedAt.toISOString(),
    };
  }

  async revokeLink(userId: string): Promise<{ linked: false; revoked: boolean }> {
    const result = await this.prisma.discordLink.deleteMany({
      where: { userId },
    });
    return {
      linked: false,
      revoked: result.count > 0,
    };
  }

  async lookupByDiscordUserId(discordUserId: string) {
    const trimmed = discordUserId?.trim();
    if (!trimmed || !/^\d{15,22}$/.test(trimmed)) {
      throw new BadRequestException('Invalid Discord user ID.');
    }

    const frontendUrl = this.resolveFrontendUrl();
    const linkUrl = `${frontendUrl}/settings?tab=integrations`;

    const link = await this.prisma.discordLink.findUnique({
      where: { discordUserId: trimmed },
      include: {
        user: {
          include: {
            rating: true,
            stats: true,
            battleRating: true,
            languages: {
              orderBy: { percentage: 'desc' },
              take: 5,
            },
          },
        },
      },
    });

    if (!link || !link.user || link.user.deletedAt) {
      return {
        linked: false,
        discordUserId: trimmed,
        message: `Discord user is not linked to a CodePulse account. Link your account at ${linkUrl}`,
        linkUrl,
      };
    }

    const u = link.user;
    return {
      linked: true,
      discordUserId: link.discordUserId,
      discordUsername: link.discordUsername,
      profileUrl: `${frontendUrl}/profile/${encodeURIComponent(u.username)}`,
      user: {
        id: u.id,
        username: u.username,
        name: u.name,
        avatar: u.avatar,
        bio: u.bio,
        joinedAt: u.joinedAt,
        rating: u.rating
          ? {
              overall: u.rating.overall,
              level: u.rating.level,
              xp: u.rating.xp,
              xpToNextLevel: u.rating.xpToNextLevel,
              rank: u.rating.rank,
              totalDevelopers: u.rating.totalDevelopers,
              tier: u.rating.tier,
              growthScore: u.rating.growthScore,
            }
          : null,
        stats: u.stats
          ? {
              totalCommits: u.stats.totalCommits,
              totalPRs: u.stats.totalPRs,
              totalIssues: u.stats.totalIssues,
              totalReviews: u.stats.totalReviews,
              totalStars: u.stats.totalStars,
              totalForks: u.stats.totalForks,
              totalRepos: u.stats.totalRepos,
              followers: u.stats.followers,
              streak: u.stats.streak,
              longestStreak: u.stats.longestStreak,
            }
          : null,
        battleRating: u.battleRating
          ? {
              elo: u.battleRating.elo,
              seasonNumber: u.battleRating.seasonNumber,
            }
          : null,
        languages: (u.languages || []).map((lang) => ({
          name: lang.name,
          percentage: lang.percentage,
          color: lang.color,
        })),
      },
    };
  }
}
