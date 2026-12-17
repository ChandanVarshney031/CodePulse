import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateGuildDto, UpdateMemberRoleDto } from './dto/guilds.dto';

export interface GuildDeveloperRating {
  userId: string;
  level: number;
  xp: number;
}

export interface GuildMemberRecord {
  id?: string;
  guildId: string;
  userId: string;
  role: string;
  xpContributed?: number;
}

export interface GuildInviteRecord {
  id: string;
  guildId: string;
  inviteCode: string;
  expiresAt: Date;
  usesCount: number;
  maxUses: number;
}

export interface GuildRecord {
  id: string;
  name: string;
  slug: string;
  tag: string;
  description?: string | null;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  isPrivate: boolean;
  ownerId: string;
  totalXp: number;
  level: number;
  maxMembers: number;
  members?: GuildMemberRecord[];
}

interface GuildTxAdapter {
  developerRating: {
    update(args: {
      where: { userId: string };
      data: { xp: { decrement: number } };
    }): Promise<GuildDeveloperRating>;
  };
  xpTransaction: {
    create(args: {
      data: {
        userId: string;
        amount: number;
        source: string;
        description: string;
      };
    }): Promise<unknown>;
  };
  guild: {
    create(args: {
      data: {
        name: string;
        slug: string;
        tag: string;
        description?: string;
        avatarUrl?: string;
        bannerUrl?: string;
        isPrivate: boolean;
        ownerId: string;
        totalXp: number;
        level: number;
      };
    }): Promise<GuildRecord>;
  };
  guildMember: {
    create(args: {
      data: {
        guildId: string;
        userId: string;
        role: string;
        xpContributed?: number;
      };
    }): Promise<GuildMemberRecord>;
  };
}

interface GuildPrismaAdapter {
  developerRating: {
    findUnique(args: {
      where: { userId: string };
    }): Promise<GuildDeveloperRating | null>;
  };
  guild: {
    findUnique(args: {
      where: { slug?: string; id?: string };
      include?: Record<string, unknown>;
    }): Promise<GuildRecord | null>;
  };
  guildInvite: {
    findUnique(args: {
      where: { inviteCode: string };
    }): Promise<GuildInviteRecord | null>;
    update(args: {
      where: { id: string };
      data: { usesCount: { increment: number } };
    }): Promise<GuildInviteRecord>;
  };
  guildMember: {
    create(args: {
      data: {
        guildId: string;
        userId: string;
        role: string;
      };
    }): Promise<GuildMemberRecord>;
    findUnique(args: {
      where: { guildId_userId: { guildId: string; userId: string } };
    }): Promise<GuildMemberRecord | null>;
    update(args: {
      where: { guildId_userId: { guildId: string; userId: string } };
      data: { role: UpdateMemberRoleDto['role'] };
    }): Promise<GuildMemberRecord>;
    delete(args: {
      where: { guildId_userId: { guildId: string; userId: string } };
    }): Promise<GuildMemberRecord>;
  };
  $transaction<T>(fn: (tx: GuildTxAdapter) => Promise<T>): Promise<T>;
}

@Injectable()
export class GuildsService {
  constructor(private readonly prisma: PrismaService) {}

  private get db(): GuildPrismaAdapter {
    return this.prisma as unknown as GuildPrismaAdapter;
  }

  async createGuild(userId: string, dto: CreateGuildDto) {
    // Verify user level >= 5 and rating exists
    const rating = await this.db.developerRating.findUnique({
      where: { userId },
    });

    if (!rating || rating.level < 5) {
      throw new BadRequestException(
        'Creating a guild requires reaching Developer Level 5 or higher',
      );
    }

    if (rating.xp < 250) {
      throw new BadRequestException(
        'Creating a guild requires at least 250 XP fee',
      );
    }

    // Check slug uniqueness
    const existing = await this.db.guild.findUnique({
      where: { slug: dto.slug.toLowerCase() },
    });
    if (existing) {
      throw new BadRequestException('A guild with this slug already exists');
    }

    return this.db.$transaction(async (tx: GuildTxAdapter) => {
      // Deduct 250 XP fee
      await tx.developerRating.update({
        where: { userId },
        data: { xp: { decrement: 250 } },
      });

      // Record transaction
      await tx.xpTransaction.create({
        data: {
          userId,
          amount: -250,
          source: 'GUILD_CREATION',
          description: `Created guild [${dto.tag.toUpperCase()}] ${dto.name}`,
        },
      });

      // Create Guild
      const guild = await tx.guild.create({
        data: {
          name: dto.name,
          slug: dto.slug.toLowerCase(),
          tag: dto.tag.toUpperCase(),
          description: dto.description,
          avatarUrl: dto.avatarUrl,
          bannerUrl: dto.bannerUrl,
          isPrivate: dto.isPrivate || false,
          ownerId: userId,
          totalXp: 250,
          level: 1,
        },
      });

      // Add Creator as OWNER
      await tx.guildMember.create({
        data: {
          guildId: guild.id,
          userId,
          role: 'OWNER',
          xpContributed: 250,
        },
      });

      return guild;
    });
  }

  async getGuildBySlug(slug: string) {
    const guild = await this.db.guild.findUnique({
      where: { slug: slug.toLowerCase() },
      include: {
        owner: {
          select: { id: true, username: true, name: true, avatar: true },
        },
        members: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
                name: true,
                avatar: true,
                rating: true,
              },
            },
          },
          orderBy: { xpContributed: 'desc' },
        },
      },
    });

    if (!guild) {
      throw new NotFoundException(`Guild '${slug}' not found`);
    }

    return guild;
  }

  async joinGuild(guildId: string, userId: string, inviteCode?: string) {
    const guild = await this.db.guild.findUnique({
      where: { id: guildId },
      include: { members: true },
    });

    if (!guild) {
      throw new NotFoundException('Guild not found');
    }

    const members = guild.members ?? [];
    if (members.length >= guild.maxMembers) {
      throw new BadRequestException(
        'Guild has reached maximum member capacity',
      );
    }

    const alreadyMember = members.some(
      (m: GuildMemberRecord) => m.userId === userId,
    );
    if (alreadyMember) {
      throw new BadRequestException('You are already a member of this guild');
    }

    if (guild.isPrivate) {
      if (!inviteCode) {
        throw new ForbiddenException(
          'This guild is private. Valid invite code required.',
        );
      }
      const invite = await this.db.guildInvite.findUnique({
        where: { inviteCode },
      });
      if (
        !invite ||
        invite.guildId !== guildId ||
        invite.expiresAt < new Date() ||
        invite.usesCount >= invite.maxUses
      ) {
        throw new BadRequestException('Invalid or expired invite code');
      }

      await this.db.guildInvite.update({
        where: { id: invite.id },
        data: { usesCount: { increment: 1 } },
      });
    }

    return this.db.guildMember.create({
      data: {
        guildId,
        userId,
        role: 'MEMBER',
      },
    });
  }

  async updateMemberRole(
    guildId: string,
    actorId: string,
    targetUserId: string,
    dto: UpdateMemberRoleDto,
  ) {
    const actorMembership = await this.db.guildMember.findUnique({
      where: { guildId_userId: { guildId, userId: actorId } },
    });

    if (!actorMembership || actorMembership.role !== 'OWNER') {
      throw new ForbiddenException('Only guild owners can modify member roles');
    }

    if (actorId === targetUserId) {
      throw new BadRequestException('Cannot modify your own owner role');
    }

    return this.db.guildMember.update({
      where: { guildId_userId: { guildId, userId: targetUserId } },
      data: { role: dto.role },
    });
  }

  async assertMembership(
    guildId: string,
    userId: string,
    allowedRoles?: string[],
  ): Promise<GuildMemberRecord> {
    const membership = await this.db.guildMember.findUnique({
      where: { guildId_userId: { guildId, userId } },
    });
    if (!membership) {
      throw new ForbiddenException('You must be a member of this guild');
    }
    if (allowedRoles && !allowedRoles.includes(membership.role)) {
      throw new ForbiddenException(
        'Insufficient guild permissions for this operation',
      );
    }
    return membership;
  }

  async kickMember(guildId: string, actorId: string, targetUserId: string) {
    const actorMembership = await this.db.guildMember.findUnique({
      where: { guildId_userId: { guildId, userId: actorId } },
    });

    if (
      !actorMembership ||
      (actorMembership.role !== 'OWNER' && actorMembership.role !== 'ADMIN')
    ) {
      throw new ForbiddenException(
        'Insufficient permissions to remove members',
      );
    }

    if (actorId === targetUserId) {
      throw new BadRequestException('Guild owners cannot kick themselves');
    }

    return this.db.guildMember.delete({
      where: { guildId_userId: { guildId, userId: targetUserId } },
    });
  }
}
