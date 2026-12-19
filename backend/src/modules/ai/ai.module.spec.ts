jest.mock('@octokit/rest', () => ({ Octokit: jest.fn() }));

import * as fs from 'fs';
import * as path from 'path';
import { Test } from '@nestjs/testing';
import { BookmarksModule } from '../bookmarks/bookmarks.module';
import { PrismaService } from '../../prisma/prisma.service';
import { AdaptiveHintEngineModule } from './adaptive-hint-engine/adaptive-hint-engine.module';
import { LlmSecurityFirewallModule } from './llm-security-firewall/llm-security-firewall.module';
import { CodebaseGraphRagModule } from './codebase-graph-rag/codebase-graph-rag.module';
import { VoiceCodingGatewayModule } from './voice-coding-gateway/voice-coding-gateway.module';
import { AiModule } from './ai.module';

describe('BookmarksModule and AiModule wiring', () => {
  it('wires BookmarksModule and AiModule into AppModule', () => {
    const appModuleSource = fs.readFileSync(
      path.resolve(__dirname, '../../app.module.ts'),
      'utf8',
    );
    expect(appModuleSource).toContain("import { BookmarksModule } from './modules/bookmarks/bookmarks.module';");
    expect(appModuleSource).toContain('BookmarksModule,');
    expect(appModuleSource).toContain('AiModule,');
  });

  it('registers all 20 AI submodules in AiModule imports', () => {
    const imports = Reflect.getMetadata('imports', AiModule) as unknown[];
    expect(imports).toContain(AdaptiveHintEngineModule);
    expect(imports).toContain(LlmSecurityFirewallModule);
    expect(imports).toContain(CodebaseGraphRagModule);
    expect(imports).toContain(VoiceCodingGatewayModule);
    expect(imports.length).toBeGreaterThanOrEqual(22);
  });

  it('compiles BookmarksModule with mocked PrismaService', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [BookmarksModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();

    expect(moduleRef.get(BookmarksModule)).toBeDefined();
  });
});
