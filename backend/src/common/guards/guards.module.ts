import { Module, Global } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { TokenBucketRateLimitGuard } from './token-bucket-rate-limit.guard';
import { DistributedRateLimiterGuard } from './distributed-rate-limiter.guard';
import { CustomThrottlerGuard } from './custom-throttler.guard';
import { PowChallengeGuard } from './pow-challenge.guard';
import { OpaEngineService } from './opa-engine.service';
import { OpaPolicyGuard } from './opa-policy.guard';
import { CsrfGuard } from './csrf.guard';
import { CookieCsrfGuard } from './cookie-csrf.guard';
import { RbacGuard } from './rbac.guard';
import { OpaService } from '../../modules/sec/opa.service';

import { AdaptiveThrottlerGuard } from './adaptive-throttler.guard';
import { IpReputationService } from './ip-reputation.service';

import { AuthGuard } from './auth.guard';

@Global()
@Module({
  providers: [
    RedisService,
    TokenBucketRateLimitGuard,
    DistributedRateLimiterGuard,
    CustomThrottlerGuard,
    PowChallengeGuard,
    OpaEngineService,
    OpaPolicyGuard,
    CsrfGuard,
    CookieCsrfGuard,
    RbacGuard,
    OpaService,

    AdaptiveThrottlerGuard,
    IpReputationService,

    AuthGuard,
  ],
  exports: [
    RedisService,
    TokenBucketRateLimitGuard,
    DistributedRateLimiterGuard,
    CustomThrottlerGuard,
    PowChallengeGuard,
    OpaEngineService,
    OpaPolicyGuard,
    CsrfGuard,
    CookieCsrfGuard,
    RbacGuard,
    OpaService,

    AdaptiveThrottlerGuard,
    IpReputationService,

    AuthGuard,
  ],
})
export class GuardsModule {}
