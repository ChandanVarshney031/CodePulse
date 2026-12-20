import React from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { CommitActivityChart } from './commit-activity-chart';
import { ContributionHeatmap } from './contribution-heatmap';
import { LanguageDistribution } from './language-distribution';
import { RadarCompareChart } from './radar-compare-chart';
import { RepositoryGrowth } from './repository-growth';
import { RepoStarGrowthChart } from './repo-star-growth-chart';
import { CodeChurnChart } from './code-churn-chart';
import { GlobalRankingMeter } from './global-ranking-meter';
import { RepositoryBubbleChart } from './repository-bubble-chart';
import { RepoSparkline } from './repo-sparkline';
import type { ContributionDay, LanguageStat, Repository } from '@/types';

const capturedOptions: Array<Record<string, unknown>> = [];

vi.mock('echarts-for-react', () => ({
  default: function MockECharts(props: { option: Record<string, unknown> }) {
    capturedOptions.push(props.option);
    return <div data-testid="mock-echarts" />;
  },
}));

describe('Chart Accessibility: Summaries, Data Tables & Color-Independent Encodings (#8659)', () => {
  beforeEach(() => {
    capturedOptions.length = 0;
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('toggles accessible data table and announces state in CommitActivityChart', () => {
    const today = new Date().toISOString().slice(0, 10);
    render(
      <CommitActivityChart
        data={[{ date: today, commits: 14, additions: 100, deletions: 20 }]}
      />,
    );

    expect(
      screen.getByText(/14 total commits across 1 active days/i),
    ).toBeInTheDocument();

    const toggle = screen.getByRole('button', {
      name: /show data table for commit activity/i,
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('table')).toBeNull();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(
      /Commit Activity data table shown, 1 row\./i,
    );

    const table = screen.getByRole('table');
    expect(within(table).getByText(today)).toBeInTheDocument();
    expect(within(table).getByText('14')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('status')).toHaveTextContent(
      /Commit Activity data table hidden\./i,
    );
  });

  it('renders summary, data table, and L0-L4 intensity labels in ContributionHeatmap', () => {
    const days: ContributionDay[] = [
      { date: '2026-01-01', count: 0, level: 0 },
      { date: '2026-01-02', count: 12, level: 4 },
    ];
    render(<ContributionHeatmap data={days} />);

    expect(screen.getByText('Less (L0–L4)')).toBeInTheDocument();
    expect(screen.getByText(/12 total contributions across 1 active days/i)).toBeInTheDocument();

    const toggle = screen.getByRole('button', {
      name: /show data table for contribution activity grid/i,
    });
    fireEvent.click(toggle);
    const table = screen.getByRole('table');
    expect(within(table).getByText('2026-01-02')).toBeInTheDocument();
    expect(within(table).getByText('Level 4')).toBeInTheDocument();
  });

  it('syncs LanguageDistribution data table toggle and configures ECharts decals', () => {
    const languages: LanguageStat[] = [
      { name: 'TypeScript', percentage: 65, linesOfCode: 12000, repos: 4, color: '#3178c6' },
      { name: 'Rust', percentage: 35, linesOfCode: 6500, repos: 2, color: '#dea584' },
    ];
    render(<LanguageDistribution data={languages} />);

    expect(capturedOptions[0]?.aria).toEqual({
      enabled: true,
      decal: { show: true },
    });
    expect(screen.getByText(/Top language is TypeScript at 65%/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /show data table for language distribution/i }),
    );
    const table = screen.getByRole('table');
    expect(within(table).getByText('TypeScript')).toBeInTheDocument();
    expect(within(table).getByText('65%')).toBeInTheDocument();
    expect(within(table).getByText('Rust')).toBeInTheDocument();
  });

  it('differentiates RadarCompareChart series by dash pattern, symbol, and table rows', () => {
    render(
      <RadarCompareChart
        developers={[
          { name: 'alice', values: [120, 10, 5, 8, 50, 14] },
          { name: 'bob', values: [90, 15, 3, 12, 80, 20] },
        ]}
      />,
    );

    const opt = capturedOptions[0] as {
      aria?: { enabled: boolean; decal?: { show: boolean } };
      series: Array<{ data: Array<{ symbol: string; lineStyle: { type: unknown } }> }>;
    };
    expect(opt.aria).toEqual({ enabled: true, decal: { show: true } });
    const seriesItems = opt.series[0].data;
    expect(seriesItems[0].symbol).not.toBe(seriesItems[1].symbol);
    expect(seriesItems[0].lineStyle.type).not.toBe(seriesItems[1].lineStyle.type);

    expect(screen.getByText(/Comparing alice vs bob/i)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: /show data table/i }),
    );
    const table = screen.getByRole('table');
    expect(within(table).getByText('alice')).toBeInTheDocument();
    expect(within(table).getByText('bob')).toBeInTheDocument();
  });

  it('renders accessible summary and table for RepositoryGrowth, RepoStarGrowthChart, CodeChurnChart, GlobalRankingMeter, RepositoryBubbleChart, and RepoSparkline', () => {
    // RepositoryGrowth
    const r1 = render(
      <RepositoryGrowth data={[{ month: 'Jan', value: 25 }, { month: 'Feb', value: 40 }]} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /show data table for contribution growth/i }));
    expect(within(screen.getByRole('table')).getByText('Feb')).toBeInTheDocument();
    r1.unmount();

    // RepoStarGrowthChart
    const r2 = render(
      <RepoStarGrowthChart repo={{ stars: 120, createdAt: '2025-01-01T00:00:00Z' }} />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: /show data table for star growth/i }),
    );
    expect(within(screen.getByRole('table')).getByText('Forecast (30d)')).toBeInTheDocument();
    r2.unmount();

    // CodeChurnChart
    const r3 = render(
      <CodeChurnChart
        data={{
          totalAdditions: 320,
          totalDeletions: 80,
          netCodeGrowth: 240,
          overallRefactoringRatio: 0.25,
          churnProfile: 'FEATURE_HEAVY',
          timeSeries: [{ date: '2026-01-01', additions: 320, deletions: 80, refactoringRatio: 0.25 }],
        }}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: /show data table for code churn/i }),
    );
    expect(within(screen.getByRole('table')).getByText('+320')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('-80')).toBeInTheDocument();
    r3.unmount();

    // GlobalRankingMeter
    const r4 = render(
      <GlobalRankingMeter stats={{ totalCommits: 100 }} rating={{ growthScore: 5000 }} />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: /show data table for global ranking/i }),
    );
    expect(within(screen.getByRole('table')).getByText('Top 50.0%')).toBeInTheDocument();
    r4.unmount();

    // RepositoryBubbleChart
    const r5 = render(
      <RepositoryBubbleChart
        owner="octocat"
        repos={[
          {
            id: '1',
            name: 'hello-world',
            fullName: 'octocat/hello-world',
            url: 'https://github.com/octocat/hello-world',
            stars: 88,
            forks: 12,
            language: 'TypeScript',
          } as Repository,
        ]}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: /show data table for top repositories/i }),
    );
    expect(within(screen.getByRole('table')).getByText('hello-world')).toBeInTheDocument();
    r5.unmount();

    // RepoSparkline
    render(<RepoSparkline id="alpha-repo" />);
    fireEvent.click(
      screen.getByRole('button', { name: /show data table for alpha-repo activity sparkline/i }),
    );
    expect(within(screen.getByRole('table')).getByText('T-0')).toBeInTheDocument();
  });
});
