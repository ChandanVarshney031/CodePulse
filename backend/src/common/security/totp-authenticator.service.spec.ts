import { TotpAuthenticatorService } from './totp-authenticator.service';

describe('TotpAuthenticatorService (#7952)', () => {
  it('validates TOTP codes across drift windows in constant time', () => {
    const totp = new TotpAuthenticatorService(30, 6);
    const secret = 'JBSWY3DPEHPK3PXP';
    const baseTs = 1_700_000_000_000;

    const currentCode = totp.generateCode(secret, baseTs);
    const prevCode = totp.generateCode(secret, baseTs - 30_000);
    const nextCode = totp.generateCode(secret, baseTs + 30_000);

    expect(totp.validateCodeWithDrift(secret, currentCode, 1, baseTs)).toEqual({
      isValid: true,
      driftSteps: 0,
      stepOffsetSeconds: 0,
    });
    expect(totp.validateCodeWithDrift(secret, prevCode, 1, baseTs)).toEqual({
      isValid: true,
      driftSteps: -1,
      stepOffsetSeconds: -30,
    });
    expect(totp.validateCodeWithDrift(secret, nextCode, 1, baseTs)).toEqual({
      isValid: true,
      driftSteps: 1,
      stepOffsetSeconds: 30,
    });
  });

  it('rejects invalid, empty, wrong-length, and out-of-window TOTP tokens', () => {
    const totp = new TotpAuthenticatorService(30, 6);
    const secret = 'JBSWY3DPEHPK3PXP';
    const baseTs = 1_700_000_000_000;

    const farCode = totp.generateCode(secret, baseTs + 120_000);
    expect(totp.validateCodeWithDrift(secret, farCode, 1, baseTs).isValid).toBe(
      false,
    );
    expect(totp.validateCodeWithDrift(secret, '', 1, baseTs).isValid).toBe(
      false,
    );
    expect(totp.validateCodeWithDrift(secret, '123', 1, baseTs).isValid).toBe(
      false,
    );
    expect(
      totp.validateCodeWithDrift(secret, '000000', 1, baseTs).isValid,
    ).toBe(false);
  });
});
