export interface GitHubSponsorsSummary {
  visible: boolean;
  sponsorUrl: string | null;
  sponsorCount: number;
}

export function buildGitHubSponsorsSummary(
  username: string,
  hasSponsorsListing: boolean,
  publicSponsorCount: number,
): GitHubSponsorsSummary {
  const trimmed = username.trim();
  if (!hasSponsorsListing || !trimmed) {
    return {
      visible: false,
      sponsorUrl: null,
      sponsorCount: 0,
    };
  }

  return {
    visible: true,
    sponsorUrl: `https://github.com/sponsors/${encodeURIComponent(trimmed)}`,
    sponsorCount: Math.max(0, Math.floor(publicSponsorCount)),
  };
}
