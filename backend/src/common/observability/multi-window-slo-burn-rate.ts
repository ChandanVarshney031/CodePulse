export type AlertSeverity = 'none' | 'ticket' | 'page';

export interface SloWindowSample {
  windowMinutes: number;
  totalRequests: number;
  errorRequests: number;
}

export interface MultiWindowAlertRule {
  name: string;
  severity: Exclude<AlertSeverity, 'none'>;
  shortWindowMinutes: number;
  longWindowMinutes: number;
  burnRateThreshold: number;
}

export interface SloDefinition {
  serviceName: string;
  sloTarget: number; // e.g., 0.999 for 99.9%
  rules?: MultiWindowAlertRule[];
}

export interface WindowBurnRateResult {
  windowMinutes: number;
  totalRequests: number;
  errorRequests: number;
  errorRate: number;
  burnRate: number;
}

export interface RuleEvaluationResult {
  ruleName: string;
  severity: Exclude<AlertSeverity, 'none'>;
  triggered: boolean;
  shortWindowBurnRate: number;
  longWindowBurnRate: number;
  threshold: number;
}

export interface SloBurnRateEvaluation {
  serviceName: string;
  sloTarget: number;
  errorBudget: number;
  highestSeverity: AlertSeverity;
  windows: WindowBurnRateResult[];
  rules: RuleEvaluationResult[];
  evaluatedAt: string;
}

export const DEFAULT_MULTI_WINDOW_RULES: readonly MultiWindowAlertRule[] = [
  {
    name: 'critical-fast-burn',
    severity: 'page',
    shortWindowMinutes: 5,
    longWindowMinutes: 60,
    burnRateThreshold: 14.4,
  },
  {
    name: 'high-medium-burn',
    severity: 'page',
    shortWindowMinutes: 30,
    longWindowMinutes: 360,
    burnRateThreshold: 6,
  },
  {
    name: 'elevated-slow-burn',
    severity: 'ticket',
    shortWindowMinutes: 120,
    longWindowMinutes: 1440,
    burnRateThreshold: 3,
  },
  {
    name: 'low-chronic-burn',
    severity: 'ticket',
    shortWindowMinutes: 360,
    longWindowMinutes: 4320,
    burnRateThreshold: 1,
  },
] as const;

export class MultiWindowSloBurnRateCalculator {
  evaluate(
    definition: SloDefinition,
    samples: SloWindowSample[],
    evaluatedAt: Date = new Date(),
  ): SloBurnRateEvaluation {
    if (!definition.serviceName?.trim()) {
      throw new Error('serviceName is required');
    }
    if (definition.sloTarget <= 0 || definition.sloTarget >= 1) {
      throw new Error('sloTarget must be between 0 and 1 (exclusive)');
    }

    const errorBudget = 1 - definition.sloTarget;
    const windowMap = new Map<number, WindowBurnRateResult>();

    for (const sample of samples) {
      if (sample.windowMinutes <= 0) {
        throw new Error('windowMinutes must be positive');
      }
      if (sample.totalRequests < 0 || sample.errorRequests < 0) {
        throw new Error('request counts must be non-negative');
      }
      if (sample.errorRequests > sample.totalRequests) {
        throw new Error('errorRequests cannot exceed totalRequests');
      }

      const errorRate =
        sample.totalRequests === 0
          ? 0
          : sample.errorRequests / sample.totalRequests;
      const burnRate = errorRate / errorBudget;

      windowMap.set(sample.windowMinutes, {
        windowMinutes: sample.windowMinutes,
        totalRequests: sample.totalRequests,
        errorRequests: sample.errorRequests,
        errorRate,
        burnRate,
      });
    }

    const rules = definition.rules ?? [...DEFAULT_MULTI_WINDOW_RULES];
    const ruleResults: RuleEvaluationResult[] = rules.map((rule) => {
      const shortWindow = windowMap.get(rule.shortWindowMinutes);
      const longWindow = windowMap.get(rule.longWindowMinutes);
      const shortBurn = shortWindow?.burnRate ?? 0;
      const longBurn = longWindow?.burnRate ?? 0;
      const triggered =
        shortWindow !== undefined &&
        longWindow !== undefined &&
        shortBurn >= rule.burnRateThreshold &&
        longBurn >= rule.burnRateThreshold;

      return {
        ruleName: rule.name,
        severity: rule.severity,
        triggered,
        shortWindowBurnRate: shortBurn,
        longWindowBurnRate: longBurn,
        threshold: rule.burnRateThreshold,
      };
    });

    let highestSeverity: AlertSeverity = 'none';
    for (const r of ruleResults) {
      if (!r.triggered) continue;
      if (r.severity === 'page') {
        highestSeverity = 'page';
        break;
      }
      if (r.severity === 'ticket') {
        highestSeverity = 'ticket';
      }
    }

    return {
      serviceName: definition.serviceName,
      sloTarget: definition.sloTarget,
      errorBudget,
      highestSeverity,
      windows: Array.from(windowMap.values()).sort(
        (a, b) => a.windowMinutes - b.windowMinutes,
      ),
      rules: ruleResults,
      evaluatedAt: evaluatedAt.toISOString(),
    };
  }
}
