import {
  Controller,
  ForbiddenException,
  Param,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LevelsService } from './levels.service';

interface AuthenticatedRequest {
  user?: {
    id?: string;
    userId?: string;
    sub?: string;
    role?: string;
  };
}

@ApiTags('levels')
@Controller('levels')
export class LevelsController {
  constructor(private readonly levelsService: LevelsService) {}

  @Post('check/:userId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Check if user meets criteria for level up and apply if true' })
  async checkLevelUp(
    @Param('userId') userId: string,
    @Request() req?: AuthenticatedRequest,
  ) {
    const authUserId = req?.user?.id ?? req?.user?.userId ?? req?.user?.sub;
    const role = req?.user?.role;
    if (
      authUserId &&
      authUserId !== userId &&
      role !== 'ADMIN' &&
      role !== 'SUPER_ADMIN'
    ) {
      throw new ForbiddenException('Cannot trigger level check for another user');
    }
    return this.levelsService.checkAndLevelUp(authUserId || userId);
  }
}
