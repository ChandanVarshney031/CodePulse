import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BountiesService } from './bounties.service';
import type { BountyItem, CreateBountyPayload } from './bounties.service';

interface AuthenticatedRequest {
  user?: {
    id?: string;
    username?: string | null;
  };
}

export interface ClaimBountyDto {
  claimantUsername?: string;
  claimerUsername?: string;
  prUrl?: string;
  txHash?: string;
  escrowTxHash?: string;
}

@ApiTags('bounties')
@Controller('bounties')
export class BountiesController {
  constructor(private readonly bountiesService: BountiesService) {}

  @Get()
  listBounties(@Query('status') status?: string): Promise<BountyItem[]> {
    return this.bountiesService.listBounties(status);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  createBounty(
    @Body() payload: CreateBountyPayload,
    @Request() req?: AuthenticatedRequest,
  ): Promise<BountyItem> {
    const authUsername = req?.user?.username?.trim();
    if (
      authUsername &&
      payload.sponsorUsername &&
      payload.sponsorUsername.trim() !== authUsername
    ) {
      throw new ForbiddenException('Sponsor username must match authenticated user');
    }
    return this.bountiesService.createBounty({
      ...payload,
      sponsorUsername: payload.sponsorUsername || authUsername || '',
    });
  }

  @Post(':id/claim')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  claimBountyById(
    @Param('id') id: string,
    @Body() body: ClaimBountyDto,
    @Request() req?: AuthenticatedRequest,
  ): Promise<BountyItem> {
    const authUsername = req?.user?.username?.trim();
    const requestedClaimer = (body.claimantUsername || body.claimerUsername || '').trim();
    if (authUsername && requestedClaimer && requestedClaimer !== authUsername) {
      throw new ForbiddenException('Claimer username must match authenticated user');
    }
    const claimer = requestedClaimer || authUsername || '';
    return this.bountiesService.claimBountyById(
      id,
      claimer,
      body.prUrl,
      body.txHash || body.escrowTxHash,
    );
  }

  @Post('issue/:issueNumber/claim')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  claimBountyByIssue(
    @Param('issueNumber', ParseIntPipe) issueNumber: number,
    @Body() body: ClaimBountyDto,
    @Request() req?: AuthenticatedRequest,
  ): Promise<BountyItem> {
    const authUsername = req?.user?.username?.trim();
    const requestedClaimer = (body.claimantUsername || body.claimerUsername || '').trim();
    if (authUsername && requestedClaimer && requestedClaimer !== authUsername) {
      throw new ForbiddenException('Claimer username must match authenticated user');
    }
    const claimer = requestedClaimer || authUsername || '';
    return this.bountiesService.claimBounty(
      issueNumber,
      claimer,
      body.prUrl,
      body.txHash || body.escrowTxHash,
    );
  }
}
