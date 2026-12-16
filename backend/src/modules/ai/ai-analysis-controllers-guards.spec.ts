import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdaptiveHintEngineController } from './adaptive-hint-engine/adaptive-hint-engine.controller';
import { AstSemanticEmbeddingEngineController } from './ast-semantic-embedding-engine/ast-semantic-embedding-engine.controller';
import { AstTaintAnalyzerController } from './ast-taint-analyzer/ast-taint-analyzer.controller';
import { CodebaseGraphRagController } from './codebase-graph-rag/codebase-graph-rag.controller';
import { CrossEncoderRerankerController } from './cross-encoder-reranker/cross-encoder-reranker.controller';
import { SafeNl2SqlCompilerController } from './safe-nl2sql-compiler/safe-nl2sql-compiler.controller';

describe('AI Analysis, Hint & RAG Controllers Routing & Guards (#8006)', () => {
  it.each([
    [AdaptiveHintEngineController, 'ai/adaptive-hint-engine'],
    [AstSemanticEmbeddingEngineController, 'ai/ast-semantic-embedding-engine'],
    [AstTaintAnalyzerController, 'ai/ast-taint-analyzer'],
    [CodebaseGraphRagController, 'ai/codebase-graph-rag'],
    [CrossEncoderRerankerController, 'ai/cross-encoder-reranker'],
    [SafeNl2SqlCompilerController, 'ai/safe-nl2sql-compiler'],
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
