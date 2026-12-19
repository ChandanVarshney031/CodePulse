/**
 * Static Lexical Security Scanner [AST-ANALYZER-04]
 * Flags dangerous dynamic code execution patterns such as eval and Function constructor.
 */

export interface SecurityFinding {
  line: number;
  rule: string;
  snippet: string;
}

export class UnsafeEvalPatternGuardService {
  private static readonly RULES: Array<{ rule: string; pattern: RegExp }> = [
    { rule: 'NO_DYNAMIC_EVAL', pattern: /\beval\s*\(/ },
    { rule: 'NO_FUNCTION_CONSTRUCTOR', pattern: /\bnew\s+Function\s*\(/ },
    { rule: 'NO_CHILD_EXEC', pattern: /\bchild_process\.(exec|execSync)\s*\(/ },
  ];

  public scan(source: string): SecurityFinding[] {
    const findings: SecurityFinding[] = [];
    const lines = source.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const { rule, pattern } of UnsafeEvalPatternGuardService.RULES) {
        if (pattern.test(line)) {
          findings.push({ line: i + 1, rule, snippet: line.trim() });
        }
      }
    }
    return findings;
  }
}
