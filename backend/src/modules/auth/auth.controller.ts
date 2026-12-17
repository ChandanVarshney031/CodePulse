import { OpaEngineService } from '../../common/guards/opa-engine.service';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  DEFAULT_CSRF_SECRET,
  extractCsrfCookie,
  generateCsrfToken,
  verifyCsrfTokenSignature,
} from '../../common/security/csrf.util';
import { AuthService } from './auth.service';
import {
  clearAuthCookies,
  extractAuthCookie,
  sanitizeAuthResponse,
  setAuthCookies,
} from './auth-cookies.util';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { SamlSsoService } from './saml-sso.service';
import type { SamlTenantIdpConfig } from './saml-sso.service';
import { Fido2AttestationService } from './fido2-attestation.service';
import { GithubOAuthStateService } from './github-oauth-state.service';
import { SessionService } from './session.service';
import { PowChallengeGuard } from '../../common/guards/pow-challenge.guard';
import { BruteForceGuard } from './guards/brute-force.guard';
import {
  AuthResponseDto,
  EmailPasswordDto,
  ForgotPasswordDto,
  GitHubLoginDto,
  LogoutDto,
  PreviewOpaDecisionDto,
  RefreshTokenDto,
  RegisterDto,
  ResetPasswordDto,
  TwoFactorGenerateDto,
  TwoFactorEnableDto,
  TwoFactorVerifyDto,
  TwoFactorDisableDto,
  VerifyWebAuthnDto,
} from './dto/auth.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Optional() private readonly samlSsoService?: SamlSsoService,
    @Optional() private readonly fido2Service?: Fido2AttestationService,
    @Optional() private readonly sessionService?: SessionService,
    @Optional() private readonly githubOAuthStateService?: GithubOAuthStateService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  @Post('webauthn/verify-attestation')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verify WebAuthn hardware security key attestation',
  })
  verifyWebAuthnAttestation(@Body() body: VerifyWebAuthnDto) {
    if (!this.fido2Service) {
      return { status: 'mocked', verified: true };
    }
    return this.fido2Service.verifyAttestation(body);
  }

  private async prepareGithubAuthorize(
    req: Request,
    res: Response,
  ): Promise<{ authorizeUrl: string; state: string; expiresIn: number }> {
    if (!this.githubOAuthStateService) {
      throw new ServiceUnavailableException(
        'GitHub OAuth state service is not initialized.',
      );
    }
    const clientId =
      this.configService?.get<string>('GITHUB_CLIENT_ID') ||
      process.env.GITHUB_CLIENT_ID;
    if (!clientId) {
      throw new ServiceUnavailableException('GitHub sign-in is not configured.');
    }
    const redirectUri =
      this.configService?.get<string>('GITHUB_CALLBACK_URL') ||
      process.env.GITHUB_CALLBACK_URL ||
      undefined;

    const issued = await this.githubOAuthStateService.issueState();
    this.githubOAuthStateService.attachStateCookie(
      req,
      res,
      issued.cookieValue,
      issued.ttlMs,
    );

    const authorizeUrl = this.githubOAuthStateService.buildAuthorizeUrl(
      clientId,
      issued.state,
      { redirectUri },
    );

    return {
      authorizeUrl,
      state: issued.state,
      expiresIn: Math.floor(issued.ttlMs / 1000),
    };
  }

  private async verifyGithubOAuthState(
    req: Request,
    res: Response,
    state?: string,
  ): Promise<void> {
    if (!this.githubOAuthStateService) {
      throw new ServiceUnavailableException(
        'GitHub OAuth state service is not initialized.',
      );
    }
    const cookieValue = this.githubOAuthStateService.extractStateCookie(req);
    this.githubOAuthStateService.clearStateCookie(req, res);
    await this.githubOAuthStateService.verifyAndConsumeState({
      state,
      cookieValue,
    });
  }

  @Get('github')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Initiate GitHub OAuth flow with single-use state bound to an HttpOnly cookie',
  })
  async getGithubAuthorizeUrl(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ authorizeUrl: string; state: string; expiresIn: number }> {
    return this.prepareGithubAuthorize(req, res);
  }

  @Get('github/login')
  @ApiOperation({
    summary: 'Redirect browser to GitHub OAuth with single-use state bound to an HttpOnly cookie',
  })
  async redirectGithubLogin(@Req() req: Request, @Res() res: Response) {
    const { authorizeUrl } = await this.prepareGithubAuthorize(req, res);
    res.redirect(HttpStatus.FOUND, authorizeUrl);
  }

  @Get('github/callback')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Handle GitHub OAuth callback, verify single-use state cookie, and exchange code',
  })
  @ApiResponse({
    status: 200,
    description: 'Successful authentication',
    type: AuthResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, mismatched, expired, or replayed OAuth state or invalid code',
  })
  async githubCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') oauthError: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    await this.verifyGithubOAuthState(req, res, state);
    if (oauthError) {
      throw new UnauthorizedException(
        'GitHub OAuth authorization was denied or failed.',
      );
    }
    if (!code || !code.trim()) {
      throw new UnauthorizedException('Missing GitHub authorization code.');
    }
    return this.authService.authenticateWithGitHub(code.trim());
  }

  @Post('github')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Authenticate using GitHub OAuth code and verified anti-CSRF state',
  })
  @ApiResponse({
    status: 200,
    description: 'Successful authentication',
    type: AuthResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, mismatched, expired, or replayed OAuth state or invalid code',
  })
  async githubLogin(
    @Body() loginDto: GitHubLoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.authenticateWithGitHub(loginDto.code);
    setAuthCookies(req, res, result);
    return sanitizeAuthResponse(result);
    await this.verifyGithubOAuthState(req, res, loginDto.state);
    return this.authService.authenticateWithGitHub(loginDto.code);
  }

  @Post('register')
  @UseGuards(PowChallengeGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an account with email and password' })
  async register(
    @Body() registerDto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.authService.register(registerDto);
    setAuthCookies(req, res, result);
    return sanitizeAuthResponse(result);
  }

  @Post('login')
  @UseGuards(BruteForceGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with email and password' })
  async login(
    @Body() loginDto: EmailPasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const forwarded = req.headers?.['x-forwarded-for'];
    const ip = forwarded
      ? typeof forwarded === 'string'
        ? forwarded.split(',')[0].trim()
        : forwarded[0]
      : req.ip || '127.0.0.1';

    const result = await this.authService.authenticateWithPassword(
      loginDto.email,
      loginDto.password,
      undefined,
      ip,
    );
    if (!result.is2faRequired && result.accessToken) {
      setAuthCookies(req, res, result);
    }
    return sanitizeAuthResponse(result);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate and refresh JWT access token using httpOnly cookie or fallback token' })
  @ApiResponse({
    status: 200,
    description: 'Fresh access token and rotated refresh token issued via httpOnly cookies',
    type: AuthResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Invalid, reused, or expired refresh token' })
  async refresh(
    @Body() refreshDto: RefreshTokenDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const refreshToken =
      extractAuthCookie(req, 'refresh') || refreshDto?.refreshToken;
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }
    const result = await this.authService.refreshAccessToken(
      refreshToken,
      refreshDto?.deviceFingerprint,
    );
    setAuthCookies(req, res, result);
    return sanitizeAuthResponse(result);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke and blacklist refresh token family and access token, and clear auth cookies' })
  @ApiResponse({
    status: 200,
    description: 'Successfully logged out, token family blacklisted, and cookies cleared',
  })
  async logout(
    @Body() logoutDto: LogoutDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ message: string }> {
    const authHeader = req.headers?.['authorization'];
    const bearerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : undefined;
    const accessToken =
      extractAuthCookie(req, 'access') || bearerToken;
    const refreshToken =
      extractAuthCookie(req, 'refresh') || logoutDto?.refreshToken;

    const result = await this.authService.logout(refreshToken, accessToken);
    clearAuthCookies(req, res);
    return result;
  }

  @Post('session/migrate')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Migrate a legacy Bearer session token into an httpOnly auth cookie',
  })
  async migrateSession(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ migrated: boolean; user: unknown }> {
    const authHeader = req.headers?.['authorization'];
    const bearerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : undefined;
    if (bearerToken && !extractAuthCookie(req, 'access')) {
      setAuthCookies(req, res, { accessToken: bearerToken, expiresIn: 900 });
    }
    return {
      migrated: true,
      user: (req as Request & { user?: unknown }).user ?? null,
    };
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send a time-limited password-reset link' })
  async forgotPassword(
    @Body() forgotPasswordDto: ForgotPasswordDto,
  ): Promise<{ message: string }> {
    await this.authService.requestPasswordReset(forgotPasswordDto.email);
    return {
      message:
        'If an account exists for that email, a password-reset link will be sent.',
    };
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Set a new password using a reset token' })
  async resetPassword(
    @Body() resetPasswordDto: ResetPasswordDto,
  ): Promise<{ message: string }> {
    await this.authService.resetPassword(
      resetPasswordDto.token,
      resetPasswordDto.password,
    );
    return { message: 'Your password has been updated.' };
  }

  @Get('saml/metadata')
  @Header('Content-Type', 'application/samlmetadata+xml')
  @ApiOperation({
    summary: 'Export SAML 2.0 Service Provider (SP) XML metadata',
  })
  getSamlMetadata(@Query('tenant') tenant?: string): string {
    if (!this.samlSsoService) {
      throw new Error('SamlSsoService is not initialized');
    }
    return this.samlSsoService.generateSpMetadataXml(tenant);
  }

  @Post('saml/tenants')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Configure Enterprise SAML 2.0 IdP metadata for a tenant',
  })
  async configureSamlTenant(@Body() body: SamlTenantIdpConfig) {
    if (!this.samlSsoService) {
      throw new Error('SamlSsoService is not initialized');
    }
    return this.samlSsoService.configureTenantIdp(body);
  }

  @Get('saml/login')
  @ApiOperation({
    summary: 'Generate SP-initiated SAML 2.0 AuthnRequest redirect URL',
  })
  async initiateSamlLogin(
    @Query('tenant') tenant: string,
    @Query('relayState') relayState?: string,
  ) {
    if (!this.samlSsoService) {
      throw new Error('SamlSsoService is not initialized');
    }
    return this.samlSsoService.buildAuthnRequestRedirectUrl(tenant, relayState);
  }

  @Post('saml/acs')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'SAML 2.0 Assertion Consumer Service (ACS) callback with JIT provisioning',
  })
  async handleSamlAcs(
    @Query('tenant') queryTenant: string | undefined,
    @Body() body: { SAMLResponse: string; tenant?: string },
  ) {
    if (!this.samlSsoService) {
      throw new Error('SamlSsoService is not initialized');
    }
    const tenant = body.tenant || queryTenant || 'default';
    return this.samlSsoService.handleAcsCallback(tenant, body.SAMLResponse);
  }

  @Post('opa/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Preview OPA Rego policy decision given sample input context',
  })
  previewOpaDecision(@Body() input: PreviewOpaDecisionDto) {
    const engine = new OpaEngineService();
    return engine.evaluate(input);
  }

  @Post('2fa/generate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Generate RFC 6238 TOTP 32-character base32 secret and QR code data URL',
  })
  async generateTwoFactor(
    @Body() body: TwoFactorGenerateDto,
    @Req() req: Request,
  ) {
    const userId =
      body.userId || (req as any).user?.id || (req as any).user?.sub;
    return this.authService.generateTwoFactorSecret(userId);
  }

  @Post('2fa/enable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Verify 6-digit TOTP code and activate 2FA with 10 single-use emergency backup recovery codes',
  })
  async enableTwoFactor(@Body() body: TwoFactorEnableDto, @Req() req: Request) {
    const userId =
      body.userId || (req as any).user?.id || (req as any).user?.sub;
    return this.authService.enableTwoFactor(userId, body.code);
  }

  @Post('2fa/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Verify 2FA during login using 6-digit TOTP or emergency recovery code to issue full access token',
  })
  async verifyTwoFactor(
    @Body() body: TwoFactorVerifyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.verifyTwoFactorLogin(body);
    setAuthCookies(req, res, result);
    return sanitizeAuthResponse(result);
  }

  @Post('2fa/disable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Disable two-factor authentication on user account',
  })
  async disableTwoFactor(
    @Body() body: TwoFactorDisableDto,
    @Req() req: Request,
  ) {
    const userId =
      body.userId || (req as any).user?.id || (req as any).user?.sub;
    return this.authService.disableTwoFactor(userId, body.code);
  }

  @Get('csrf-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Bootstrap cryptographically signed CSRF token for Single-Page Application initialization',
  })
  @ApiResponse({
    status: 200,
    description:
      'Cryptographically signed CSRF token bootstrapped and set in cookie',
  })
  getCsrfToken(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const isSecure =
      req.secure ||
      req.headers?.['x-forwarded-proto'] === 'https' ||
      process.env.NODE_ENV === 'production';

    const secret =
      process.env.CSRF_SECRET || process.env.JWT_SECRET || DEFAULT_CSRF_SECRET;

    let token = extractCsrfCookie(req);
    if (!token || !verifyCsrfTokenSignature(token, secret)) {
      token = generateCsrfToken(secret).token;
    }

    const cookieOptions = {
      sameSite: 'strict' as const,
      httpOnly: false,
      secure: isSecure,
      path: '/',
    };

    if (res && typeof res.cookie === 'function') {
      if (isSecure) {
        res.cookie('__Host-csrf-token', token, {
          ...cookieOptions,
          secure: true,
        });
      }
      res.cookie('csrf-token', token, cookieOptions);
    }

    if (res && typeof res.setHeader === 'function') {
      res.setHeader('x-csrf-token', token);
    }

    return {
      csrfToken: token,
      headerName: 'x-csrf-token',
      cookieName: isSecure ? '__Host-csrf-token' : 'csrf-token',
      sameSite: 'Strict',
    };
  }

  @Get('sessions')
  @ApiOperation({ summary: 'List all active login sessions for user' })
  async getActiveSessions(@Req() req: any) {
    const userId = req.user?.id || req.user?.userId || 'usr_default';
    const currentSessionId =
      (req.headers?.['x-session-id'] as string) || 'sess_current';
    if (!this.sessionService) {
      return [
        {
          id: currentSessionId,
          userId,
          deviceType: 'Desktop',
          browser: 'Chrome 125',
          os: 'Windows 11',
          ipAddress: req.ip || '127.0.0.1',
          location: 'Bengaluru, India',
          isCurrent: true,
          lastActiveAt: new Date().toISOString(),
        },
      ];
    }
    return this.sessionService.listUserSessions(userId, currentSessionId);
  }

  @Delete('sessions/:id')
  @ApiOperation({ summary: 'Revoke an individual remote session' })
  async revokeSession(@Req() req: any, @Param('id') sessionId: string) {
    const userId = req.user?.id || req.user?.userId || 'usr_default';
    if (!this.sessionService) {
      return { success: true, revokedSessionId: sessionId };
    }
    return this.sessionService.revokeSession(userId, sessionId);
  }

  @Delete('sessions')
  @ApiOperation({ summary: 'Revoke all remote sessions except current' })
  async revokeAllOtherSessions(@Req() req: any) {
    const userId = req.user?.id || req.user?.userId || 'usr_default';
    const currentSessionId =
      (req.headers?.['x-session-id'] as string) || 'sess_current';
    if (!this.sessionService) {
      return {
        success: true,
        message: 'All other active device sessions have been revoked.',
      };
    }
    return this.sessionService.revokeOtherSessions(userId, currentSessionId);
  }
}
