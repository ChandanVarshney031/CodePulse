import { Injectable, Logger } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';

export interface PlayerClientSignature {
  playerId: string;
  ipAddress: string;
  hardwareHash: string;
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

@Injectable()
export class AntiCollusionClusterInterceptorService {
  private readonly logger = new Logger(AntiCollusionClusterInterceptorService.name);

  public validateMatchup(
    playerA: PlayerClientSignature,
    playerB: PlayerClientSignature,
  ): { allowed: boolean; violationReason?: string } {
    if (constantTimeStringEqual(playerA.ipAddress, playerB.ipAddress)) {
      this.logger.warn(
        `Blocked collusion match between ${playerA.playerId} and ${playerB.playerId}: Shared IP ${playerA.ipAddress}`,
      );
      return { allowed: false, violationReason: 'SHARED_IP_SUBNET' };
    }

    if (constantTimeStringEqual(playerA.hardwareHash, playerB.hardwareHash)) {
      this.logger.warn(
        `Blocked collusion match between ${playerA.playerId} and ${playerB.playerId}: Shared Hardware ID`,
      );
      return { allowed: false, violationReason: 'SHARED_HARDWARE_FINGERPRINT' };
    }

    return { allowed: true };
  }
}
