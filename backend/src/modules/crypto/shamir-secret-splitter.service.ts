import { randomBytes } from 'node:crypto';

/**
 * GF(256) Shamir Secret Sharing Threshold Splitter [CRYPTO-GUARD-04]
 * Splits secrets into N shares where any K shares reconstruct the secret
 * using Lagrange interpolation over GF(2^8) (AES irreducible polynomial 0x11b).
 */

export interface SecretShare {
  x: number;
  y: Buffer;
}

export class ShamirSecretSplitterService {
  private gfMul(a: number, b: number): number {
    let p = 0;
    for (let i = 0; i < 8; i++) {
      if ((b & 1) !== 0) p ^= a;
      const hi = a & 0x80;
      a = (a << 1) & 0xff;
      if (hi !== 0) a ^= 0x1b;
      b >>>= 1;
    }
    return p;
  }

  private gfPow(base: number, exp: number): number {
    let res = 1;
    while (exp > 0) {
      if ((exp & 1) !== 0) res = this.gfMul(res, base);
      base = this.gfMul(base, base);
      exp >>>= 1;
    }
    return res;
  }

  private gfInv(a: number): number {
    if (a === 0) throw new Error('Division by zero in GF(256)');
    return this.gfPow(a, 254);
  }

  public split(secret: Buffer, totalShares: number, threshold: number): SecretShare[] {
    if (threshold < 2 || threshold > totalShares || totalShares > 255) {
      throw new Error('Invalid threshold or share count');
    }
    const shares: SecretShare[] = Array.from({ length: totalShares }, (_, i) => ({
      x: i + 1,
      y: Buffer.alloc(secret.length),
    }));

    for (let byteIdx = 0; byteIdx < secret.length; byteIdx++) {
      const coeffs = [secret[byteIdx], ...Array.from(randomBytes(threshold - 1))];
      for (const share of shares) {
        let val = 0;
        let xPow = 1;
        for (const c of coeffs) {
          val ^= this.gfMul(c, xPow);
          xPow = this.gfMul(xPow, share.x);
        }
        share.y[byteIdx] = val;
      }
    }
    return shares;
  }

  public reconstruct(shares: SecretShare[]): Buffer {
    if (shares.length < 2) throw new Error('Need at least 2 shares');
    const len = shares[0].y.length;
    const out = Buffer.alloc(len);

    for (let byteIdx = 0; byteIdx < len; byteIdx++) {
      let acc = 0;
      for (let i = 0; i < shares.length; i++) {
        let num = 1;
        let den = 1;
        for (let j = 0; j < shares.length; j++) {
          if (i === j) continue;
          num = this.gfMul(num, shares[j].x);
          den = this.gfMul(den, shares[i].x ^ shares[j].x);
        }
        const lagrange = this.gfMul(num, this.gfInv(den));
        acc ^= this.gfMul(shares[i].y[byteIdx], lagrange);
      }
      out[byteIdx] = acc;
    }
    return out;
  }
}
