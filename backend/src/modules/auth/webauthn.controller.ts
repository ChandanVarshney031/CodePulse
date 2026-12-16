import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import {
  WebAuthnService,
  VerifyRegistrationDto,
  VerifyAuthenticationDto,
} from './webauthn.service';

interface AuthenticatedRequest {
  user?: {
    id?: string;
    userId?: string;
    sub?: string;
    username?: string | null;
  };
}

@ApiTags('auth')
@Controller('auth/webauthn')
export class WebAuthnController {
  constructor(private readonly webAuthnService: WebAuthnService) {}

  private resolveAuthenticatedUserId(
    req: AuthenticatedRequest | undefined,
    requestedUserId?: string,
  ): string {
    const authUserId = req?.user?.id ?? req?.user?.userId ?? req?.user?.sub;
    if (authUserId && requestedUserId && requestedUserId !== authUserId) {
      throw new ForbiddenException('Cannot access another user passkeys');
    }
    return authUserId || requestedUserId || '';
  }

  @Post('register/options')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  generateRegistrationOptions(
    @Request() req: AuthenticatedRequest,
    @Body() body: { userId?: string; username?: string },
  ) {
    const targetUserId = this.resolveAuthenticatedUserId(req, body.userId);
    const username = body.username ?? req.user?.username ?? targetUserId;
    return this.webAuthnService.generateRegistrationOptions(
      targetUserId,
      username,
    );
  }

  @Post('register/verify')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.CREATED)
  verifyRegistrationResponse(
    @Request() req: AuthenticatedRequest,
    @Body() dto: VerifyRegistrationDto,
  ) {
    const dtoUserId = (dto as unknown as { userId?: string }).userId;
    this.resolveAuthenticatedUserId(req, dtoUserId);
    return this.webAuthnService.verifyRegistrationResponse(dto);
  }

  @Post('login/options')
  @HttpCode(HttpStatus.OK)
  generateAuthenticationOptions(@Body() body: { userId: string }) {
    return this.webAuthnService.generateAuthenticationOptions(body.userId);
  }

  @Post('login/verify')
  @HttpCode(HttpStatus.OK)
  verifyAuthenticationResponse(@Body() dto: VerifyAuthenticationDto) {
    return this.webAuthnService.verifyAuthenticationResponse(dto);
  }

  @Get('passkeys')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  listUserPasskeys(
    @Request() req: AuthenticatedRequest,
    @Query('userId') userId?: string,
  ) {
    const targetUserId = this.resolveAuthenticatedUserId(req, userId);
    return this.webAuthnService.listUserPasskeys(targetUserId);
  }

  @Delete('passkeys/:credentialId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  deletePasskey(
    @Request() req: AuthenticatedRequest,
    @Query('userId') userId: string | undefined,
    @Param('credentialId') credentialId: string,
  ) {
    const targetUserId = this.resolveAuthenticatedUserId(req, userId);
    const success = this.webAuthnService.deletePasskey(
      targetUserId,
      credentialId,
    );
    return { success };
  }
}
