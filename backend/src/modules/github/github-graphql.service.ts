import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';

@Injectable()
export class GithubGraphqlService {
  private readonly logger = new Logger(GithubGraphqlService.name);
  private readonly graphqlEndpoint = 'https://api.github.com/graphql';

  async fetchBatchedUserProfile(username: string, token?: string) {
    this.logger.log(`Executing batched GitHub GraphQL query for: ${username}`);

    const query = `
      query GetDeveloperProfile($login: String!) {
        user(login: $login) {
          name
          login
          avatarUrl
          bio
          location
          company
          websiteUrl
          followers { totalCount }
          following { totalCount }
          repositories(first: 50, ownerAffiliations: OWNER, orderBy: {field: STARGAZERS, direction: DESC}) {
            nodes {
              name
              description
              stargazerCount
              forkCount
              primaryLanguage {
                name
                color
              }
            }
          }
          contributionsCollection {
            totalCommitContributions
            totalPullRequestContributions
            totalIssueContributions
            contributionCalendar {
              totalContributions
              weeks {
                contributionDays {
                  date
                  contributionCount
                }
              }
            }
          }
          repositoryDiscussions(first: 100, orderBy: { field: CREATED_AT, direction: DESC }) {
            totalCount
            nodes {
              createdAt
            }
          }
          discussionAnswers: repositoryDiscussionComments(first: 100) {
            totalCount
            nodes {
              createdAt
              isAnswer
            }
          }
          acceptedDiscussionAnswers: repositoryDiscussionComments(first: 100, onlyAnswers: true) {
            totalCount
            nodes {
              createdAt
            }
          }
        }
      }
    `;

    try {
      const headers: Record<string, string> = {
        'User-Agent': 'CodePulse-App',
      };
      if (token) {
        headers['Authorization'] = `bearer ${token}`;
      }

      const response = await axios.post(
        this.graphqlEndpoint,
        { query, variables: { login: username } },
        { headers, timeout: 5000 }
      );

      return response.data?.data?.user || null;
    } catch (err: any) {
      this.logger.warn(`GraphQL query failed, falling back to mock or REST: ${err.message}`);
      return null;
    }
  }

  async fetchUserDiscussions(username: string, token?: string) {
    if (!token) return null;

    const query = `
      query GetDeveloperDiscussions($login: String!) {
        user(login: $login) {
          repositoryDiscussions(first: 100, orderBy: { field: CREATED_AT, direction: DESC }) {
            totalCount
            nodes {
              createdAt
            }
          }
          discussionAnswers: repositoryDiscussionComments(first: 100) {
            totalCount
            nodes {
              createdAt
              isAnswer
            }
          }
          acceptedDiscussionAnswers: repositoryDiscussionComments(first: 100, onlyAnswers: true) {
            totalCount
            nodes {
              createdAt
            }
          }
        }
      }
    `;

    try {
      const response = await axios.post(
        this.graphqlEndpoint,
        { query, variables: { login: username } },
        {
          headers: {
            'User-Agent': 'CodePulse-App',
            Authorization: `bearer ${token}`,
          },
          timeout: 5000,
        },
      );

      const userNode = response.data?.data?.user;
      if (!userNode) return null;

      const started = Math.max(0, Number(userNode.repositoryDiscussions?.totalCount ?? 0));
      const answerNodes = Array.isArray(userNode.discussionAnswers?.nodes)
        ? userNode.discussionAnswers.nodes
        : [];
      const answersGiven = Math.max(
        0,
        Number(userNode.discussionAnswers?.totalCount ?? answerNodes.length),
      );
      const acceptedAnswers =
        typeof userNode.acceptedDiscussionAnswers?.totalCount === 'number'
          ? Math.max(0, Number(userNode.acceptedDiscussionAnswers.totalCount))
          : answerNodes.filter((n: any) => n?.isAnswer === true).length;

      return {
        started,
        answersGiven,
        acceptedAnswers,
        hasActivity: started > 0 || answersGiven > 0 || acceptedAnswers > 0,
      };
    } catch (err: any) {
      this.logger.warn(`GraphQL discussions query failed for ${username}: ${err.message}`);
      return null;
    }
  }
}
