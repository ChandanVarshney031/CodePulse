import { Module, forwardRef } from '@nestjs/common';
import { AiController } from './ai.controller';
import { TranspilerService } from './transpiler.service';
import { PrAnalyzerService } from './pr-analyzer.service';
import { CodeReviewerService } from './code-reviewer.service';
import { ChangelogGeneratorService } from './changelog-generator.service';
import { PersonaBattleService } from './persona-battle.service';
import { CodeHintService } from './code-hint.service';
import { VectorService } from './vector.service';

import { VerificationCoordinatorService } from './swarm/verification-coordinator.service';
import { VerificationSwarmService } from './verification-swarm.service';

import { ComplexityAnalyzerService } from './complexity-analyzer.service';
import { MultiAgentReviewerService } from './agents/pr-reviewer.service';
import { DocEvaluatorService } from './doc-evaluator.service';
import { VoiceCodeAssistantGateway } from './voice-code-assistant.gateway';
import { TestGeneratorService } from './test-generator.service';
import { PolyglotTranspilerService } from './transpiler/polyglot-transpiler.service';
import { SemanticConflictResolverService } from '../git/semantic-conflict-resolver.service';
import { GitService } from '../git/git.service';
import { ReproSynthesizerService } from './repro-synthesizer.service';
import { SyntheticBenchmarkService } from './synthetic-benchmark.service';
import { BenchmarkGeneratorService } from './benchmark-generator.service';
import { ScaffoldSynthesizerService } from './scaffold-synthesizer.service';
import { ExecutionService } from '../battles/execution.service';
import { GithubModule } from '../github/github.module';
import { PrismaModule } from '../../prisma/prisma.module';
import { RedisService } from '../../common/redis/redis.service';

import { GhostScrimmageController } from './ghost-scrimmage/ghost-scrimmage.controller';
import { AiGhostAstTrajectoryService } from './ghost-scrimmage/ai-ghost-ast-trajectory.service';
import { AiGhostDebriefService } from './ghost-scrimmage/ai-ghost-debrief.service';
import { AiGhostQueueBackfillService } from './ghost-scrimmage/ai-ghost-queue-backfill.service';
import { AdaptiveHintEngineModule } from './adaptive-hint-engine/adaptive-hint-engine.module';
import { AstSemanticEmbeddingEngineModule } from './ast-semantic-embedding-engine/ast-semantic-embedding-engine.module';
import { AstTaintAnalyzerModule } from './ast-taint-analyzer/ast-taint-analyzer.module';
import { BoundaryTestSynthesizerModule } from './boundary-test-synthesizer/boundary-test-synthesizer.module';
import { BugReproductionSynthesizerModule } from './bug-reproduction-synthesizer/bug-reproduction-synthesizer.module';
import { CodeSelfRepairEngineModule } from './code-self-repair-engine/code-self-repair-engine.module';
import { CodebaseGraphRagModule } from './codebase-graph-rag/codebase-graph-rag.module';
import { CrossEncoderRerankerModule } from './cross-encoder-reranker/cross-encoder-reranker.module';
import { HierarchicalTokenBudgeterModule } from './hierarchical-token-budgeter/hierarchical-token-budgeter.module';
import { LlmSecurityFirewallModule } from './llm-security-firewall/llm-security-firewall.module';
import { MutationTestingEngineModule } from './mutation-testing-engine/mutation-testing-engine.module';
import { PeerReviewSwarmConsensusModule } from './peer-review-swarm-consensus/peer-review-swarm-consensus.module';
import { PolyglotAstTranspilerModule } from './polyglot-ast-transpiler/polyglot-ast-transpiler.module';
import { ResilientLlmGatewayModule } from './resilient-llm-gateway/resilient-llm-gateway.module';
import { SafeNl2SqlCompilerModule } from './safe-nl2sql-compiler/safe-nl2sql-compiler.module';
import { SemanticChangelogGeneratorModule } from './semantic-changelog-generator/semantic-changelog-generator.module';
import { SemanticVectorCacheModule } from './semantic-vector-cache/semantic-vector-cache.module';
import { SseTokenMultiplexerModule } from './sse-token-multiplexer/sse-token-multiplexer.module';
import { TieredAgentMemoryModule } from './tiered-agent-memory/tiered-agent-memory.module';
import { VoiceCodingGatewayModule } from './voice-coding-gateway/voice-coding-gateway.module';

@Module({
  imports: [
    forwardRef(() => GithubModule),
    PrismaModule,
    AdaptiveHintEngineModule,
    AstSemanticEmbeddingEngineModule,
    AstTaintAnalyzerModule,
    BoundaryTestSynthesizerModule,
    BugReproductionSynthesizerModule,
    CodeSelfRepairEngineModule,
    CodebaseGraphRagModule,
    CrossEncoderRerankerModule,
    HierarchicalTokenBudgeterModule,
    LlmSecurityFirewallModule,
    MutationTestingEngineModule,
    PeerReviewSwarmConsensusModule,
    PolyglotAstTranspilerModule,
    ResilientLlmGatewayModule,
    SafeNl2SqlCompilerModule,
    SemanticChangelogGeneratorModule,
    SemanticVectorCacheModule,
    SseTokenMultiplexerModule,
    TieredAgentMemoryModule,
    VoiceCodingGatewayModule,
  ],
  controllers: [AiController, GhostScrimmageController],
  providers: [
    TranspilerService,
    PrAnalyzerService,
    CodeReviewerService,
    ChangelogGeneratorService,
    PersonaBattleService,
    CodeHintService,
    VectorService,

    VerificationCoordinatorService,
    VerificationSwarmService,

    ComplexityAnalyzerService,
    MultiAgentReviewerService,
    DocEvaluatorService,
    VoiceCodeAssistantGateway,
    TestGeneratorService,
    PolyglotTranspilerService,
    SemanticConflictResolverService,
    GitService,
    ReproSynthesizerService,
    SyntheticBenchmarkService,
    BenchmarkGeneratorService,
    ScaffoldSynthesizerService,
    ExecutionService,
    RedisService,

    AiGhostAstTrajectoryService,
    AiGhostDebriefService,
    AiGhostQueueBackfillService,
  ],
  exports: [
    TranspilerService,
    PrAnalyzerService,
    CodeReviewerService,
    ChangelogGeneratorService,
    PersonaBattleService,
    CodeHintService,
    VectorService,

    VerificationCoordinatorService,
    VerificationSwarmService,

    ComplexityAnalyzerService,
    MultiAgentReviewerService,
    DocEvaluatorService,
    VoiceCodeAssistantGateway,
    TestGeneratorService,
    PolyglotTranspilerService,
    SemanticConflictResolverService,
    GitService,
    ReproSynthesizerService,
    SyntheticBenchmarkService,
    BenchmarkGeneratorService,
    ScaffoldSynthesizerService,
    ExecutionService,

    AiGhostAstTrajectoryService,
    AiGhostDebriefService,
    AiGhostQueueBackfillService,
    AdaptiveHintEngineModule,
    AstSemanticEmbeddingEngineModule,
    AstTaintAnalyzerModule,
    BoundaryTestSynthesizerModule,
    BugReproductionSynthesizerModule,
    CodeSelfRepairEngineModule,
    CodebaseGraphRagModule,
    CrossEncoderRerankerModule,
    HierarchicalTokenBudgeterModule,
    LlmSecurityFirewallModule,
    MutationTestingEngineModule,
    PeerReviewSwarmConsensusModule,
    PolyglotAstTranspilerModule,
    ResilientLlmGatewayModule,
    SafeNl2SqlCompilerModule,
    SemanticChangelogGeneratorModule,
    SemanticVectorCacheModule,
    SseTokenMultiplexerModule,
    TieredAgentMemoryModule,
    VoiceCodingGatewayModule,
  ],
})
export class AiModule {}
