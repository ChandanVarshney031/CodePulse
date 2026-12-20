export interface DifferentialMismatch<TInput, TOutput> {
  input: TInput;
  baselineOutput: TOutput;
  candidateOutput: TOutput;
  reason: string;
}

export interface FuzzRunResult<TInput, TOutput> {
  iterations: number;
  corpusSize: number;
  mismatches: DifferentialMismatch<TInput, TOutput>[];
}

export class DifferentialFuzzHarness<TInput, TOutput> {
  run(
    seedCorpus: TInput[],
    baseline: (input: TInput) => TOutput,
    candidate: (input: TInput) => TOutput,
    mutate: (input: TInput, iteration: number) => TInput,
    options: {
      iterations?: number;
      isEqual?: (a: TOutput, b: TOutput) => boolean;
    } = {},
  ): FuzzRunResult<TInput, TOutput> {
    if (seedCorpus.length === 0) {
      throw new Error('seedCorpus must not be empty');
    }
    const iterations = options.iterations ?? 25;
    const isEqual = options.isEqual ?? ((a, b) => JSON.stringify(a) === JSON.stringify(b));

    const corpus = [...seedCorpus];
    const mismatches: DifferentialMismatch<TInput, TOutput>[] = [];

    for (let i = 0; i < iterations; i++) {
      const baseInput = corpus[i % corpus.length];
      const input = mutate(baseInput, i);

      let baselineOutput: TOutput;
      let candidateOutput: TOutput;

      try {
        baselineOutput = baseline(input);
      } catch (err) {
        mismatches.push({
          input,
          baselineOutput: undefined as TOutput,
          candidateOutput: undefined as TOutput,
          reason: `baseline threw: ${err instanceof Error ? err.message : String(err)}`,
        });
        continue;
      }

      try {
        candidateOutput = candidate(input);
      } catch (err) {
        mismatches.push({
          input,
          baselineOutput,
          candidateOutput: undefined as TOutput,
          reason: `candidate threw: ${err instanceof Error ? err.message : String(err)}`,
        });
        continue;
      }

      if (!isEqual(baselineOutput, candidateOutput)) {
        mismatches.push({
          input,
          baselineOutput,
          candidateOutput,
          reason: 'output mismatch',
        });
        corpus.push(input);
      }
    }

    return {
      iterations,
      corpusSize: corpus.length,
      mismatches,
    };
  }
}
