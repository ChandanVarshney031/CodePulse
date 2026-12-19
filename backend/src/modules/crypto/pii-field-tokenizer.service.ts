import { createHmac } from 'node:crypto';

/**
 * Format-Preserving Deterministic PII Tokenizer & Redaction Engine [CRYPTO-GUARD-10]
 * Replaces emails and bearer tokens in telemetry payloads with deterministic
 * HMAC-derived pseudonyms for privacy-preserving debugging.
 */

export class PiiFieldTokenizerService {
  private readonly hmacKey: string;

  constructor(hmacKey = 'ephemeral-dev-tokenizer-key') {
    this.hmacKey = hmacKey;
  }

  public tokenizeValue(value: string): string {
    const tag = createHmac('sha256', this.hmacKey).update(value).digest('hex').slice(0, 12);
    return `tok_${tag}`;
  }

  public scrubText(input: string): string {
    const emailRe = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    const bearerRe = /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
    return input
      .replace(emailRe, (match) => this.tokenizeValue(match))
      .replace(bearerRe, (match) => `Bearer ${this.tokenizeValue(match)}`);
  }
}
