import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GhostScrimmageController } from './ghost-scrimmage/ghost-scrimmage.controller';
import { VoiceCodingGatewayController } from './voice-coding-gateway/voice-coding-gateway.controller';
import { LlmSecurityFirewallController } from './llm-security-firewall/llm-security-firewall.controller';

describe('AI Sub-Controllers Routing & Guards (#8005)', () => {
  it.each([
    [GhostScrimmageController, 'ai/ghost-scrimmage'],
    [VoiceCodingGatewayController, 'ai/voice-coding-gateway'],
    [LlmSecurityFirewallController, 'ai/llm-security-firewall'],
  ])(
    '%p mounts under %s without duplicate api/v1 prefix and enforces JwtAuthGuard',
    (ControllerClass, expectedPath) => {
      const path: unknown = Reflect.getMetadata(PATH_METADATA, ControllerClass);
      expect(path).toBe(expectedPath);
      const guards: unknown = Reflect.getMetadata(
        GUARDS_METADATA,
        ControllerClass,
      );
      expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard]));
    },
  );
});
