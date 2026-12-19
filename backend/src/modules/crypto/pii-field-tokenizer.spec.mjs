import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PiiFieldTokenizerService } from './pii-field-tokenizer.service.ts';

describe('PiiFieldTokenizerService (CRYPTO-GUARD-10)', () => {
  it('deterministically tokenizes emails and bearer credentials', () => {
    const svc = new PiiFieldTokenizerService('secret-salt');
    const input = 'User alice@example.com sent Authorization: Bearer abc.def.ghi';
    const scrubbed = svc.scrubText(input);

    assert.ok(!scrubbed.includes('alice@example.com'));
    assert.ok(!scrubbed.includes('abc.def.ghi'));
    assert.strictEqual(scrubbed, svc.scrubText(input));
  });
});
