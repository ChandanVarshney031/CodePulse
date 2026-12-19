/**
 * IPv4 CIDR Prefix Matcher [NET-MESH-06]
 * Evaluates IPv4 addresses against CIDR blocks using 32-bit bitmask arithmetic.
 */

interface CidrRule {
  network: number;
  mask: number;
  prefixLen: number;
}

export class CidrRadixMatcherService {
  private readonly rules: CidrRule[] = [];

  public ipv4ToInt(ip: string): number {
    const octets = ip.trim().split('.');
    if (octets.length !== 4) throw new Error(`Invalid IPv4: ${ip}`);
    let val = 0;
    for (const part of octets) {
      const n = Number(part);
      if (!Number.isInteger(n) || n < 0 || n > 255) {
        throw new Error(`Invalid IPv4 octet: ${part}`);
      }
      val = ((val << 8) | n) >>> 0;
    }
    return val;
  }

  public addCidr(cidr: string): void {
    const [ipStr, prefixStr] = cidr.split('/');
    const prefixLen = Number(prefixStr ?? '32');
    if (!Number.isInteger(prefixLen) || prefixLen < 0 || prefixLen > 32) {
      throw new Error(`Invalid CIDR prefix: ${cidr}`);
    }
    const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
    const network = (this.ipv4ToInt(ipStr) & mask) >>> 0;
    this.rules.push({ network, mask, prefixLen });
  }

  public matches(ip: string): boolean {
    const addr = this.ipv4ToInt(ip);
    return this.rules.some((r) => ((addr & r.mask) >>> 0) === r.network);
  }
}
