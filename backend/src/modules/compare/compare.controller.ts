import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CompareService } from './compare.service';
import { CompareDevelopersDto } from './dto/compare.dto';

@ApiTags('compare')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('compare')
export class CompareController {
  constructor(private readonly compareService: CompareService) {}

  @Get()
  @ApiOperation({ summary: 'Compare two developers by username' })
  async compare(@Query() query: CompareDevelopersDto) {
    return this.compareService.compareDevelopers(query.username1, query.username2);
  }
}
