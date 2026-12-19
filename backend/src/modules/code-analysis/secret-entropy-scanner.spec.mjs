import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SecretEntropyScannerService } from './secret-entropy-scanner.service.ts';

describe('SecretEntropyScannerService (AST-ANALYZER-09)', () => {
  it('flags high-entropy tokens and known provider prefixes', () => {
    const scanner = new SecretEntropyScannerService();
    assert.strictEqual(scanner.isPotentialSecret('ghp_1234567890abcdef1234'), true);
    assert.strictEqual(scanner.isPotentialSecret('aB9$kL2#mP7@qR4!zX8&vW1'), true);
    assert.strictEqual(scanner.isPotentialSecret('aaaaaaaaaaaaaaaaaaaa'), false);
  });
});
