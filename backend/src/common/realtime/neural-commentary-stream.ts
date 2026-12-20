export interface CommentaryChunk {
  id: string;
  text: string;
  timestampMs: number;
}

export interface FilteredCommentaryChunk extends CommentaryChunk {
  filtered: boolean;
  redactedTerms: string[];
}

export class NeuralCommentaryStreamFilter {
  private readonly blockedTerms: RegExp[];

  constructor(blockedTerms: string[] = ['password', 'secret', 'api_key', 'token']) {
    this.blockedTerms = blockedTerms.map(
      (term) => new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'),
    );
  }

  filterChunk(chunk: CommentaryChunk): FilteredCommentaryChunk {
    let text = chunk.text;
    const redactedTerms: string[] = [];

    for (const regex of this.blockedTerms) {
      if (regex.test(text)) {
        redactedTerms.push(regex.source);
        text = text.replace(regex, '[REDACTED]');
      }
    }

    return {
      ...chunk,
      text,
      filtered: redactedTerms.length > 0,
      redactedTerms,
    };
  }
}
