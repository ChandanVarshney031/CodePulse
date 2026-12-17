import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ArrayMaxSize,
  ValidateNested,
} from 'class-validator';
import type { AttestationVerificationInput } from '../fido2-attestation.service';
import type { OpaEvaluationInput } from '../../../common/guards/opa-engine.service';

export class GitHubLoginDto {
  @ApiProperty({
    description: 'GitHub OAuth Authorization Code',
    example: 'gho_16C7e42F292c6912E7710c838347Ae178B4a',
  })
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiProperty({
    description: 'Anti-CSRF OAuth state token bound to the browser session cookie',
    example: 'N8pX2qR9vT4wZ7yB1cE5fH0jK3mN6pQ8sU2vX4yZ7aB0',
  })
  @IsString()
  @IsNotEmpty()
  state: string;
}

export class AuthResponseDto {
  @ApiProperty({ required: false, description: 'Short-lived JWT Access Token' })
  @IsOptional()
  @IsString()
  accessToken?: string;

  @ApiProperty({
    required: false,
    description: 'Rotating refresh token string',
  })
  @IsOptional()
  @IsString()
  refreshToken?: string;

  @ApiProperty({
    required: false,
    description: 'Access token expiration lifetime in seconds',
  })
  @IsOptional()
  expiresIn?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  user?: {
    id: string;
    username: string;
    name: string | null;
    email: string | null;
  };

  @ApiProperty({
    required: false,
    description:
      'Flag indicating multi-factor TOTP verification is required before full access token issuance',
  })
  @IsOptional()
  is2faRequired?: boolean;

  @ApiProperty({
    required: false,
    description:
      'Temporary 5-minute scoped JWT token to authorize 2FA code verification',
  })
  @IsOptional()
  @IsString()
  twoFactorToken?: string;
}

export class TwoFactorGenerateDto {
  @ApiProperty({
    required: false,
    description: 'User ID requesting 2FA secret generation',
  })
  @IsOptional()
  @IsString()
  userId?: string;
}

export class TwoFactorEnableDto {
  @ApiProperty({ required: false, description: 'User ID activating 2FA' })
  @IsOptional()
  @IsString()
  userId?: string;

  @ApiProperty({
    description: '6-digit TOTP passcode from Authenticator app',
    example: '123456',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{6}$/, { message: 'Verification code must be exactly 6 digits' })
  code: string;
}

export class TwoFactorVerifyDto {
  @ApiProperty({
    required: false,
    description: 'Temporary 2FA pending JWT token returned from initial login',
  })
  @IsOptional()
  @IsString()
  twoFactorToken?: string;

  @ApiProperty({
    required: false,
    description: 'User email if verifying directly with credentials',
  })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({
    description:
      '6-digit TOTP code or 8-character single-use emergency recovery code',
    example: '123456',
  })
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiProperty({
    required: false,
    description:
      'Device or browser client fingerprint string for session tracking',
  })
  @IsOptional()
  @IsString()
  deviceFingerprint?: string;
}

export class TwoFactorDisableDto {
  @ApiProperty({ required: false, description: 'User ID disabling 2FA' })
  @IsOptional()
  @IsString()
  userId?: string;

  @ApiProperty({ description: '6-digit TOTP passcode or backup recovery code' })
  @IsString()
  @IsNotEmpty()
  code: string;
}

export class RefreshTokenDto {
  @ApiProperty({
    required: false,
    description: 'Rotating refresh token (fallback when not supplied via httpOnly cookie)',
    example: 'd9b7f6c3a1e24567...',
  })
  @IsOptional()
  @IsString()
  refreshToken?: string;

  @ApiProperty({
    required: false,
    description:
      'Device or browser client fingerprint string for session tracking',
  })
  @IsOptional()
  @IsString()
  deviceFingerprint?: string;
}

export class LogoutDto {
  @ApiProperty({
    required: false,
    description:
      'Refresh token to revoke and blacklist along with its token family',
  })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class EmailPasswordDto {
  @ApiProperty({ example: 'developer@example.com' })
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;
}

export class RegisterDto extends EmailPasswordDto {
  @ApiProperty({ example: 'Ada Lovelace' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @Matches(/\S/, {
    message: 'Name must include at least one non-space character',
  })
  name: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  interests?: string[];
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'developer@example.com' })
  @IsEmail()
  @MaxLength(254)
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  token: string;

  @ApiProperty({ minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;
}

export class VerifyWebAuthnDto implements AttestationVerificationInput {
  @ApiProperty({ description: 'Expected WebAuthn origin URL' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  origin!: string;

  @ApiProperty({ description: 'Relying Party ID (domain)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  rpId!: string;

  @ApiProperty({ description: 'Base64-encoded WebAuthn clientDataJSON' })
  @IsString()
  @IsNotEmpty()
  clientDataJSON!: string;

  @ApiProperty({ description: 'Base64-encoded WebAuthn authenticatorData' })
  @IsString()
  @IsNotEmpty()
  authenticatorData!: string;

  @ApiPropertyOptional({ description: 'Optional base64 assertion signature' })
  @IsOptional()
  @IsString()
  signature?: string;

  @ApiPropertyOptional({
    description: 'Optional Authenticator Attestation GUID',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  aaguid?: string;
}

export class OpaUserDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  id!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  roles!: string[];

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  tenantId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;
}

export class OpaResourceDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  type!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  id?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  tenantId!: string;

  @ApiPropertyOptional({ enum: ['waiting', 'in_progress', 'completed'] })
  @IsOptional()
  @IsIn(['waiting', 'in_progress', 'completed'])
  battleState?: 'waiting' | 'in_progress' | 'completed';

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  participants?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;
}

export class OpaContextDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  clientIp!: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  ipWhitelist?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  timestamp?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  maintenanceWindow?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;
}

export class PreviewOpaDecisionDto implements OpaEvaluationInput {
  @ApiProperty({ type: OpaUserDto })
  @ValidateNested()
  @Type(() => OpaUserDto)
  user!: OpaUserDto;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  action!: string;

  @ApiProperty({ type: OpaResourceDto })
  @ValidateNested()
  @Type(() => OpaResourceDto)
  resource!: OpaResourceDto;

  @ApiProperty({ type: OpaContextDto })
  @ValidateNested()
  @Type(() => OpaContextDto)
  context!: OpaContextDto;
}
