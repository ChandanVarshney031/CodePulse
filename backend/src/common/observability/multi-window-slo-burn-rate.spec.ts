import { MultiWindowSloBurnRateCalculator } from './multi-window-slo-burn-rate';

describe('MultiWindowSloBurnRateCalculator', () => {
  const calculator = new MultiWindowSloBurnRateCalculator();

  it('triggers page severity when both short and long windows exceed threshold', () => {
    // SLO 99.9% => errorBudget = 0.001
    // 2% error rate => burnRate = 20 (>= 14.4)
    const evaluation = calculator.evaluate(
      { serviceName: 'api-gateway', sloTarget: 0.999 },
      [
        { windowMinutes: 5, totalRequests: 1000, errorRequests: 20 },
        { windowMinutes: 60, totalRequests: 10000, errorRequests: 200 },
      ],
    );

    expect(evaluation.highestSeverity).toBe('page');
    const fastBurn = evaluation.rules.find(
      (r) => r.ruleName === 'critical-fast-burn',
    );
    expect(fastBurn?.triggered).toBe(true);
    expect(fastBurn?.shortWindowBurnRate).toBeCloseTo(20, 5);
  });

  it('does not trigger when only short window spikes but long window is healthy', () => {
    const evaluation = calculator.evaluate(
      { serviceName: 'api-gateway', sloTarget: 0.999 },
      [
        { windowMinutes: 5, totalRequests: 1000, errorRequests: 20 }, // 20x burn
        { windowMinutes: 60, totalRequests: 10000, errorRequests: 10 }, // 1x burn
      ],
    );

    expect(evaluation.highestSeverity).toBe('none');
  });

  it('triggers ticket severity for slow burn', () => {
    const evaluation = calculator.evaluate(
      { serviceName: 'worker', sloTarget: 0.999 },
      [
        { windowMinutes: 120, totalRequests: 10000, errorRequests: 35 }, // 3.5x burn
        { windowMinutes: 1440, totalRequests: 100000, errorRequests: 320 }, // 3.2x burn
      ],
    );

    expect(evaluation.highestSeverity).toBe('ticket');
  });

  it('validates inputs', () => {
    expect(() =>
      calculator.evaluate({ serviceName: '', sloTarget: 0.999 }, []),
    ).toThrow('serviceName is required');

    expect(() =>
      calculator.evaluate({ serviceName: 'svc', sloTarget: 1 }, []),
    ).toThrow('sloTarget must be between 0 and 1 (exclusive)');

    expect(() =>
      calculator.evaluate({ serviceName: 'svc', sloTarget: 0.999 }, [
        { windowMinutes: 5, totalRequests: 10, errorRequests: 11 },
      ]),
    ).toThrow('errorRequests cannot exceed totalRequests');
  });
});
