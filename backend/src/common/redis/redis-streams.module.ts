import { Global, Module } from '@nestjs/common';
import { RedisStreamsService } from '../../common/redis/redis-streams.service';

@Global()
@Module({
  providers: [RedisStreamsService],
  exports: [RedisStreamsService],
})
export class RedisStreamsModule {}

