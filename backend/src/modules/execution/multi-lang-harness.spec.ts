import { MultiLangHarnessService } from './multi-lang-harness.service';

describe('MultiLangHarnessService', () => {
  let harness: MultiLangHarnessService;

  beforeEach(() => {
    harness = new MultiLangHarnessService();
  });

  it('exposes the 5 core language profiles and supports registering new profiles', () => {
    expect(harness.getSupportedLanguages()).toEqual([
      'rust',
      'go',
      'cpp',
      'python',
      'typescript',
    ]);
    expect(harness.getLanguageProfile('rust').compiler).toBe('rustc');

    harness.registerProfile({
      id: 'zig',
      name: 'Zig 0.13',
      compiler: 'zig build-exe',
      sourceFile: 'main.zig',
      binaryFile: 'main',
      timeoutMs: 1500,
    });
    expect(harness.getLanguageProfile('zig').name).toBe('Zig 0.13');
  });

  it('normalizes CRLF line endings and rejects unsupported languages', () => {
    expect(harness.normalizeInputPayload('  3\r\n1 2 3\r\n  ')).toBe(
      '3\n1 2 3',
    );
    expect(() => harness.getLanguageProfile('cobol')).toThrow(
      'Unsupported language: cobol',
    );
  });

  it('executes test suites against registered language profiles', async () => {
    const results = await harness.executeTestSuite('rust', 'fn main() {}', [
      { id: 'tc-1', input: '3\r\n1 2 3\r\n', expectedOutput: '6' },
    ]);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      testId: 'tc-1',
      passed: true,
      actualOutput: '6',
    });
  });
});
