import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BoundaryTestSynthesizerController } from './boundary-test-synthesizer/boundary-test-synthesizer.controller';
import { BugReproductionSynthesizerController } from './bug-reproduction-synthesizer/bug-reproduction-synthesizer.controller';
import { CodeSelfRepairEngineController } from './code-self-repair-engine/code-self-repair-engine.controller';
import { HierarchicalTokenBudgeterController } from './hierarchical-token-budgeter/hierarchical-token-budgeter.controller';
import { MutationTestingEngineController } from './mutation-testing-engine/mutation-testing-engine.controller';
import { PeerReviewSwarmConsensusController } from './peer-review-swarm-consensus/peer-review-swarm-consensus.controller';
import { PolyglotAstTranspilerController } from './polyglot-ast-transpiler/polyglot-ast-transpiler.controller';
import { ResilientLlmGatewayController } from './resilient-llm-gateway/resilient-llm-gateway.controller';
import { SemanticChangelogGeneratorController } from './semantic-changelog-generator/semantic-changelog-generator.controller';
import { SemanticVectorCacheController } from './semantic-vector-cache/semantic-vector-cache.controller';
import { SseTokenMultiplexerController } from './sse-token-multiplexer/sse-token-multiplexer.controller';
import { TieredAgentMemoryController } from './tiered-agent-memory/tiered-agent-memory.controller';

describe('AI Testing, Token & Stream Controllers Routing & Guards (#8007)', () => {
  it.each([
    [BoundaryTestSynthesizerController, 'ai/boundary-test-synthesizer'],
    [BugReproductionSynthesizerController, 'ai/bug-reproduction-synthesizer'],
    [CodeSelfRepairEngineController, 'ai/code-self-repair-engine'],
    [HierarchicalTokenBudgeterController, 'ai/hierarchical-token-budgeter'],
    [MutationTestingEngineController, 'ai/mutation-testing-engine'],
    [PeerReviewSwarmConsensusController, 'ai/peer-review-swarm-consensus'],
    [PolyglotAstTranspilerController, 'ai/polyglot-ast-transpiler'],
    [ResilientLlmGatewayController, 'ai/resilient-llm-gateway'],
    [SemanticChangelogGeneratorController, 'ai/semantic-changelog-generator'],
    [SemanticVectorCacheController, 'ai/semantic-vector-cache'],
    [SseTokenMultiplexerController, 'ai/sse-token-multiplexer'],
    [TieredAgentMemoryController, 'ai/tiered-agent-memory'],
  ])(
    '%p mounts under %s without duplicate api/v1 prefix and enforces JwtAuthGuard + Throttle',
    (ControllerClass, expectedPath) => {
      const path: unknown = Reflect.getMetadata(PATH_METADATA, ControllerClass);
      expect(path).toBe(expectedPath);
      const guards: unknown = Reflect.getMetadata(
        GUARDS_METADATA,
        ControllerClass,
      );
      expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard]));
      const throttleLimit: unknown = Reflect.getMetadata(
        'THROTTLER:LIMITdefault',
        ControllerClass,
      );
      expect(throttleLimit).toBe(60);
    },
  );
});
