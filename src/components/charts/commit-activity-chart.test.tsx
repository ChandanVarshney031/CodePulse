import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CommitActivityChart } from './commit-activity-chart';

vi.mock('echarts-for-react', () => ({
  default: function MockECharts() {
    return <div data-testid="mock-echarts" />;
  },
}));

describe('CommitActivityChart (#7864)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('hydrates stored timeframe from localStorage without sync setState effect and persists clicks', () => {
    localStorage.setItem('codepulse_chart_timeframe', '7D');

    render(<CommitActivityChart data={[]} />);

    const sevenDayBtn = screen.getByRole('button', { name: '7D' });
    expect(sevenDayBtn.className).toContain('shadow-sm');

    fireEvent.click(screen.getByRole('button', { name: '6M' }));
    expect(localStorage.getItem('codepulse_chart_timeframe')).toBe('6M');
    expect(screen.getByRole('button', { name: '6M' }).className).toContain('shadow-sm');
  });
});
