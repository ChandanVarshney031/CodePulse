import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles, RolesGuard, UserRole } from '../../common/guards/roles.guard';
import { GithubAppService } from './github-app.service';

@ApiTags('github')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('github/app')
export class GithubAppController {
  constructor(private readonly githubAppService: GithubAppService) {}

  @Get('callback')
  async handleCallback(
    @Query('installation_id') installationId: string,
    @Query('setup_action') setupAction: string
  ) {
    return {
      status: 'INSTALLED',
      installationId,
      setupAction: setupAction || 'install',
      message: 'GitHub Enterprise App successfully linked to CodePulse organization.',
    };
  }

  @Get('token')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  async getToken(@Query('installation_id') installationId: string) {
    const id = parseInt(installationId, 10);
    if (!Number.isFinite(id) || id <= 0) {
      throw new BadRequestException('Valid numeric installation_id is required');
    }
    const token = await this.githubAppService.getInstallationAccessToken(id);
    return {
      installationId: id,
      token,
      expiresIn: 3600,
    };
  }
}
