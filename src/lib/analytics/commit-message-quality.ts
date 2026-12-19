export interface CommitMessageInput {
  message: string;
  author?: string;
  isBot?: boolean;
}

export type CommitIssueCode =
  | 'subject_too_long'
  | 'subject_too_short'
  | 'trailing_period'
  | 'non_imperative_mood'
  | 'non_conventional_format';

export interface CommitCheckResult {
  subject: string;
  score: number;
  issues: CommitIssueCode[];
}

export interface CommitQualitySummary {
  score: number;
  analyzedCount: number;
  excludedCount: number;
  topIssues: Array<{ code: CommitIssueCode; label: string; count: number }>;
  criteriaDescription: string;
}

const CONVENTIONAL_PREFIX_RE =
  /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9._/-]+\))?!?:\s+/i;

const NON_IMPERATIVE_STARTERS = new Set([
  'added',
  'adding',
  'changed',
  'changing',
  'created',
  'creating',
  'deleted',
  'deleting',
  'fixed',
  'fixing',
  'implemented',
  'implementing',
  'moved',
  'moving',
  'removed',
  'removing',
  'updated',
  'updating',
  'wrote',
  'writing',
]);

const BOT_AUTHOR_RE = /\[bot\]$|^dependabot|^renovate|^github-actions/i;
const MERGE_SUBJECT_RE = /^(Merge (pull request|branch|remote-tracking branch)|Revert "Merge )/i;

const ISSUE_LABELS: Record<CommitIssueCode, string> = {
  subject_too_long: 'Subject exceeds 72 characters',
  subject_too_short: 'Subject is too short (< 5 characters)',
  trailing_period: 'Subject ends with a trailing period',
  non_imperative_mood: 'Use imperative mood (e.g. "add" instead of "added")',
  non_conventional_format: 'Missing Conventional Commits prefix (e.g. feat:, fix:)',
};

export function isExcludedCommit(commit: CommitMessageInput): boolean {
  if (commit.isBot) return true;
  if (commit.author && BOT_AUTHOR_RE.test(commit.author.trim())) return true;
  const subject = commit.message.split(/\r?\n/, 1)[0]?.trim() ?? '';
  if (!subject) return true;
  return MERGE_SUBJECT_RE.test(subject);
}

export function evaluateCommitMessage(rawMessage: string): CommitCheckResult {
  const subject = rawMessage.split(/\r?\n/, 1)[0]?.trim() ?? '';
  const issues: CommitIssueCode[] = [];
  let score = 100;

  if (subject.length > 72) {
    issues.push('subject_too_long');
    score -= 25;
  }
  if (subject.length < 5) {
    issues.push('subject_too_short');
    score -= 25;
  }
  if (subject.endsWith('.')) {
    issues.push('trailing_period');
    score -= 15;
  }

  const hasConventional = CONVENTIONAL_PREFIX_RE.test(subject);
  if (!hasConventional) {
    issues.push('non_conventional_format');
    score -= 15;
  }

  const bodySubject = subject.replace(CONVENTIONAL_PREFIX_RE, '').trim();
  const firstWord = bodySubject.split(/\s+/, 1)[0]?.toLowerCase() ?? '';
  if (NON_IMPERATIVE_STARTERS.has(firstWord)) {
    issues.push('non_imperative_mood');
    score -= 25;
  }

  return {
    subject,
    score: Math.max(0, score),
    issues,
  };
}

export function scoreCommitMessages(commits: CommitMessageInput[]): CommitQualitySummary {
  const issueCounts = new Map<CommitIssueCode, number>();
  let totalScore = 0;
  let analyzedCount = 0;
  let excludedCount = 0;

  for (const commit of commits) {
    if (isExcludedCommit(commit)) {
      excludedCount += 1;
      continue;
    }
    const result = evaluateCommitMessage(commit.message);
    totalScore += result.score;
    analyzedCount += 1;
    for (const code of result.issues) {
      issueCounts.set(code, (issueCounts.get(code) ?? 0) + 1);
    }
  }

  const topIssues = Array.from(issueCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([code, count]) => ({ code, label: ISSUE_LABELS[code], count }));

  return {
    score: analyzedCount === 0 ? 0 : Math.round(totalScore / analyzedCount),
    analyzedCount,
    excludedCount,
    topIssues,
    criteriaDescription:
      'Scored 0–100 on subject length (<= 72 chars), imperative mood, no trailing period, and Conventional Commits format; merge and bot commits are excluded.',
  };
}
