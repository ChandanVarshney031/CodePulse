import { SriHashCalculatorService } from './sri-hash-calculator.service';

describe('SriHashCalculatorService (#7953)', () => {
  it('verifies matching SHA-384 and SHA-512 SRI integrity digests in constant time', () => {
    const sha384 = new SriHashCalculatorService('sha384');
    const sha512 = new SriHashCalculatorService('sha512');
    const content = 'console.log("codepulse-sri");';

    const r384 = sha384.calculateIntegrity(content);
    const r512 = sha512.calculateIntegrity(content);

    expect(sha384.verifyIntegrity(content, r384.integrityString)).toBe(true);
    expect(sha512.verifyIntegrity(content, r512.integrityString)).toBe(true);
  });

  it('rejects malformed, tampered, unsupported-alg, and mismatched-length integrity strings', () => {
    const service = new SriHashCalculatorService('sha384');
    const content = 'console.log("codepulse-sri");';
    const { integrityString } = service.calculateIntegrity(content);
    const tampered =
      integrityString.slice(0, -1) +
      (integrityString.endsWith('A') ? 'B' : 'A');

    expect(service.verifyIntegrity(content, tampered)).toBe(false);
    expect(service.verifyIntegrity(content, 'sha384-short')).toBe(false);
    expect(service.verifyIntegrity(content, 'sha256-abc')).toBe(false);
    expect(service.verifyIntegrity(content, 'sha384-abc-extra')).toBe(false);
    expect(service.verifyIntegrity(content, '')).toBe(false);
  });
});
