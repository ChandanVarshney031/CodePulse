import { Controller, Sse, MessageEvent, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Observable, map } from 'rxjs';
import { CdcService } from './cdc.service';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('realtime')
export class PulseController {
  constructor(private readonly cdcService: CdcService) {}

  @Sse('pulse')
  streamActivity(): Observable<MessageEvent> {
    return this.cdcService.getActivityStream().pipe(
      map(event => ({
        data: event,
      }))
    );
  }
}
