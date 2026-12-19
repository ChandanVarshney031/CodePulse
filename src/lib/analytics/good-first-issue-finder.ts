export interface GoodFirstIssueCandidate {
  id: number | string;
  repository: string;
  title: string;
  url: string;
  language: string;
  labels: string[];
  createdAt: string;
  isArchived?: boolean;
  isLocked?: boolean;
}

export interface GoodFirstIssueFilterOptions {
  languages?: string[];
  maxAgeDays?: number;
  nowMs?: number;
}

const TARGET_LABELS = new Set(['good first issue', 'help wanted']);

export function filterGoodFirstIssues(
  issues: GoodFirstIssueCandidate[],
  userTopLanguages: string[],
  options?: GoodFirstIssueFilterOptions,
): GoodFirstIssueCandidate[] {
  const activeLanguages = (
    options?.languages && options.languages.length > 0
      ? options.languages
      : userTopLanguages
  ).map((l) => l.toLowerCase());
  const langSet = new Set(activeLanguages);
  const nowMs = options?.nowMs ?? Date.now();
  const maxAgeMs =
    options?.maxAgeDays !== undefined ? options.maxAgeDays * 86_400_000 : null;

  return issues
    .filter((issue) => {
      if (issue.isArchived || issue.isLocked) return false;
      const hasTargetLabel = issue.labels.some((l) => TARGET_LABELS.has(l.toLowerCase()));
      if (!hasTargetLabel) return false;
      if (langSet.size > 0 && !langSet.has(issue.language.toLowerCase())) return false;
      if (maxAgeMs !== null) {
        const ageMs = nowMs - Date.parse(issue.createdAt);
        if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > maxAgeMs) return false;
      }
      return true;
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
