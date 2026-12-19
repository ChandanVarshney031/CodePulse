import {
  Body,
  Controller,
  Injectable,
  Optional,
  Post,
  Inject,
  Logger,
  NotFoundException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import axios from 'axios';
import { ConfigService } from '@nestjs/config';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import {
  GITHUB_CACHE_KEYS,
  GITHUB_CACHE_TTL,
  GITHUB_STALE_TTL,
} from './constants/cache.constants';
import { GITHUB_FALLBACK } from './constants/fallback.constants';
import {
  CircuitBreakerService,
  CircuitOpenError,
  isUpstreamFailure,
} from './circuit-breaker.service';
import { GithubStaleStore } from './github-stale.store';
import { GithubGraphqlService } from './github-graphql.service';
import {
  ConflictResolverService,
  type ResolveConflictInput,
  type ResolveConflictResult,
} from '../git/conflict-resolver.service';

export interface SwrResult<T> {
  data: T;
  cached: boolean;
  stale: boolean;
  fallbackSource?: 'mock';
}

const KNOWN_FRAMEWORKS = [
  'react',
  'nextjs',
  'vue',
  'angular',
  'svelte',
  'nodejs',
  'express',
  'django',
  'flask',
  'spring',
  'laravel',
  'tailwindcss',
  'docker',
  'kubernetes',
  'tensorflow',
  'pytorch',
  'graphql',
  'mongodb',
  'postgresql',
  'redis',
  'firebase',
  'supabase',
  'aws',
  'gcp',
  'azure',
];

@Injectable()
export class GithubService {
  private readonly logger = new Logger(GithubService.name);

  constructor(
    @Optional() private readonly configService?: ConfigService,
    @Optional() @Inject(CACHE_MANAGER) private readonly cacheManager?: Cache,
    @Optional() private readonly breaker?: CircuitBreakerService,
    @Optional() private readonly staleStore?: GithubStaleStore,
    @Optional()
    private readonly conflictResolverService: ConflictResolverService = new ConflictResolverService(),
    @Optional()
    private readonly graphqlService: GithubGraphqlService = new GithubGraphqlService(),
  ) {}

  async resolveGitConflict(input: ResolveConflictInput): Promise<ResolveConflictResult> {
    return this.conflictResolverService.resolveConflict(input);
  }

  /** In-flight upstream refreshes by cache key, so one key is fetched once. */
  private readonly inflight = new Map<string, Promise<unknown>>();

  /**
   * Helper to build common headers for GitHub API requests.
   */
  private getHeaders(token?: string, extraHeaders: Record<string, string> = {}) {
    const actualToken = token || this.configService?.get<string>('GITHUB_TOKEN');
    const headers: Record<string, string> = {
      'User-Agent': 'CodePulse-Developer-Platform',
      Accept: 'application/vnd.github.v3+json',
      ...extraHeaders,
    };
    if (actualToken) {
      headers['Authorization'] = `Bearer ${actualToken}`;
    }
    return headers;
  }

  /**
   * Translates Axios errors into appropriate NestJS HTTP exceptions.
   */
  private handleAxiosError(error: any, context: string, username?: string): never {
    const status = error.response?.status;
    const message = error.response?.data?.message || error.message;

    this.logger.error(`[${context}] Error fetching GitHub data for ${username || 'unknown'}: ${message}`);

    // Tell the circuit breaker whether GitHub itself looks unhealthy
    const breakerFailure = isUpstreamFailure(error);
    const tag = (ex: HttpException) => Object.assign(ex, { breakerFailure });

    if (status === 404) {
      throw tag(new NotFoundException(`GitHub user "${username}" was not found`));
    }
    if (status === 403 || status === 429) {
      throw tag(
        new HttpException(
          'GitHub API rate limit exceeded. Please try again later or provide a personal access token.',
          HttpStatus.TOO_MANY_REQUESTS,
        ),
      );
    }
    throw tag(
      new HttpException(
        `Failed to proxy GitHub data: ${message}`,
        status || HttpStatus.INTERNAL_SERVER_ERROR,
      ),
    );
  }

  /**
   * Fetches full user data via GitHub GraphQL API.
   * Preserved for backward-compatibility with SyncService.
   */
  async fetchUserData(username: string, accessToken?: string) {
    try {
      this.breaker?.acquire();
    } catch {
      this.logger.warn(`GitHub circuit breaker is open, skipping GraphQL fetch for ${username}`);
      return null;
    }
    try {
      const query = `
        query($username: String!) {
          user(login: $username) {
            contributionsCollection {
              commitContributionsByRepository(maxRepositories: 5) {
                repository {
                  name
                }
                contributions(first: 1) {
                  totalCount
                }
              }
              contributionCalendar {
                totalContributions
                weeks {
                  contributionDays {
                    contributionCount
                    date
                  }
                }
              }
              totalCommitContributions
              totalPullRequestContributions
              totalIssueContributions
              totalRepositoryContributions
            }
            repositories(first: 100, ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER], orderBy: {field: CREATED_AT, direction: DESC}) {
              pageInfo { hasNextPage }
              nodes {
                id
                name
                nameWithOwner
                description
                url
                updatedAt
                repositoryTopics(first: 5) {
                  nodes {
                    topic {
                      name
                    }
                  }
                }
                primaryLanguage {
                  name
                  color
                }
                stargazerCount
                forkCount
                createdAt
                issues(states: OPEN) {
                  totalCount
                }
                pullRequests(states: OPEN) {
                  totalCount
                }
                defaultBranchRef {
                  target {
                    ... on Commit {
                      history {
                        totalCount
                      }
                    }
                  }
                }
              }
            }
            followers {
              totalCount
            }
            following {
              totalCount
            }
            pullRequests(first: 10, orderBy: {field: CREATED_AT, direction: DESC}) {
              nodes {
                title
                createdAt
                repository {
                  name
                }
              }
            }
            issues(first: 10, orderBy: {field: CREATED_AT, direction: DESC}) {
              nodes {
                title
                createdAt
                repository {
                  name
                }
              }
            }
            starredRepositories(first: 10, orderBy: {field: STARRED_AT, direction: DESC}) {
              edges {
                starredAt
                node {
                  name
                }
              }
            }
            socialAccounts(first: 5) {
              nodes {
                provider
                url
              }
            }
          }
        }
      `;

      const response = await axios.post(
        'https://api.github.com/graphql',
        { query, variables: { username } },
        { headers: this.getHeaders(accessToken) },
      );

      if (response.data.errors) {
        this.logger.error('GraphQL errors:', response.data.errors);
        // GraphQL-level errors mean GitHub answered, so they do not trip the breaker
        throw Object.assign(new Error('Failed to fetch GitHub data'), { breakerFailure: false });
      }

      this.breaker?.recordSuccess();
      return response.data.data.user;
    } catch (error: any) {
      if (isUpstreamFailure(error)) this.breaker?.recordFailure();
      else this.breaker?.recordSuccess();
      this.logger.error(`Error fetching GitHub data for ${username}:`, error.message);
      return null;
    }
  }

  /** Fetches user activity events, including private events for the authenticated user when requested. */
  async fetchUserEvents(username: string, accessToken?: string, limit: number = 30, strict: boolean = false, includePrivate: boolean = false) {
    try {
      const response = await axios.get(
        `https://api.github.com/users/${username}/events${includePrivate && accessToken ? '' : '/public'}`,
        {
          headers: this.getHeaders(accessToken),
          params: { per_page: limit },
        },
      );
      return response.data;
    } catch (error: any) {
      this.logger.error(`Error fetching GitHub events for ${username}:`, error.message);
      if (strict) throw error;
      return [];
    }
  }

  /** The Events API now omits commit details from PushEvent payloads. */
  async fetchPushCommitMessages(repo: string, before: string, head: string, token?: string): Promise<string[]> {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[0-9a-f]{40}$/i.test(head)) return [];
    try {
      if (!/^[0-9a-f]{40}$/i.test(before) || /^0{40}$/.test(before)) {
        const response = await axios.get(`https://api.github.com/repos/${repo}/commits/${head}`, {
          headers: this.getHeaders(token),
        });
        return typeof response.data?.commit?.message === 'string' ? [response.data.commit.message] : [];
      }
      const response = await axios.get(`https://api.github.com/repos/${repo}/compare/${before}...${head}`, {
        headers: this.getHeaders(token),
        params: { per_page: 100 },
      });
      return Array.isArray(response.data?.commits)
        ? response.data.commits
            .map((item: { commit?: { message?: unknown } }) => item.commit?.message)
            .filter((message: unknown): message is string => typeof message === 'string' && message.trim().length > 0)
        : [];
    } catch (error: any) {
      this.logger.warn(`Could not load push commits for ${repo}: ${error.message}`);
      return [];
    }
  }

  /**
   * Fetches changed files and patch contents for a specific commit for automated code review.
   */
  async fetchCommitFiles(
    repo: string,
    commitSha: string,
    token?: string,
  ): Promise<Array<{ filePath: string; content: string; patch?: string }>> {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return [];
    try {
      const response = await axios.get(`https://api.github.com/repos/${repo}/commits/${commitSha}`, {
        headers: this.getHeaders(token),
      });
      const files = response.data?.files || [];
      return files.map((f: any) => ({
        filePath: f.filename,
        content: f.patch || '',
        patch: f.patch,
      }));
    } catch (error: any) {
      this.logger.warn(`Could not load commit files for ${repo}@${commitSha}: ${error.message}`);
      return [];
    }
  }

  /**
   * Fetches public GitHub user profile details.
   */
  async fetchUserProfile(username: string, token?: string) {
    try {
      const response = await axios.get(`https://api.github.com/users/${username}`, {
        headers: this.getHeaders(token),
      });
      const data = response.data;

      return {
        id: data.id?.toString(),
        username: data.login,
        name: data.name || data.login,
        avatarUrl: data.avatar_url,
        htmlUrl: data.html_url,
        bio: data.bio || '',
        company: data.company || null,
        location: data.location || null,
        blog: data.blog || null,
        twitterUsername: data.twitter_username || null,
        publicRepos: data.public_repos || 0,
        publicGists: data.public_gists || 0,
        followers: data.followers || 0,
        following: data.following || 0,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
    } catch (error: any) {
      return this.handleAxiosError(error, 'fetchUserProfile', username);
    }
  }

  /**
   * Fetches public repositories metadata for a given user.
   */
  async fetchUserRepos(username: string, token?: string, limit: number = 30) {
    try {
      const response = await axios.get(
        `https://api.github.com/users/${username}/repos`,
        {
          headers: this.getHeaders(token),
          params: {
            per_page: Math.min(limit, 100),
            sort: 'updated',
          },
        },
      );

      const repos = response.data;
      return repos.map((r: any) => ({
        id: r.id,
        name: r.name,
        fullName: r.full_name,
        description: r.description,
        htmlUrl: r.html_url,
        language: r.language,
        stargazersCount: r.stargazers_count || 0,
        forksCount: r.forks_count || 0,
        openIssuesCount: r.open_issues_count || 0,
        topics: r.topics || [],
        updatedAt: r.updated_at,
        isFork: r.fork || false,
      }));
    } catch (error: any) {
      return this.handleAxiosError(error, 'fetchUserRepos', username);
    }
  }

  /**
   * Fetches public GitHub gists and summarizes counts, stars, top languages, and latest gists.
   */
  async fetchUserGists(username: string, token?: string) {
    const encoded = encodeURIComponent(username);
    const effectiveToken = token || this.configService?.get<string>('GITHUB_TOKEN');

    if (effectiveToken) {
      try {
        const gqlRes = await axios.post(
          'https://api.github.com/graphql',
          {
            query: `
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
            `,
            variables: { login: username },
          },
          {
            headers: {
              'User-Agent': 'CodePulse-Developer-Platform',
              Authorization: `Bearer ${effectiveToken}`,
            },
            timeout: 5000,
          },
        );

        const userNode = gqlRes.data?.data?.user;
        if (userNode === null) {
          throw new NotFoundException(`GitHub user @${username} not found`);
        }

        const conn = userNode?.gists;
        if (conn && Array.isArray(conn.nodes)) {
          const langCounts = new Map<string, number>();
          let totalStars = 0;

          const normalized = conn.nodes
            .filter(Boolean)
            .map((node: any, idx: number) => {
              const files = Array.isArray(node.files) ? node.files.filter(Boolean) : [];
              const firstFile = files[0]?.name || `gist-${idx + 1}`;
              const langs = files
                .map((f: any) => f?.language?.name?.trim?.() || '')
                .filter(Boolean);
              for (const l of langs) {
                langCounts.set(l, (langCounts.get(l) || 0) + 1);
              }
              const stars = typeof node.stargazerCount === 'number' ? Math.max(0, node.stargazerCount) : 0;
              totalStars += stars;

              return {
                id: String(node.name || node.id || idx),
                description: (node.description || '').trim() || firstFile,
                htmlUrl:
                  node.url ||
                  `https://gist.github.com/${encoded}/${encodeURIComponent(String(node.name || ''))}`,
                filesCount: files.length,
                primaryLanguage: langs[0] || 'Plain Text',
                languages: langs,
                stars,
                comments: 0,
                createdAt: node.createdAt || '',
                updatedAt: node.updatedAt || node.createdAt || '',
              };
            });

          return {
            username,
            totalGists:
              typeof conn.totalCount === 'number'
                ? Math.max(normalized.length, conn.totalCount)
                : normalized.length,
            totalStars,
            topLanguages: Array.from(langCounts.entries())
              .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
              .slice(0, 5)
              .map(([language, count]) => ({ language, count })),
            latestGists: normalized.slice(0, 5),
          };
        }
      } catch (err: any) {
        if (err instanceof NotFoundException) throw err;
        // Fall through to REST gists endpoint if GraphQL fails
      }
    }

    try {
      const response = await axios.get(`https://api.github.com/users/${encoded}/gists`, {
        headers: this.getHeaders(token),
        params: { per_page: 100 },
      });

      const rawGists = Array.isArray(response.data) ? response.data : [];
      const publicGists = rawGists.filter((g: any) => g && g.public !== false);
      const langCounts = new Map<string, number>();
      let totalStars = 0;

      const items = publicGists.map((gist: any, idx: number) => {
        const files = Object.entries(gist.files || {}).filter(([, f]) => Boolean(f));
        const firstFile = (files[0]?.[1] as any)?.filename || files[0]?.[0] || `gist-${idx + 1}`;
        const langs = files
          .map(([, f]) => (f as any)?.language?.trim?.() || '')
          .filter(Boolean);
        for (const l of langs) {
          langCounts.set(l, (langCounts.get(l) || 0) + 1);
        }
        const stars = typeof gist.stargazer_count === 'number' ? Math.max(0, gist.stargazer_count) : 0;
        totalStars += stars;

        return {
          id: String(gist.id ?? idx),
          description: (gist.description || '').trim() || firstFile,
          htmlUrl: gist.html_url || `https://gist.github.com/${encoded}`,
          filesCount: files.length,
          primaryLanguage: langs[0] || 'Plain Text',
          languages: langs,
          stars,
          comments: typeof gist.comments === 'number' ? Math.max(0, gist.comments) : 0,
          createdAt: gist.created_at || '',
          updatedAt: gist.updated_at || gist.created_at || '',
        };
      });

      items.sort((a: any, b: any) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));

      return {
        username,
        totalGists: items.length,
        totalStars,
        topLanguages: Array.from(langCounts.entries())
          .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
          .slice(0, 5)
          .map(([language, count]) => ({ language, count })),
        latestGists: items.slice(0, 5),
      };
    } catch (error: any) {
      return this.handleAxiosError(error, 'fetchUserGists', username);
    }
  }

  /**
   * Fetches and compiles comprehensive developer analytics (score, persona, stats, habit).
   */
  async fetchDeveloperAnalytics(username: string, token?: string) {
    const headers = this.getHeaders(token);

    // 1. Fetch user base profile
    let userData: any;
    try {
      const userRes = await axios.get(`https://api.github.com/users/${username}`, { headers });
      userData = userRes.data;
    } catch (error: any) {
      return this.handleAxiosError(error, 'fetchDeveloperAnalytics.user', username);
    }

    let totalStars = 0;
    const totalRepos = userData.public_repos || 0;
    const languagesMap: Record<string, number> = {};
    const frameworksMap: Record<string, number> = {};

    // 2. Fetch Repositories
    let repos: any[] = [];
    try {
      const reposRes = await axios.get(`https://api.github.com/users/${username}/repos`, {
        headers,
        params: { per_page: 100, sort: 'updated' },
      });
      repos = reposRes.data || [];
      totalStars = repos.reduce((acc: number, r: any) => acc + (r.stargazers_count || 0), 0);

      repos.forEach((r: any) => {
        if (r.language && !r.fork) {
          languagesMap[r.language] = (languagesMap[r.language] || 0) + 1;
        }
        const desc = (r.description || '').toLowerCase();
        KNOWN_FRAMEWORKS.forEach((fw) => {
          if ((r.topics && r.topics.includes(fw)) || desc.includes(fw)) {
            frameworksMap[fw] = (frameworksMap[fw] || 0) + 1;
          }
        });
      });
    } catch (e: any) {
      this.logger.warn(`Failed to fetch repos for analytics (${username}): ${e.message}`);
    }

    const topLanguages = Object.entries(languagesMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, count]) => ({ name, count }));

    // 3. PRs, Issues, Commits count (via Search API)
    let totalPRs = 0;
    try {
      const prsRes = await axios.get('https://api.github.com/search/issues', {
        headers,
        params: { q: `type:pr author:${username}` },
      });
      totalPRs = prsRes.data?.total_count || 0;
    } catch (e: any) {
      this.logger.warn(`Failed to fetch PR count for ${username}: ${e.message}`);
    }

    let totalReviews = 0;
    try {
      const reviewsRes = await axios.get('https://api.github.com/search/issues', {
        headers,
        params: { q: `type:pr reviewed-by:${userData.login}`, per_page: 1 },
      });
      totalReviews = reviewsRes.data?.total_count ?? 0;
    } catch (error) {
      this.logger.warn(`Failed to fetch review count for ${username}: ${error instanceof Error ? error.message : String(error)}`);
    }

    let totalIssues = 0;
    try {
      const issuesRes = await axios.get('https://api.github.com/search/issues', {
        headers,
        params: { q: `type:issue author:${username}` },
      });
      totalIssues = issuesRes.data?.total_count || 0;
    } catch (e: any) {
      this.logger.warn(`Failed to fetch issue count for ${username}: ${e.message}`);
    }

    let totalCommits = 0;
    try {
      const commitsRes = await axios.get('https://api.github.com/search/commits', {
        headers: this.getHeaders(token, { Accept: 'application/vnd.github.cloak-preview' }),
        params: { q: `author:${username}` },
      });
      totalCommits = commitsRes.data?.total_count || 0;
    } catch (e: any) {
      this.logger.warn(`Failed to fetch commits count for ${username}: ${e.message}`);
    }

    // 4. Lines of Code estimation via contributor statistics
    let avgAdditionsPerCommit = 42;
    let avgDeletionsPerCommit = 25;
    let hasAccurateSample = false;

    try {
      const sampleRepos = repos.filter((r) => !r.fork).slice(0, 3);
      let sampleCommits = 0;
      let sampleAdditions = 0;
      let sampleDeletions = 0;

      for (const repo of sampleRepos) {
        try {
          const statsRes = await axios.get(
            `https://api.github.com/repos/${username}/${repo.name}/stats/contributors`,
            { headers, timeout: 5000 },
          );
          if (statsRes.status === 200 && Array.isArray(statsRes.data)) {
            const userStats = statsRes.data.find(
              (c: any) => c.author?.login?.toLowerCase() === username.toLowerCase(),
            );
            if (userStats?.weeks) {
              userStats.weeks.forEach((w: any) => {
                sampleAdditions += w.a || 0;
                sampleDeletions += w.d || 0;
                sampleCommits += w.c || 0;
              });
            }
          }
        } catch {
          // stats endpoint might return 202 or rate limit, continue
        }
      }

      if (sampleCommits > 0) {
        avgAdditionsPerCommit = Math.min(Math.round(sampleAdditions / sampleCommits), 500);
        avgDeletionsPerCommit = Math.min(Math.round(sampleDeletions / sampleCommits), 500);
        hasAccurateSample = true;
      }
    } catch (e: any) {
      this.logger.warn(`Failed to sample contributor stats for ${username}: ${e.message}`);
    }

    // 5. Habit detection from events
    let habit = { title: 'Consistent Coder', iconName: 'Coffee' };
    try {
      const events = await this.fetchUserEvents(username, token, 50);
      let morning = 0;
      let afternoon = 0;
      let evening = 0;
      let night = 0;

      for (const ev of events) {
        if (ev.type === 'PushEvent' || ev.type === 'CreateEvent') {
          const hour = new Date(ev.created_at).getHours();
          if (hour >= 5 && hour < 12) morning++;
          else if (hour >= 12 && hour < 18) afternoon++;
          else if (hour >= 18 && hour < 23) evening++;
          else night++;
        }
      }

      const max = Math.max(morning, afternoon, evening, night);
      if (max === night && night > 0) habit = { title: 'Night Owl', iconName: 'Moon' };
      else if (max === morning && morning > 0) habit = { title: 'Early Bird', iconName: 'Sun' };
      else if (max === evening && evening > 0) habit = { title: 'Evening Coder', iconName: 'Sunset' };
      else if (max === afternoon && afternoon > 0) habit = { title: 'Afternoon Coder', iconName: 'Coffee' };
    } catch {
      // Keep default habit
    }

    // 6. Streak calculation
    let currentStreak = 0;
    let peakStreak = 0;
    try {
      const streakRes = await axios.get(`https://github-contributions-api.deno.dev/${username}.json`, {
        timeout: 4000,
      });
      if (streakRes.status === 200 && streakRes.data?.contributions) {
        const days = streakRes.data.contributions.flat();
        let tempStreak = 0;
        for (const day of days) {
          if (day.contributionCount > 0) {
            tempStreak++;
            peakStreak = Math.max(peakStreak, tempStreak);
          } else {
            tempStreak = 0;
          }
        }

        let activeStreak = 0;
        const today = new Date().toISOString().split('T')[0];
        let todayIdx = days.findIndex((d: any) => d.date === today);
        if (todayIdx === -1) todayIdx = days.length - 1;

        if (todayIdx >= 0 && days[todayIdx].contributionCount === 0) {
          todayIdx--;
        }

        if (todayIdx >= 0 && days[todayIdx].contributionCount > 0) {
          for (let i = todayIdx; i >= 0; i--) {
            if (days[i].contributionCount > 0) {
              activeStreak++;
            } else {
              break;
            }
          }
        }
        currentStreak = activeStreak;
      }
    } catch {
      // Keep default streak
    }

    const joinedAt = userData.created_at
      ? new Date(userData.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
      : 'Unknown';

    // 7. Score calculation
    const score = Math.min(
      100,
      Math.round(
        totalCommits * 0.01 +
          totalPRs * 0.5 +
          totalStars * 1 +
          (userData.followers || 0) * 0.5,
      ),
    );

    // 8. Persona assignment
    let persona = { title: 'Weekend Warrior', iconName: 'Tent', type: 'zinc' };
    if (score > 80) persona = { title: 'Open Source Hero', iconName: 'Star', type: 'amber' };
    else if (score > 50) persona = { title: 'Consistent Coder', iconName: 'CalendarDays', type: 'emerald' };

    // 9. Global Rank percentile
    let globalRank = { title: 'Top 50% Worldwide', percentile: 50, color: 'text-gray-400' };
    if (score > 90) globalRank = { title: 'Top 0.1% Worldwide', percentile: 0.1, color: 'text-amber-400' };
    else if (score > 75) globalRank = { title: 'Top 1% Worldwide', percentile: 1, color: 'text-purple-400' };
    else if (score > 60) globalRank = { title: 'Top 5% Worldwide', percentile: 5, color: 'text-blue-400' };
    else if (score > 40) globalRank = { title: 'Top 15% Worldwide', percentile: 15, color: 'text-emerald-400' };
    else if (score > 25) globalRank = { title: 'Top 30% Worldwide', percentile: 30, color: 'text-teal-400' };

    const effectiveToken = token || this.configService?.get<string>('GITHUB_TOKEN');
    const discussions = effectiveToken
      ? await this.graphqlService.fetchUserDiscussions(username, effectiveToken)
      : null;

    const linesAdded = hasAccurateSample
      ? totalCommits * avgAdditionsPerCommit
      : totalCommits * 42 + (userData.followers || 0) * 15;
    const linesDeleted = hasAccurateSample
      ? totalCommits * avgDeletionsPerCommit
      : Math.floor((totalCommits * 42 + (userData.followers || 0) * 15) * 0.6);

    return {
      id: userData.id?.toString(),
      username: userData.login,
      name: userData.name || userData.login,
      avatar: userData.avatar_url,
      bio: userData.bio || 'No bio available',
      location: userData.location || 'Earth',
      joinedAt,
      score,
      persona,
      habit,
      globalRank,
      frameworks: frameworksMap,
      topLanguages,
      ...(discussions ? { discussions } : {}),
      stats: {
        totalCommits,
        totalPRs,
        totalReviews,
        totalIssues,
        totalStars,
        followers: userData.followers || 0,
        streak: currentStreak,
        peakStreak: peakStreak,
        repos: totalRepos,
        linesAdded,
        linesDeleted,
        ...(discussions ? { discussions } : {}),
      },
    };
  }

  // =========================================================================
  // CACHED ACCESS METHODS (Implementing 5-10 min caching strategy)
  // =========================================================================

  /**
   * Stale-while-revalidate lookup shared by every cached proxy method.
   *
   * 1. fresh key hit            -> serve it
   * 2. fresh miss, stale copy   -> serve the stale copy now, refresh in the background
   * 3. nothing cached           -> fetch (through the circuit breaker) and store both copies
   * 4. GitHub failing / breaker open -> serve the stale copy, else mock fallback data
   *
   * Errors that are not upstream outages (404 for an unknown user) are rethrown.
   */
  private async getWithSwr<T>(opts: {
    key: string;
    ttl: number;
    forceRefresh: boolean;
    label: string;
    fetcher: () => Promise<T>;
    fallback: () => T;
  }): Promise<SwrResult<T>> {
    const { key, ttl, forceRefresh, label, fetcher, fallback } = opts;
    const staleKey = GITHUB_CACHE_KEYS.STALE(key);

    if (forceRefresh) {
      this.logger.log(`Force refresh: evicting cache key "${key}"`);
      await this.cacheManager?.del(key);
    } else {
      const cached = await this.cacheManager?.get(key);
      if (cached) {
        this.logger.log(`Cache HIT for ${label}`);
        return { data: cached as T, cached: true, stale: false };
      }
    }

    const staleCopy = await this.staleStore?.get<T>(staleKey);

    if (!forceRefresh && staleCopy !== undefined) {
      this.logger.log(`Serving stale ${label} while revalidating`);
      if (this.breaker?.canAttempt()) {
        this.refresh(key, staleKey, ttl, fetcher).catch((error: any) =>
          this.logger.warn(`Background revalidation failed for ${label}: ${error?.message}`),
        );
      }
      return { data: staleCopy, cached: false, stale: true };
    }

    this.logger.log(`Cache MISS for ${label}. Fetching from GitHub...`);
    try {
      const data = await this.refresh(key, staleKey, ttl, fetcher);
      return { data, cached: false, stale: false };
    } catch (error: any) {
      if (!(error instanceof CircuitOpenError) && !isUpstreamFailure(error)) {
        throw error;
      }
      if (staleCopy !== undefined) {
        this.logger.warn(`GitHub unavailable for ${label}, serving stale copy`);
        return { data: staleCopy, cached: false, stale: true };
      }
      // Nothing to serve and GitHub said "rate limited": keep the existing 429
      // contract so clients can back off, instead of returning placeholder data.
      if (typeof error?.getStatus === 'function' && error.getStatus() === HttpStatus.TOO_MANY_REQUESTS) {
        throw error;
      }
      this.logger.warn(`GitHub unavailable for ${label} and no stale copy, serving fallback data`);
      return { data: fallback(), cached: false, stale: true, fallbackSource: 'mock' };
    }
  }

  /** Single-flight upstream fetch that refreshes both the fresh and stale copies. */
  private refresh<T>(
    key: string,
    staleKey: string,
    ttl: number,
    fetcher: () => Promise<T>,
  ): Promise<T> {
    const existing = this.inflight.get(key);
    if (existing) return existing as Promise<T>;

    const run = (async () => {
      const data: T = this.breaker
        ? await this.breaker.execute(fetcher)
        : await fetcher();
      await this.cacheManager?.set(key, data, ttl);
      await this.staleStore?.set(staleKey, data, GITHUB_STALE_TTL);
      return data;
    })().finally(() => {
      this.inflight.delete(key);
    });
    this.inflight.set(key, run);
    return run;
  }

  private withFlags(result: SwrResult<unknown>) {
    return {
      cached: result.cached,
      ...(result.stale ? { stale: true } : {}),
      ...(result.fallbackSource ? { fallbackSource: result.fallbackSource } : {}),
    };
  }

  /**
   * Retrieves developer analytics with smart caching (TTL: 5 minutes).
   * If forceRefresh is true, invalidates existing cache and queries GitHub fresh.
   */
  async getDeveloperAnalyticsCached(
    username: string,
    token?: string,
    forceRefresh: boolean = false,
  ) {
    const result = await this.getWithSwr<Record<string, any>>({
      key: GITHUB_CACHE_KEYS.DEVELOPER(username),
      ttl: GITHUB_CACHE_TTL.DEVELOPER,
      forceRefresh,
      label: `developer analytics: ${username}`,
      fetcher: () => this.fetchDeveloperAnalytics(username, token),
      fallback: () => GITHUB_FALLBACK.DEVELOPER(username),
    });
    return { ...result.data, ...this.withFlags(result) };
  }

  /**
   * Retrieves user profile with smart caching (TTL: 10 minutes).
   */
  async getUserProfileCached(
    username: string,
    token?: string,
    forceRefresh: boolean = false,
  ) {
    const result = await this.getWithSwr<Record<string, any>>({
      key: GITHUB_CACHE_KEYS.PROFILE(username),
      ttl: GITHUB_CACHE_TTL.PROFILE,
      forceRefresh,
      label: `user profile: ${username}`,
      fetcher: () => this.fetchUserProfile(username, token),
      fallback: () => GITHUB_FALLBACK.PROFILE(username),
    });
    return { ...result.data, ...this.withFlags(result) };
  }

  /**
   * Retrieves user repository metadata with smart caching (TTL: 5 minutes).
   */
  async getUserReposCached(
    username: string,
    token?: string,
    forceRefresh: boolean = false,
    limit: number = 30,
  ) {
    const result = await this.getWithSwr<unknown[]>({
      key: `${GITHUB_CACHE_KEYS.REPOS(username)}:${limit}`,
      ttl: GITHUB_CACHE_TTL.REPOS,
      forceRefresh,
      label: `user repos: ${username}`,
      fetcher: () => this.fetchUserRepos(username, token, limit),
      fallback: () => GITHUB_FALLBACK.REPOS(),
    });
    return { repos: result.data, ...this.withFlags(result) };
  }

  /**
   * Retrieves user public events with smart caching (TTL: 3 minutes).
   */
  async getUserEventsCached(
    username: string,
    token?: string,
    forceRefresh: boolean = false,
    limit: number = 30,
  ) {
    const result = await this.getWithSwr<unknown[]>({
      key: `${GITHUB_CACHE_KEYS.EVENTS(username)}:${limit}`,
      ttl: GITHUB_CACHE_TTL.EVENTS,
      forceRefresh,
      label: `user events: ${username}`,
      // strict so failures reach the breaker; other errors keep the old "[]" behaviour
      fetcher: async () => {
        try {
          return await this.fetchUserEvents(username, token, limit, true);
        } catch (error: any) {
          if (isUpstreamFailure(error)) throw error;
          return [];
        }
      },
      fallback: () => GITHUB_FALLBACK.EVENTS(),
    });
    return { events: result.data, ...this.withFlags(result) };
  }

  /**
   * Retrieves user public gists summary with smart caching (TTL: 5 minutes).
   */
  async getUserGistsCached(
    username: string,
    token?: string,
    forceRefresh: boolean = false,
  ) {
    const result = await this.getWithSwr<Record<string, any>>({
      key: GITHUB_CACHE_KEYS.GISTS(username),
      ttl: GITHUB_CACHE_TTL.GISTS,
      forceRefresh,
      label: `user gists: ${username}`,
      fetcher: () => this.fetchUserGists(username, token),
      fallback: () => GITHUB_FALLBACK.GISTS(username),
    });
    return { ...result.data, ...this.withFlags(result) };
  }

  /**
   * Clears and invalidates all cached keys associated with a GitHub username.
   */
  async invalidateUserCache(username: string) {
    const normalized = username.toLowerCase();
    const developerKey = GITHUB_CACHE_KEYS.DEVELOPER(normalized);
    const profileKey = GITHUB_CACHE_KEYS.PROFILE(normalized);
    const reposKey = `${GITHUB_CACHE_KEYS.REPOS(normalized)}:30`;
    const eventsKey = `${GITHUB_CACHE_KEYS.EVENTS(normalized)}:30`;
    const gistsKey = GITHUB_CACHE_KEYS.GISTS(normalized);

    await Promise.all([
      this.cacheManager?.del(developerKey),
      this.cacheManager?.del(profileKey),
      this.cacheManager?.del(reposKey),
      this.cacheManager?.del(eventsKey),
      this.cacheManager?.del(gistsKey),
      this.staleStore?.del(GITHUB_CACHE_KEYS.STALE(developerKey)),
      this.staleStore?.del(GITHUB_CACHE_KEYS.STALE(profileKey)),
      this.staleStore?.del(GITHUB_CACHE_KEYS.STALE(reposKey)),
      this.staleStore?.del(GITHUB_CACHE_KEYS.STALE(eventsKey)),
      this.staleStore?.del(GITHUB_CACHE_KEYS.STALE(gistsKey)),
    ]);

    this.logger.log(`Successfully invalidated all caches for user: ${username}`);

    return {
      invalidated: true,
      username,
      clearedKeys: [developerKey, profileKey, reposKey, eventsKey, gistsKey],
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Synchronizes user data fresh from GitHub and updates the cache.
   */
  async syncUser(username: string, token?: string) {
    await this.invalidateUserCache(username);
    const freshData = await this.getDeveloperAnalyticsCached(username, token, true);

    return {
      synced: true,
      username,
      data: freshData,
      timestamp: new Date().toISOString(),
    };
  }
}

@Controller('api/v1/git')
export class GitConflictController {
  constructor(private readonly githubService: GithubService = new GithubService()) {}

  @Post('resolve-conflict')
  resolveConflict(@Body() body: ResolveConflictInput): Promise<ResolveConflictResult> {
    return this.githubService.resolveGitConflict(body);
  }
}
