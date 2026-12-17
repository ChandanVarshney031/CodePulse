import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsIn,
  IsInt,
  Min,
  Max,
  MaxLength,
  MinLength,
  Matches,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateGuildDto {
  @ApiProperty({ description: 'Guild Name', example: 'OpenSource Avengers' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(32)
  name: string;

  @ApiProperty({
    description: 'Guild unique URL slug',
    example: 'opensource-avengers',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-z0-9-]+$/, {
    message:
      'Slug can only contain lowercase alphanumeric characters and hyphens',
  })
  slug: string;

  @ApiProperty({ description: 'Short 3-5 character clan tag', example: 'OPEN' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(6)
  tag: string;

  @ApiPropertyOptional({ description: 'Mission statement or description' })
  @IsString()
  @IsOptional()
  @MaxLength(256)
  description?: string;

  @ApiPropertyOptional({ description: 'Guild avatar URL' })
  @IsString()
  @IsOptional()
  avatarUrl?: string;

  @ApiPropertyOptional({ description: 'Guild banner background URL' })
  @IsString()
  @IsOptional()
  bannerUrl?: string;

  @ApiPropertyOptional({
    description: 'Whether guild is invite-only',
    default: false,
  })
  @IsBoolean()
  @IsOptional()
  isPrivate?: boolean;
}

export class UpdateMemberRoleDto {
  @ApiProperty({ enum: ['ADMIN', 'MEMBER'], description: 'New role to assign' })
  @IsString()
  @IsNotEmpty()
  role: 'ADMIN' | 'MEMBER';
}

export class CreateGuildInviteDto {
  @ApiPropertyOptional({ description: 'Expiration in hours', default: 24 })
  @IsOptional()
  expiresInHours?: number;

  @ApiPropertyOptional({ description: 'Maximum uses allowed', default: 5 })
  @IsOptional()
  maxUses?: number;
}

export class JoinGuildDto {
  @ApiPropertyOptional({ description: 'Invite code for private guilds' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  inviteCode?: string;
}

export class RecordConquestDto {
  @ApiProperty({
    description: 'Target territory node key',
    example: 'ts-citadel',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  nodeKey!: string;

  @ApiProperty({ description: 'Guild identifier' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  guildId!: string;

  @ApiProperty({ description: 'Guild display name' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  guildName!: string;

  @ApiProperty({
    enum: ['BATTLE_VICTORY', 'MERGED_PR'],
    description: 'Conquest point source',
  })
  @IsIn(['BATTLE_VICTORY', 'MERGED_PR'])
  source!: 'BATTLE_VICTORY' | 'MERGED_PR';

  @ApiPropertyOptional({
    description: 'Optional conquest points override',
    minimum: 1,
    maximum: 1000,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  points?: number;
}

export class UpsertRosterMemberDto {
  @ApiProperty({ description: 'Target member user ID' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  userId!: string;

  @ApiProperty({ description: 'Target member username' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  username!: string;

  @ApiProperty({
    enum: ['LEADER', 'OFFICER', 'MEMBER'],
    description: 'Roster role',
  })
  @IsIn(['LEADER', 'OFFICER', 'MEMBER'])
  role!: 'LEADER' | 'OFFICER' | 'MEMBER';

  @ApiProperty({ description: 'Points contributed to guild', minimum: 0 })
  @IsInt()
  @Min(0)
  contributedPoints!: number;
}

export class PostClanChatDto {
  @ApiProperty({ description: 'Clan chat message content' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  message!: string;

  @ApiPropertyOptional({ description: 'Optional sender display name' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  senderName?: string;
}
