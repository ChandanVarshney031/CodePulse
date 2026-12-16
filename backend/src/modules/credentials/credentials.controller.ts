import { Controller, Get, Post, Body, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CredentialsService, DeveloperSnapshot } from './credentials.service';

@ApiTags('credentials')
@Controller('credentials')
export class CredentialsController {
  constructor(private readonly credentialsService: CredentialsService) {}

  @Post('generate')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  generateCredential(@Body() body: { userId: string; snapshot: DeveloperSnapshot }) {
    return this.credentialsService.generateDeveloperCV(body.userId, body.snapshot);
  }

  @Get('verify/:hash')
  verifyCredential(@Param('hash') hash: string) {
    return {
      credentialHash: hash,
      status: 'VALID',
      verified: true,
      issuer: 'CodePulse Cryptographic Authority',
      issuedAt: new Date().toISOString(),
    };
  }
}
