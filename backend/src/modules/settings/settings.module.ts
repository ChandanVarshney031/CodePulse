import { Module } from '@nestjs/common';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';
import { WakaTimeService } from './wakatime.service';

@Module({
  controllers: [SettingsController],
  providers: [SettingsService, WakaTimeService],
  exports: [SettingsService, WakaTimeService],
})
export class SettingsModule {}
