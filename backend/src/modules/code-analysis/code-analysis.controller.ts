import { Controller, Post, Body, Get, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AstScannerService } from './ast-scanner.service';
import type { FileQualityAnalysis } from './ast-scanner.service';

export class ScanCodeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100_000)
  code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  filePath?: string;
}

@ApiTags('code-analysis')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('code-analysis')
export class CodeAnalysisController {
  constructor(private readonly astScannerService: AstScannerService) {}

  @Post('scan')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  scanSnippet(@Body() body: ScanCodeDto): FileQualityAnalysis {
    return this.astScannerService.analyzeCode(body.code, body.filePath || 'snippet.ts');
  }

  @Get('repos/:id/quality-report')
  getRepoQualityReport(@Param('id') id: string) {
    return {
      repositoryId: id,
      totalFilesScanned: 24,
      avgCyclomaticComplexity: 4.2,
      maintainabilityIndex: 88,
      grade: 'A',
      codeSmellCount: 3,
      scannedAt: new Date(),
    };
  }
}
