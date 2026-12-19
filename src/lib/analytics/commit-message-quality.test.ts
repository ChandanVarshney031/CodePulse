import { describe, expect, it } from 'vitest';
import {
  evaluateCommitMessage,
  isExcludedCommit,
  scoreCommitMessages,
} from './commit-message-quality';

describe('commit-message-quality (#8405)', () => {
  it('scores well-formed conventional imperative commits at 100', () => {
    const res = evaluateCommitMessage('feat(auth): enforce OAuth state verification');
    expect(res.score).toBe(100);
    expect(res.issues).toEqual([]);
  });

  it('flags long subjects, trailing periods, non-imperative verbs, and missing prefix', () => {
    const bad = evaluateCommitMessage(
      'Added a really long commit message subject line that exceeds the seventy two character limit.',
    );
    expect(bad.issues).toContain('subject_too_long');
    expect(bad.issues).toContain('trailing_period');
    expect(bad.issues).toContain('non_imperative_mood');
    expect(bad.issues).toContain('non_conventional_format');
    expect(bad.score).toBeLessThan(30);
  });

  it('excludes merge and bot commits and produces reproducible aggregate scores', () => {
    const commits = [
      { message: 'fix: handle null session safely', author: 'alice' },
      { message: 'Merge pull request #12 from org/branch', author: 'alice' },
      { message: 'chore(deps): bump vitest', author: 'dependabot[bot]' },
      { message: 'Updated readme.', author: 'bob' },
    ];
    expect(isExcludedCommit(commits[1])).toBe(true);
    expect(isExcludedCommit(commits[2])).toBe(true);

    const firstRun = scoreCommitMessages(commits);
    const secondRun = scoreCommitMessages(commits);
    expect(firstRun).toEqual(secondRun);
    expect(firstRun.analyzedCount).toBe(2);
    expect(firstRun.excludedCount).toBe(2);
    expect(firstRun.topIssues.length).toBeGreaterThan(0);
  });
});
