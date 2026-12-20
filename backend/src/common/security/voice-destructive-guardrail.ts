export type GuardrailAction = 'allow' | 'require_confirmation' | 'block';

export interface VoiceCommandEvaluation {
  command: string;
  action: GuardrailAction;
  matchedRules: string[];
  reason?: string;
}

const BLOCKED_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'rm-rf-root', regex: /\brm\s+-rf\s+(\/|~|\*)(\s|$)/i },
  { name: 'drop-database', regex: /\bdrop\s+(database|schema)\b/i },
  { name: 'format-disk', regex: /\b(mkfs|format)\b/i },
];

const CONFIRM_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'git-force-push', regex: /\bgit\s+push\s+.*(--force|-f)\b/i },
  { name: 'git-reset-hard', regex: /\bgit\s+reset\s+--hard\b/i },
  { name: 'drop-table', regex: /\b(drop|truncate)\s+table\b/i },
  { name: 'delete-without-where', regex: /\bdelete\s+from\s+\w+\s*(;|$)/i },
];

export class VoiceDestructiveGuardrail {
  evaluate(command: string): VoiceCommandEvaluation {
    const normalized = command.trim();
    if (!normalized) {
      return { command, action: 'allow', matchedRules: [] };
    }

    const blocked = BLOCKED_PATTERNS.filter((p) => p.regex.test(normalized)).map(
      (p) => p.name,
    );
    if (blocked.length > 0) {
      return {
        command,
        action: 'block',
        matchedRules: blocked,
        reason: `Blocked destructive command: ${blocked.join(', ')}`,
      };
    }

    const confirm = CONFIRM_PATTERNS.filter((p) =>
      p.regex.test(normalized),
    ).map((p) => p.name);
    if (confirm.length > 0) {
      return {
        command,
        action: 'require_confirmation',
        matchedRules: confirm,
        reason: `Confirmation required: ${confirm.join(', ')}`,
      };
    }

    return { command, action: 'allow', matchedRules: [] };
  }
}
