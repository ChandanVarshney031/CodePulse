/**
 * Static Taint Heuristic Scanner for SQL Concatenation [AST-ANALYZER-07]
 * Detects raw SQL templates using string interpolation or '+' concatenation.
 */

export class SqlConcatTaintScannerService {
  private static readonly SQL_INTERP_RE =
    /(SELECT|INSERT|UPDATE|DELETE)\b[^`'"]*(\$\{[^}]+\}|['"]\s*\+)/i;

  public detectUnsafeQueries(lines: ReadonlyArray<string>): number[] {
    const flaggedLines: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (SqlConcatTaintScannerService.SQL_INTERP_RE.test(lines[i])) {
        flaggedLines.push(i + 1);
      }
    }
    return flaggedLines;
  }
}
