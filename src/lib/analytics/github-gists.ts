export interface PublicGistInput {
  id: string;
  description: string | null;
  htmlUrl: string;
  createdAt: string;
  stars?: number;
  files: Array<{ filename: string; language: string | null }>;
}

export interface GistsActivitySummary {
  totalPublicGists: number;
  totalGistStars: number;
  topLanguages: Array<{ language: string; count: number }>;
  latestGists: Array<{
    id: string;
    description: string;
    htmlUrl: string;
    createdAt: string;
  }>;
  emptyStateMessage: string | null;
}

export function summarizePublicGists(
  gists: PublicGistInput[],
  latestLimit: number = 5,
): GistsActivitySummary {
  if (gists.length === 0) {
    return {
      totalPublicGists: 0,
      totalGistStars: 0,
      topLanguages: [],
      latestGists: [],
      emptyStateMessage: 'No public GitHub Gists found for this developer.',
    };
  }

  let totalGistStars = 0;
  const langCounts = new Map<string, number>();

  for (const gist of gists) {
    totalGistStars += Math.max(0, gist.stars ?? 0);
    for (const file of gist.files) {
      const lang = file.language?.trim();
      if (!lang) continue;
      langCounts.set(lang, (langCounts.get(lang) ?? 0) + 1);
    }
  }

  const topLanguages = Array.from(langCounts.entries())
    .map(([language, count]) => ({ language, count }))
    .sort((a, b) => b.count - a.count || a.language.localeCompare(b.language))
    .slice(0, 5);

  const latestGists = [...gists]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, latestLimit)
    .map((g) => ({
      id: g.id,
      description: g.description?.trim() || 'Untitled gist',
      htmlUrl: g.htmlUrl,
      createdAt: g.createdAt,
    }));

  return {
    totalPublicGists: gists.length,
    totalGistStars,
    topLanguages,
    latestGists,
    emptyStateMessage: null,
  };
}
