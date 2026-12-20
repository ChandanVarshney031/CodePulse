import { NeuralCommentaryStreamFilter } from './neural-commentary-stream';

describe('NeuralCommentaryStreamFilter', () => {
  it('redacts sensitive terms in commentary chunks', () => {
    const filter = new NeuralCommentaryStreamFilter();
    const res = filter.filterChunk({
      id: 'c1',
      text: 'Do not expose the api_key or token here',
      timestampMs: 1000,
    });

    expect(res.filtered).toBe(true);
    expect(res.text).toBe('Do not expose the [REDACTED] or [REDACTED] here');
  });
});
