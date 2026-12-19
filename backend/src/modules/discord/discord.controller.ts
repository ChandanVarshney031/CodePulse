import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsNotEmpty, IsString } from 'class-validator';
import type { Request, Response } from 'express';
import { SkipCsrf } from '../../common/decorators/skip-csrf.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  DiscordOAuthService,
  type DiscordLinkStatus,
} from './discord-oauth.service';

export class CompleteDiscordOAuthDto {
  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsString()
  @IsNotEmpty()
  state!: string;
}

@ApiTags('discord')
@Controller('integrations/discord')
export class DiscordController {
  constructor(private readonly discordOAuthService: DiscordOAuthService) {}

  @Get('status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get Discord link status for the signed-in user' })
  async getStatus(
    @Req() req: { user: { id: string } },
  ): Promise<DiscordLinkStatus> {
    return this.discordOAuthService.getLinkStatus(req.user.id);
  }

  @Get('oauth/url')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Generate Discord OAuth authorization URL with single-use CSRF state cookie',
  })
  async getOAuthUrl(
    @Req() req: Request & { user: { id: string } },
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ authorizeUrl: string; state: string; expiresIn: number }> {
    const issued = await this.discordOAuthService.issueState(req.user.id);
    this.discordOAuthService.attachStateCookie(
      req,
      res,
      issued.cookieValue,
      issued.ttlMs,
    );
    const authorizeUrl = this.discordOAuthService.buildAuthorizeUrl(
      issued.state,
    );
    return {
      authorizeUrl,
      state: issued.state,
      expiresIn: Math.floor(issued.ttlMs / 1000),
    };
  }

  @Get('oauth/login')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Redirect signed-in user to Discord OAuth authorize' })
  async redirectToDiscord(
    @Req() req: Request & { user: { id: string } },
    @Res() res: Response,
  ): Promise<void> {
    const issued = await this.discordOAuthService.issueState(req.user.id);
    this.discordOAuthService.attachStateCookie(
      req,
      res,
      issued.cookieValue,
      issued.ttlMs,
    );
    const authorizeUrl = this.discordOAuthService.buildAuthorizeUrl(
      issued.state,
    );
    res.redirect(HttpStatus.FOUND, authorizeUrl);
  }

  @Get('oauth/callback')
  @SkipCsrf()
  @ApiOperation({
    summary:
      'Handle browser OAuth callback from Discord and redirect back to Settings',
  })
  async handleOAuthRedirectCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') oauthError: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const settingsBase = `${this.discordOAuthService.resolveFrontendUrl()}/settings?tab=integrations`;
    if (oauthError) {
      this.discordOAuthService.clearStateCookie(req, res);
      res.redirect(
        HttpStatus.FOUND,
        `${settingsBase}&discord=error&reason=${encodeURIComponent(oauthError)}`,
      );
      return;
    }

    try {
      await this.discordOAuthService.completeOAuthCallback({
        req,
        res,
        code,
        state,
      });
      res.redirect(HttpStatus.FOUND, `${settingsBase}&discord=linked`);
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : 'Discord account linking failed.';
      res.redirect(
        HttpStatus.FOUND,
        `${settingsBase}&discord=error&reason=${encodeURIComponent(reason)}`,
      );
    }
  }

  @Post('oauth/callback')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Complete Discord OAuth account linking from the Settings SPA',
  })
  async completeOAuthPost(
    @Body() dto: CompleteDiscordOAuthDto,
    @Req() req: Request & { user: { id: string } },
    @Res({ passthrough: true }) res: Response,
  ): Promise<DiscordLinkStatus> {
    return this.discordOAuthService.completeOAuthCallback({
      req,
      res,
      code: dto.code,
      state: dto.state,
      expectedUserId: req.user.id,
    });
  }

  @Delete()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Revoke the signed-in user’s Discord account link from Settings',
  })
  @ApiResponse({
    status: 200,
    description: 'Discord link revoked immediately',
  })
  async revokeLink(
    @Req() req: { user: { id: string } },
  ): Promise<{ linked: false; revoked: boolean }> {
    return this.discordOAuthService.revokeLink(req.user.id);
  }

  @Get('lookup/:discordUserId')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({
    summary:
      'Public CodePulse lookup by Discord user ID for bot slash commands (/rank, /stats, /battle)',
  })
  async lookupDiscordUser(@Param('discordUserId') discordUserId: string) {
    return this.discordOAuthService.lookupByDiscordUserId(discordUserId);
  }
}
