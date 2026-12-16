import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import React from 'react';
import { toast } from 'sonner';
import { CodeArenaEditor } from './code-arena-editor';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

// Five cases with an 80 ms tick each take ~400 ms, so wait well past that
// instead of sleeping for a fixed time that a slow CI runner can overrun.
const VERDICT_WAIT = { timeout: 4000 };

describe('CodeArenaEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Keep tests off the network: by default the execution API is unreachable.
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('network unavailable'))));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const defaultProps = {
    problemTitle: 'Two Sum Algorithmic Challenge',
    problemDescription: 'Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.',
  };

  it('renders problem specification and editor correctly', () => {
    render(<CodeArenaEditor {...defaultProps} />);

    expect(screen.getByTestId('code-arena-editor-container')).toBeInTheDocument();
    expect(screen.getByText('Two Sum Algorithmic Challenge')).toBeInTheDocument();
    expect(screen.getByTestId('execute-code-btn')).toBeInTheDocument();
    expect(screen.getByTestId('test-cases-list')).toBeInTheDocument();
  });

  it('switches tabs between tests, console output, and telemetry', () => {
    render(<CodeArenaEditor {...defaultProps} />);

    // Click Console Output Tab
    const consoleTab = screen.getByText('Console Output');
    fireEvent.click(consoleTab);
    expect(screen.getByTestId('execution-console-output')).toBeInTheDocument();

    // Click Telemetry Tab
    const telemetryTab = screen.getByText('Telemetry');
    fireEvent.click(telemetryTab);
    expect(screen.getByText('Total Execution Time')).toBeInTheDocument();
  });

  it('executes code and updates live test cases', async () => {
    const onRunCompleteMock = vi.fn();
    render(<CodeArenaEditor {...defaultProps} onRunComplete={onRunCompleteMock} />);

    fireEvent.click(screen.getByTestId('execute-code-btn'));

    const summary = await screen.findByTestId('execution-verdict-summary', {}, VERDICT_WAIT);
    expect(summary).toBeInTheDocument();
    expect(within(summary).getByTestId('execution-verdict-badge')).toHaveTextContent('Accepted');
    expect(onRunCompleteMock).toHaveBeenCalledWith(
      expect.objectContaining({
        passed: true,
        passedTests: 5,
        totalTests: 5,
      })
    );
    expect(screen.getByTestId('execute-code-btn')).toBeEnabled();
  });

  it('announces the verdict through a persistent status live region', async () => {
    render(<CodeArenaEditor {...defaultProps} />);

    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toBeEmptyDOMElement();

    fireEvent.click(screen.getByTestId('execute-code-btn'));

    await within(region).findByTestId('execution-verdict-summary', {}, VERDICT_WAIT);
    expect(region).toHaveTextContent('All Test Cases Passed!');
  });

  it('still renders the verdict when the execution backend never answers', async () => {
    let seenSignal: AbortSignal | undefined;
    const hangingFetch = vi.fn((_url: string, init?: RequestInit) => {
      seenSignal = init?.signal ?? undefined;
      return new Promise<Response>(() => {});
    });
    vi.stubGlobal('fetch', hangingFetch);
    const onRunCompleteMock = vi.fn();

    render(
      <CodeArenaEditor {...defaultProps} executionApiTimeoutMs={50} onRunComplete={onRunCompleteMock} />
    );
    fireEvent.click(screen.getByTestId('execute-code-btn'));

    expect(await screen.findByTestId('execution-verdict-summary', {}, VERDICT_WAIT)).toBeInTheDocument();
    expect(hangingFetch).toHaveBeenCalledTimes(1);
    expect(seenSignal?.aborted).toBe(true);
    expect(onRunCompleteMock).toHaveBeenCalledTimes(1);
    expect(onRunCompleteMock.mock.calls[0][0].stdout).toContain('gave no answer within 50ms');
    expect(screen.getByTestId('execute-code-btn')).toBeEnabled();
  });

  it('marks the run as backend verified when the execution API answers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('{}', { status: 200 })))
    );

    render(<CodeArenaEditor {...defaultProps} />);
    fireEvent.click(screen.getByTestId('execute-code-btn'));

    await screen.findByTestId('execution-verdict-summary', {}, VERDICT_WAIT);
    expect(toast.success).toHaveBeenCalledWith(
      'All Test Cases Passed!',
      expect.objectContaining({ description: expect.stringContaining('(Backend Verified)') })
    );
  });

  it('shows a Wrong Answer badge when the submission fails test cases', async () => {
    const onRunCompleteMock = vi.fn();
    render(
      <CodeArenaEditor
        {...defaultProps}
        initialCode={'function twoSum(nums, target) { return [0, 0]; }'}
        onRunComplete={onRunCompleteMock}
      />
    );

    fireEvent.click(screen.getByTestId('execute-code-btn'));

    const summary = await screen.findByTestId('execution-verdict-summary', {}, VERDICT_WAIT);
    expect(within(summary).getByTestId('execution-verdict-badge')).toHaveTextContent('Wrong Answer');
    expect(summary).toHaveTextContent('Test Suite Failed');
    expect(onRunCompleteMock).toHaveBeenCalledWith(expect.objectContaining({ passed: false }));
    expect(toast.error).toHaveBeenCalledTimes(1);
  });
});
