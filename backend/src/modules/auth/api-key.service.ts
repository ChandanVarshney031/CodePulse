import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateApiKeyDto,
  ApiKeyResponseDto,
  ApiKeyListItemDto,
} from './dto/api-key.dto';

@Injectable()
export class ApiKeyService {
  public static readonly MAX_RATE_LIMIT = 100_000;
  private readonly logger = new Logger(ApiKeyService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Generates a cryptographically secure API key with prefix `cp_live_<random_bytes>`.
   * Stored as a SHA-256 hash. The raw key is returned ONLY ONCE upon creation.
   */
  async createApiKey(
    userId: string,
    dto: CreateApiKeyDto,
  ): Promise<ApiKeyResponseDto> {
    const trimmedName = typeof dto?.name === 'string' ? dto.name.trim() : '';
    if (!trimmedName) {
      throw new BadRequestException('API key name is required');
    }

    let expiresAt: Date | null = null;
    if (dto.expiresAt !== undefined && dto.expiresAt !== null && dto.expiresAt !== '') {
      const parsedDate = new Date(dto.expiresAt);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new BadRequestException('Invalid expiresAt date format');
      }
      expiresAt = parsedDate;
    }

    const requestedRateLimit = dto.rateLimit;
    let rateLimit = 1000;
    if (requestedRateLimit !== undefined && requestedRateLimit !== null) {
      if (
        typeof requestedRateLimit !== 'number' ||
        !Number.isFinite(requestedRateLimit) ||
        requestedRateLimit <= 0
      ) {
        throw new BadRequestException('rateLimit must be a positive finite number');
      }
      rateLimit = Math.min(ApiKeyService.MAX_RATE_LIMIT, Math.floor(requestedRateLimit));
    }

    // Generate 24 random bytes (48 hex characters) -> total raw key length: 56 chars (> 40 chars)
    const randomHex = crypto.randomBytes(24).toString('hex');
    const rawKey = `cp_live_${randomHex}`;
    const keyPrefix = rawKey.substring(0, 16); // e.g. cp_live_a1b2c3d4
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');

    const scopes =
      Array.isArray(dto.scopes) && dto.scopes.length > 0 ? dto.scopes : ['read:analytics'];

    const created = await this.prisma.apiKey.create({
      data: {
        name: trimmedName,
        keyHash,
        keyPrefix,
        scopes,
        rateLimit,
        expiresAt,
        userId,
      },
    });

    return {
      id: created.id,
      name: created.name,
      key: rawKey,
      keyPrefix: created.keyPrefix,
      scopes: created.scopes,
      rateLimit: created.rateLimit,
      expiresAt: created.expiresAt,
      createdAt: created.createdAt,
    };
  }

  /**
   * Lists all active API keys for a developer user.
   * Returns metadata only (masked keyPrefix, scopes, lastUsedAt, expiresAt).
   * Plaintext keys and hashes are never exposed.
   */
  async listApiKeys(userId: string): Promise<ApiKeyListItemDto[]> {
    const keys = await this.prisma.apiKey.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        scopes: true,
        rateLimit: true,
        expiresAt: true,
        lastUsedAt: true,
        requestCount: true,
        createdAt: true,
      },
    });

    return keys;
  }

  /**
   * Revokes (deletes) an API key belonging to the user.
   */
  async revokeApiKey(
    userId: string,
    id: string,
  ): Promise<{ success: boolean; message: string }> {
    const key = await this.prisma.apiKey.findFirst({
      where: { id, userId },
    });

    if (!key) {
      throw new NotFoundException('API key not found or does not belong to user');
    }

    await this.prisma.apiKey.delete({
      where: { id },
    });

    return {
      success: true,
      message: 'API key revoked successfully',
    };
  }

  /**
   * Validates a raw API key:
   * 1. Checks prefix cp_live_
   * 2. Hashes via SHA-256 and searches database
   * 3. Checks expiration
   * 4. Validates requested scopes against key permissions
   * 5. Asynchronously increments requestCount & updates lastUsedAt without blocking response
   */
  async validateKey(rawKey: string, requiredScopes: string[] = []): Promise<any> {
    if (!rawKey || typeof rawKey !== 'string' || !rawKey.startsWith('cp_live_')) {
      throw new UnauthorizedException('Invalid API key format. Key must start with cp_live_');
    }

    if (rawKey.length < 32) {
      throw new UnauthorizedException('Invalid API key length');
    }

    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');

    const apiKey = await this.prisma.apiKey.findUnique({
      where: { keyHash },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            email: true,
            organizationRole: true,
          },
        },
      },
    });

    if (!apiKey) {
      throw new UnauthorizedException('Invalid or unrecognized API key');
    }

    if (apiKey.expiresAt && new Date() > new Date(apiKey.expiresAt)) {
      throw new UnauthorizedException('API key has expired');
    }

    // Check scope permissions
    if (requiredScopes && requiredScopes.length > 0) {
      const grantedScopes = Array.isArray(apiKey.scopes) ? apiKey.scopes : [];
      const hasAllScopes = requiredScopes.every(
        (required) =>
          grantedScopes.includes('*') ||
          grantedScopes.includes('admin:*') ||
          grantedScopes.includes(required),
      );

      if (!hasAllScopes) {
        throw new ForbiddenException(
          `Insufficient permissions for this API key. Required scopes: [${requiredScopes.join(', ')}]`,
        );
      }
    }

    // Asynchronous non-blocking update of lastUsedAt and request counter
    this.updateKeyMetrics(apiKey.id);

    return apiKey;
  }

  /**
   * Non-blocking background update for request counter and lastUsedAt timestamp.
   */
  private updateKeyMetrics(keyId: string): void {
    this.prisma.apiKey
      .update({
        where: { id: keyId },
        data: {
          lastUsedAt: new Date(),
          requestCount: { increment: 1 },
        },
      })
      .catch((err: any) => {
        this.logger.warn(
          `Failed to asynchronously update API key metrics for ${keyId}: ${err?.message}`,
        );
      });
  }
}

