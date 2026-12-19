import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CognitiveRefactorSplitDiff from './CognitiveRefactorSplitDiff';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient();
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('CognitiveRefactorSplitDiff', () => {
  it('starts empty with a paste prompt instead of hardcoded SAMPLE_SMELLY_CODE', () => {
    renderWithQuery(<CognitiveRefactorSplitDiff />);

    const textarea = screen.getByPlaceholderText(/Paste TypeScript\/JavaScript source code here/i) as HTMLTextAreaElement;
    expect(textarea.value).toBe('');
    expect(screen.getByRole('button', { name: /Reduce Cognitive Complexity/i })).toBeDisabled();
    expect(screen.queryByText('Sample Demo')).not.toBeInTheDocument();
  });

  it('allows explicitly loading the sample demo or passing initialSourceCode', () => {
    renderWithQuery(<CognitiveRefactorSplitDiff />);

    fireEvent.click(screen.getByRole('button', { name: /Load Smelly Sample/i }));
    expect(screen.getByText('Sample Demo')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reduce Cognitive Complexity/i })).toBeEnabled();
  });
});
