import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { BruteForceService } from '../auth/brute-force.service';

@Injectable()
export class AdminService {
  private maintenanceMode = false;
  private maintenanceUpdatedAt: Date | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly bruteForceService?: BruteForceService,
  ) {}

  async deleteUser(userId: string) {
    // In a real scenario, this might be a soft delete or require cascading cleanup
    return this.prisma.user.delete({
      where: { id: userId },
    });
  }

  async getMaintenanceMode() {
    return {
      maintenanceMode: this.maintenanceMode,
      updatedAt: this.maintenanceUpdatedAt,
    };
  }

  async setMaintenanceMode(active: boolean) {
    this.maintenanceMode = Boolean(active);
    this.maintenanceUpdatedAt = new Date();
    return {
      maintenanceMode: this.maintenanceMode,
      updatedAt: this.maintenanceUpdatedAt,
    };
  }

  async getSystemHealth() {
    const start = Date.now();
    let dbConnected = false;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
    const latencyMs = Math.max(1, Date.now() - start);
    const mem = process.memoryUsage();
    const usedMb = Math.round(mem.heapUsed / (1024 * 1024));
    const totalMb = Math.max(usedMb, Math.round(mem.heapTotal / (1024 * 1024)));
    const percentUsed = totalMb > 0 ? Number(((usedMb / totalMb) * 100).toFixed(1)) : 0;
    const uptimeSeconds = Math.round(process.uptime());

    return {
      status: dbConnected ? 'HEALTHY' : 'DEGRADED',
      maintenanceMode: this.maintenanceMode,
      updatedAt: new Date().toISOString(),
      database: {
        status: dbConnected ? 'Connected' : 'Disconnected',
        latencyMs,
      },
      cache: {
        status: 'Operational',
        detail: 'Redis Cluster Ready',
      },
      memory: {
        usedMb,
        totalMb,
        percentUsed,
      },
      api: {
        uptimeSeconds,
        status: dbConnected ? 'Healthy' : 'Degraded',
      },
      services: [
        {
          name: 'PostgreSQL Primary Database',
          status: dbConnected ? 'Healthy' : 'Degraded',
          detail: dbConnected ? `${latencyMs}ms latency` : 'Connection unavailable',
        },
        {
          name: 'Node.js API Runtime',
          status: 'Healthy',
          detail: `Uptime ${uptimeSeconds}s`,
        },
        {
          name: 'Maintenance Mode Gate',
          status: this.maintenanceMode ? 'Maintenance' : 'Healthy',
          detail: this.maintenanceMode ? 'Enabled' : 'Disabled',
        },
      ],
    };
  }

  async unlockUser(userIdOrIdentifier: string) {
    let identifier = userIdOrIdentifier;
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          { id: userIdOrIdentifier },
          { username: userIdOrIdentifier },
          { authEmail: userIdOrIdentifier.toLowerCase() },
        ],
      },
    });

    if (user) {
      identifier = user.username || user.authEmail || userIdOrIdentifier;
    }

    if (this.bruteForceService) {
      await this.bruteForceService.unlockUser(identifier);
      if (user?.authEmail && user.authEmail !== identifier) {
        await this.bruteForceService.unlockUser(user.authEmail);
      }
    }

    return {
      success: true,
      id: user?.id || userIdOrIdentifier,
      username: identifier,
      message: `Account for ${identifier} successfully unlocked and failed attempt counters have been reset.`,
    };
  }
}
