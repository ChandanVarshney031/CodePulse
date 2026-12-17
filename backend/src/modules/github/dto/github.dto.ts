import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import type { GitCommitPayload } from '../commit-verifier.service';

export class SyncGitHubProfileDto {
  @ApiProperty({
    description: 'The GitHub username to sync',
    example: 'torvalds',
  })
  @IsString()
  @IsNotEmpty()
  username: string;
}

export class GitHubQueryDto {
  @ApiPropertyOptional({
    description:
      'Force cache invalidation and fetch fresh data from GitHub API',
    example: false,
    default: false,
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true || value === '1')
  @IsBoolean()
  force?: boolean;

  @ApiPropertyOptional({
    description: 'Alias for force; force fresh fetch from GitHub API',
    example: false,
    default: false,
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true || value === '1')
  @IsBoolean()
  refresh?: boolean;
}

export class GitHubDeveloperQueryDto extends GitHubQueryDto {
  @ApiPropertyOptional({
    description:
      'The GitHub username when querying via query string parameters',
    example: 'torvalds',
  })
  @IsOptional()
  @IsString()
  username?: string;
}

export class CommitActorDto {
  @ApiProperty({ description: 'Actor full name', example: 'Linus Torvalds' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @ApiProperty({
    description: 'Actor email address',
    example: 'torvalds@linux-foundation.org',
  })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({
    description: 'ISO-8601 commit timestamp',
    example: '2026-12-16T10:00:00Z',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  date!: string;
}

export class VerifyCommitSignatureDto implements GitCommitPayload {
  @ApiProperty({ description: 'Git commit SHA hash' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  sha!: string;

  @ApiProperty({ description: 'Git tree SHA hash' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  tree!: string;

  @ApiProperty({ description: 'Parent commit SHA hashes', type: [String] })
  @IsArray()
  @IsString({ each: true })
  parents!: string[];

  @ApiProperty({ type: CommitActorDto })
  @ValidateNested()
  @Type(() => CommitActorDto)
  author!: CommitActorDto;

  @ApiProperty({ type: CommitActorDto })
  @ValidateNested()
  @Type(() => CommitActorDto)
  committer!: CommitActorDto;

  @ApiProperty({ description: 'Commit message' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20000)
  message!: string;

  @ApiPropertyOptional({
    description: 'Optional raw git commit object payload',
  })
  @IsOptional()
  @IsString()
  rawPayload?: string;

  @ApiPropertyOptional({
    description: 'PGP armored signature block or Sigstore JSON bundle',
  })
  @IsOptional()
  @IsString()
  signature?: string;
}
