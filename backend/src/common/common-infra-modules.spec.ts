import * as fs from 'fs';
import * as path from 'path';
import { Test } from '@nestjs/testing';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { RedisStreamsModule } from './redis/redis-streams.module';
import { RedisStreamsService } from './redis/redis-streams.service';
import { EventsModule as CommonEventsModule } from './events/events.module';
import { CloudEventsProvider } from './events/cloudevents.provider';
import { NatsJetStreamService } from './events/nats-jetstream.service';
import { ClocksModule } from './clocks/clocks.module';
import { HybridLogicalClockService } from './clocks/hybrid-logical-clock.service';

describe('Common infrastructure modules wiring (#8016)', () => {
  it('wires RedisStreamsModule, CommonEventsModule, and ClocksModule into AppModule', () => {
    const appModuleSource = fs.readFileSync(
      path.resolve(__dirname, '../app.module.ts'),
      'utf8',
    );
    expect(appModuleSource).toContain('RedisStreamsModule,');
    expect(appModuleSource).toContain('CommonEventsModule,');
    expect(appModuleSource).toContain('ClocksModule,');
  });

  it('marks RedisStreamsModule, CommonEventsModule, and ClocksModule as @Global()', () => {
    expect(Reflect.getMetadata('__module:global__', RedisStreamsModule)).toBe(true);
    expect(Reflect.getMetadata('__module:global__', CommonEventsModule)).toBe(true);
    expect(Reflect.getMetadata('__module:global__', ClocksModule)).toBe(true);
  });

  it('compiles RedisStreamsModule, CommonEventsModule, and ClocksModule cleanly', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [RedisStreamsModule, CommonEventsModule, ClocksModule],
    }).compile();

    expect(moduleRef.get(RedisStreamsService)).toBeDefined();
    expect(moduleRef.get(CloudEventsProvider)).toBeDefined();
    expect(moduleRef.get(NatsJetStreamService)).toBeDefined();
    expect(moduleRef.get(HybridLogicalClockService)).toBeDefined();
    expect(Reflect.getMetadata(MODULE_METADATA.EXPORTS, ClocksModule)).toContain(
      HybridLogicalClockService,
    );
  });
});
