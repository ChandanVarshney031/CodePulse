import type {
  GistLanguageStat,
  GistsAnalyticsData,
  PublicGistSummary,
} from '@/types';

interface RestGistFile {
  filename?: string | null;
  language?: string | null;
}

export interface RawRestGist {
  id?: string | number;
  description?: string | null;
  html_url?: string | null;
  public?: boolean;
  files?: Record<string, RestGistFile | null> | null;
  stargazer_count?: number | null;
  comments?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface RawGraphqlGistNode {
  name?: string | null;
  id?: string | null;
  description?: string | null;
  url?: string | null;
  stargazerCount?: number | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  files?: Array<{
    name?: string | null;
    language?: { name?: string | null } | null;
  } | null> | null;
}

export interface RawGraphqlGistsConnection {
  totalCount?: number | null;
  nodes?: Array<RawGraphqlGistNode | null> | null;
}

export const GITHUB_GISTS_GRAPHQL_QUERY = `
  query GetDeveloperGists($login: String!) {
    user(login: $login) {
      gists(first: 100, privacy: PUBLIC, orderBy: { field: UPDATED_AT, direction: DESC }) {
        totalCount
        nodes {
          name
          id
          description
          url
          stargazerCount
          createdAt
          updatedAt
          files {
            name
            language {
              name
            }
          }
        }
      }
    }
  }
`;

function toNonNegativeInt(val: unknown): number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0
    ? Math.floor(val)
    : 0;
}

function summarizeLanguages(languageCounts: Map<string, number>): GistLanguageStat[] {
  return Array.from(languageCounts.entries())
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
    .slice(0, 5)
    .map(([language, count]) => ({ language, count }));
}

function buildFinalSummary(
  username: string,
  items: PublicGistSummary[],
  totalCountOverride?: number | null,
): GistsAnalyticsData {
  const languageCounts = new Map<string, number>();
  let totalStars = 0;

  for (const gist of items) {
    totalStars += gist.stars;
    for (const lang of gist.languages) {
      languageCounts.set(lang, (languageCounts.get(lang) || 0) + 1);
    }
  }

  const latestGists = [...items]
    .sort((a, b) => {
      const timeA = Date.parse(a.updatedAt || a.createdAt || '') || 0;
      const timeB = Date.parse(b.updatedAt || b.createdAt || '') || 0;
      return timeB - timeA;
    })
    .slice(0, 5);

  const resolvedTotal =
    typeof totalCountOverride === 'number' && Number.isFinite(totalCountOverride)
      ? Math.max(items.length, Math.floor(totalCountOverride))
      : items.length;

  return {
    username,
    totalGists: resolvedTotal,
    totalStars,
    topLanguages: summarizeLanguages(languageCounts),
    latestGists,
  };
}

export function mapRestGistsToAnalytics(
  username: string,
  rawGists: RawRestGist[],
  totalCountOverride?: number | null,
): GistsAnalyticsData {
  const publicGists = Array.isArray(rawGists)
    ? rawGists.filter((g) => g && g.public !== false)
    : [];

  const items: PublicGistSummary[] = publicGists.map((gist, idx) => {
    const fileEntries = Object.entries(gist.files ?? {}).filter(
      ([, file]) => Boolean(file),
    );
    const firstFileName =
      fileEntries[0]?.[1]?.filename || fileEntries[0]?.[0] || `gist-${idx + 1}`;
    const languages = fileEntries
      .map(([, file]) => file?.language?.trim() || '')
      .filter(Boolean);
    const primaryLanguage = languages[0] || 'Plain Text';
    const cleanDescription = (gist.description || '').trim();

    return {
      id: String(gist.id ?? idx),
      description: cleanDescription || firstFileName,
      htmlUrl: gist.html_url || `https://gist.github.com/${encodeURIComponent(username)}`,
      filesCount: fileEntries.length,
      primaryLanguage,
      languages,
      stars: toNonNegativeInt(gist.stargazer_count),
      comments: toNonNegativeInt(gist.comments),
      createdAt: gist.created_at || '',
      updatedAt: gist.updated_at || gist.created_at || '',
    };
  });

  return buildFinalSummary(username, items, totalCountOverride);
}

export function mapGraphqlGistsToAnalytics(
  username: string,
  connection: RawGraphqlGistsConnection | null | undefined,
): GistsAnalyticsData | null {
  if (!connection || typeof connection !== 'object') {
    return null;
  }

  const rawNodes = Array.isArray(connection.nodes)
    ? connection.nodes.filter((n): n is RawGraphqlGistNode => Boolean(n))
    : [];

  const items: PublicGistSummary[] = rawNodes.map((node, idx) => {
    const files = Array.isArray(node.files)
      ? node.files.filter((f): f is NonNullable<typeof f> => Boolean(f))
      : [];
    const firstFileName = files[0]?.name || `gist-${idx + 1}`;
    const languages = files
      .map((f) => f.language?.name?.trim() || '')
      .filter(Boolean);
    const primaryLanguage = languages[0] || 'Plain Text';
    const cleanDescription = (node.description || '').trim();

    return {
      id: String(node.name || node.id || idx),
      description: cleanDescription || firstFileName,
      htmlUrl:
        node.url ||
        `https://gist.github.com/${encodeURIComponent(username)}/${encodeURIComponent(String(node.name || ''))}`,
      filesCount: files.length,
      primaryLanguage,
      languages,
      stars: toNonNegativeInt(node.stargazerCount),
      comments: 0,
      createdAt: node.createdAt || '',
      updatedAt: node.updatedAt || node.createdAt || '',
    };
  });

  return buildFinalSummary(username, items, connection.totalCount);
}
