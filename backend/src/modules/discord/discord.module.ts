import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DiscordController } from './discord.controller';
import { DiscordOAuthService } from './discord-oauth.service';

@Module({
  imports: [ConfigModule],
  controllers: [DiscordController],
  providers: [DiscordOAuthService],
  exports: [DiscordOAuthService],
})
export class DiscordModule {}
