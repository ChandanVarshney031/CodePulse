import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Post,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SettingsService } from './settings.service';
import { WakaTimeService } from './wakatime.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@ApiTags('settings')
@Controller('settings')
export class SettingsController {
  constructor(
    private readonly settingsService: SettingsService,
    @Optional() private readonly wakatimeService?: WakaTimeService,
  ) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user settings' })
  async getSettings(@Request() req: { user: { id: string } }) {
    return this.settingsService.getUserSettings(req.user.id);
  }

  @Put()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update current user settings' })
  async updateSettings(
    @Request() req: { user: { id: string } },
    @Body() settings: unknown,
  ) {
    return this.settingsService.updateUserSettings(req.user.id, settings);
  }

  @Put('trending-opt-out')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Opt out or opt back into the weekly trending leaderboard' })
  async updateTrendingOptOut(
    @Request() req: { user: { id: string } },
    @Body() body: { trendingOptOut?: boolean },
  ) {
    if (typeof body?.trendingOptOut !== 'boolean') {
      throw new BadRequestException('trendingOptOut boolean is required');
    }
    return this.settingsService.setTrendingOptOut(req.user.id, body.trendingOptOut);
  }

  @Get('unsubscribe')
  @ApiOperation({
    summary: 'One-click signed unsubscribe from weekly digest emails',
  })
  @ApiQuery({ name: 'token', required: true, type: String })
  @ApiResponse({
    status: 200,
    description: 'User unsubscribed immediately from weekly digest emails',
  })
  async unsubscribeGet(@Query('token') token?: string) {
    if (!token || !token.trim()) {
      throw new BadRequestException('Unsubscribe token is required');
    }
    return this.settingsService.unsubscribeWithToken(token);
  }

  @Post('unsubscribe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'RFC 8058 one-click POST unsubscribe from weekly digest emails',
  })
  @ApiQuery({ name: 'token', required: false, type: String })
  async unsubscribePost(
    @Query('token') queryToken?: string,
    @Body() body?: { token?: string },
  ) {
    const token = queryToken?.trim() || body?.token?.trim();
    if (!token) {
      throw new BadRequestException('Unsubscribe token is required');
    }
    return this.settingsService.unsubscribeWithToken(token);
  }

  @Get('wakatime')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get WakaTime connection status and cached weekly coding summary' })
  async getWakaTimeAnalytics(@Request() req: { user: { id: string } }) {
    if (!this.wakatimeService) {
      return { connected: false, stats: null, degraded: false };
    }
    return this.wakatimeService.getAnalytics(req.user.id);
  }

  @Put('wakatime')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Connect WakaTime account with an encrypted API key' })
  async connectWakaTime(
    @Request() req: { user: { id: string } },
    @Body('apiKey') apiKey?: unknown,
  ) {
    if (!this.wakatimeService) {
      throw new BadRequestException('WakaTime service unavailable');
    }
    return this.wakatimeService.connect(req.user.id, apiKey);
  }

  @Delete('wakatime')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Disconnect WakaTime account and erase encrypted key and cached stats' })
  async disconnectWakaTime(@Request() req: { user: { id: string } }) {
    if (!this.wakatimeService) {
      return { connected: false, stats: null, degraded: false };
    }
    return this.wakatimeService.disconnect(req.user.id);
  }
}
