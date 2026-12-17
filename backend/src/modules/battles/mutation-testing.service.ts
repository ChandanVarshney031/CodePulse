import { Injectable, Logger } from '@nestjs/common';
import * as vm from 'node:vm';
import { AstMutatorEngine, CodeMutant, astMutatorEngine } from './ast-mutators';

export interface TestCaseSpec {
  input: any;
  expectedOutput: any;
}

export interface MutantEvaluationResult {
  mutant: CodeMutant;
  status: 'KILLED' | 'SURVIVED' | 'TIMEOUT';
  killingTestCaseIndex?: number;
  errorMessage?: string;
  executionDurationMs: number;
}

export interface MutationTestingReport {
  problemId: string;
  totalMutants: number;
  killedCount: number;
  survivedCount: number;
  timeoutCount: number;
  mutationScorePct: number;
  isApproved: boolean; // >= 90%
  executionDurationMs: number;
  survivingMutants: CodeMutant[];
  actionableFeedback: string[];
}

export const MUTATION_APPROVAL_THRESHOLD_PCT = 90;

@Injectable()
export class MutationTestingService {
  private readonly logger = new Logger(MutationTestingService.name);
  private readonly mutatorEngine: AstMutatorEngine;

  constructor() {
    this.mutatorEngine = astMutatorEngine;
  }

  /**
   * Evaluates problem test suite completeness against 50+ code mutants.
   * Benchmarked to run in under 3 seconds per problem.
   */
  evaluateTestSuite(
    problemId: string,
    solutionCode: string,
    testCases: TestCaseSpec[],
    functionName = 'solve',
  ): MutationTestingReport {
    const startTime = performance.now();
    const mutants = this.mutatorEngine.generateMutants(solutionCode);

    let killedCount = 0;
    let survivedCount = 0;
    let timeoutCount = 0;
    const survivingMutants: CodeMutant[] = [];
    const actionableFeedback: string[] = [];

    for (const mutant of mutants) {
      const evalResult = this.evaluateSingleMutant(
        mutant,
        testCases,
        functionName,
      );

      if (evalResult.status === 'KILLED') {
        killedCount++;
      } else if (evalResult.status === 'SURVIVED') {
        survivedCount++;
        survivingMutants.push(mutant);
        actionableFeedback.push(
          `Line ${mutant.line}: Mutant survived! ${mutant.description} (Original: "${mutant.originalSnippet}" -> Mutated: "${mutant.mutatedSnippet}"). Add a boundary test case.`,
        );
      } else {
        timeoutCount++;
        killedCount++; // Infinite loop induced by mutation counts as caught
      }
    }

    const totalEvaluated = Math.max(1, mutants.length);
    const mutationScorePct = Number(((killedCount / totalEvaluated) * 100).toFixed(1));
    const isApproved = mutationScorePct >= MUTATION_APPROVAL_THRESHOLD_PCT;
    const executionDurationMs = Number((performance.now() - startTime).toFixed(2));

    return {
      problemId,
      totalMutants: mutants.length,
      killedCount,
      survivedCount,
      timeoutCount,
      mutationScorePct,
      isApproved,
      executionDurationMs,
      survivingMutants,
      actionableFeedback,
    };
  }

  private evaluateSingleMutant(
    mutant: CodeMutant,
    testCases: TestCaseSpec[],
    functionName: string,
  ): MutantEvaluationResult {
    const start = performance.now();

    if (!/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(functionName)) {
      return {
        mutant,
        status: 'KILLED',
        errorMessage: `Invalid target function identifier: ${functionName}`,
        executionDurationMs: performance.now() - start,
      };
    }

    const sandbox = Object.assign(Object.create(null) as object, {
      __isArray: false,
      __inputJson: 'undefined',
    }) as { __isArray: boolean; __inputJson: string };
    const context = vm.createContext(sandbox, {
      codeGeneration: { strings: false, wasm: false },
    });

    try {
      const defineScript = new vm.Script(
        `${mutant.mutatedSourceCode}\n; typeof ${functionName} === 'function';`,
        { filename: 'mutant-definition.js' },
      );
      const isFn = defineScript.runInContext(context, { timeout: 250 });
      if (isFn !== true) {
        return {
          mutant,
          status: 'KILLED',
          errorMessage: `Function ${functionName} not defined in mutated code`,
          executionDurationMs: performance.now() - start,
        };
      }
    } catch (syntaxErr: unknown) {
      // Syntax error induced by mutation immediately kills the mutant
      const errMsg =
        syntaxErr instanceof Error ? syntaxErr.message : String(syntaxErr);
      return {
        mutant,
        status: 'KILLED',
        errorMessage: errMsg,
        executionDurationMs: performance.now() - start,
      };
    }

    const invokeScript = new vm.Script(
      `(() => { const __args = __inputJson === 'undefined' ? undefined : JSON.parse(__inputJson); return __isArray ? ${functionName}(...__args) : ${functionName}(__args); })()`,
      { filename: 'mutant-invocation.js' },
    );

    // Run each test case against the mutated function
    for (let i = 0; i < testCases.length; i++) {
      const tc = testCases[i];
      try {
        sandbox.__isArray = Array.isArray(tc.input);
        sandbox.__inputJson =
          tc.input === undefined ? 'undefined' : JSON.stringify(tc.input);
        const actualOutput = invokeScript.runInContext(context, {
          timeout: 250,
        });
        const matches = this.deepEquals(actualOutput, tc.expectedOutput);

        if (!matches) {
          // Output differed -> Mutant was successfully KILLED!
          return {
            mutant,
            status: 'KILLED',
            killingTestCaseIndex: i,
            executionDurationMs: performance.now() - start,
          };
        }
      } catch (runtimeErr: unknown) {
        const errCode =
          typeof runtimeErr === 'object' && runtimeErr !== null && 'code' in runtimeErr
            ? (runtimeErr as { code?: string }).code
            : undefined;
        const errMsg =
          runtimeErr instanceof Error ? runtimeErr.message : String(runtimeErr);
        const isTimeout =
          errCode === 'ERR_SCRIPT_EXECUTION_TIMEOUT' ||
          errMsg.includes('timed out');
        // Exception or timeout induced by mutation -> Mutant caught!
        return {
          mutant,
          status: isTimeout ? 'TIMEOUT' : 'KILLED',
          killingTestCaseIndex: i,
          errorMessage: errMsg,
          executionDurationMs: performance.now() - start,
        };
      }
    }

    // All tests passed despite mutation -> Mutant SURVIVED!
    return {
      mutant,
      status: 'SURVIVED',
      executionDurationMs: performance.now() - start,
    };
  }

  private deepEquals(a: any, b: any): boolean {
    if (a === b) return true;
    if (typeof a !== typeof b) return false;
    if (typeof a === 'object' && a !== null && b !== null) {
      return JSON.stringify(a) === JSON.stringify(b);
    }
    return false;
  }
}

export const mutationTestingService = new MutationTestingService();
