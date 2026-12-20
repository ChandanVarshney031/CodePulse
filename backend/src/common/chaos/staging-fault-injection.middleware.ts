export interface FaultInjectionConfig {
  environment: string;
  enabledHeader?: string;
  delayHeader?: string;
  statusHeader?: string;
  allowedEnvironments?: string[];
}

export interface FaultHttpRequest {
  headers: Record<string, string | string[] | undefined>;
}

export interface FaultHttpResponse {
  status(code: number): FaultHttpResponse;
  json(body: unknown): void;
}

export type NextFunction = () => void;

export function createStagingFaultInjectionMiddleware(
  config: FaultInjectionConfig,
) {
  const allowed = new Set(
    (config.allowedEnvironments ?? ['staging', 'test']).map((e) =>
      e.toLowerCase(),
    ),
  );
  const enabledHeader = (config.enabledHeader ?? 'x-fault-inject').toLowerCase();
  const delayHeader = (config.delayHeader ?? 'x-fault-delay-ms').toLowerCase();
  const statusHeader = (config.statusHeader ?? 'x-fault-status').toLowerCase();

  return async (
    req: FaultHttpRequest,
    res: FaultHttpResponse,
    next: NextFunction,
  ): Promise<void> => {
    if (!allowed.has(config.environment.toLowerCase())) {
      next();
      return;
    }

    const rawEnabled = req.headers[enabledHeader];
    const enabled = Array.isArray(rawEnabled) ? rawEnabled[0] : rawEnabled;
    if (enabled !== 'true' && enabled !== '1') {
      next();
      return;
    }

    const rawDelay = req.headers[delayHeader];
    const delayVal = Number(Array.isArray(rawDelay) ? rawDelay[0] : rawDelay);
    if (Number.isFinite(delayVal) && delayVal > 0 && delayVal <= 10000) {
      await new Promise((resolve) => setTimeout(resolve, delayVal));
    }

    const rawStatus = req.headers[statusHeader];
    const statusVal = Number(
      Array.isArray(rawStatus) ? rawStatus[0] : rawStatus,
    );
    if (Number.isInteger(statusVal) && statusVal >= 400 && statusVal <= 599) {
      res.status(statusVal).json({
        error: 'InjectedFault',
        statusCode: statusVal,
        environment: config.environment,
      });
      return;
    }

    next();
  };
}
