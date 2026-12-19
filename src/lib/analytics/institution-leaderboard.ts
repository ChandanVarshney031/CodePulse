export interface AffiliatedDeveloper {
  userId: string;
  institutionId: string | null;
  institutionName: string | null;
  xp: number;
}

export interface InstitutionRankingEntry {
  institutionId: string;
  institutionName: string;
  memberCount: number;
  totalXp: number;
  averageXp: number;
}

export interface InstitutionLeaderboardOptions {
  minMembers?: number;
  sortBy?: 'totalXp' | 'averageXp';
  page?: number;
  pageSize?: number;
}

export function computeInstitutionLeaderboard(
  developers: AffiliatedDeveloper[],
  options?: InstitutionLeaderboardOptions,
): { items: InstitutionRankingEntry[]; total: number; page: number; pageSize: number } {
  const minMembers = options?.minMembers ?? 3;
  const sortBy = options?.sortBy ?? 'totalXp';
  const page = Math.max(1, options?.page ?? 1);
  const pageSize = Math.max(1, options?.pageSize ?? 20);

  const grouped = new Map<string, { name: string; members: number; totalXp: number }>();

  for (const dev of developers) {
    if (!dev.institutionId || !dev.institutionName) continue;
    const key = dev.institutionId.trim().toLowerCase();
    const current = grouped.get(key) ?? {
      name: dev.institutionName.trim(),
      members: 0,
      totalXp: 0,
    };
    current.members += 1;
    current.totalXp += Math.max(0, dev.xp);
    grouped.set(key, current);
  }

  const qualified: InstitutionRankingEntry[] = [];
  for (const [institutionId, agg] of grouped.entries()) {
    if (agg.members < minMembers) continue;
    qualified.push({
      institutionId,
      institutionName: agg.name,
      memberCount: agg.members,
      totalXp: agg.totalXp,
      averageXp: Math.round(agg.totalXp / agg.members),
    });
  }

  qualified.sort((a, b) =>
    sortBy === 'averageXp' ? b.averageXp - a.averageXp : b.totalXp - a.totalXp,
  );

  const start = (page - 1) * pageSize;
  return {
    items: qualified.slice(start, start + pageSize),
    total: qualified.length,
    page,
    pageSize,
  };
}
