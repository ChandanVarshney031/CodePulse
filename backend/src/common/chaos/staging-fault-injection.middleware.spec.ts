import { createStagingFaultInjectionMiddleware } from './staging-fault-injection.middleware';

describe('createStagingFaultInjectionMiddleware', () => {
  it('is a no-op in production even when fault headers are present', async () => {
    const mw = createStagingFaultInjectionMiddleware({
      environment: 'production',
    });
    const next = jest.fn();
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    await mw(
      { headers: { 'x-fault-inject': 'true', 'x-fault-status': '503' } },
      res,
      next,
    );

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  it('injects configured HTTP error status in staging', async () => {
    const mw = createStagingFaultInjectionMiddleware({
      environment: 'staging',
    });
    const next = jest.fn();
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    await mw(
      { headers: { 'x-fault-inject': 'true', 'x-fault-status': '503' } },
      res,
      next,
    );

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({
      error: 'InjectedFault',
      statusCode: 503,
      environment: 'staging',
    });
  });
});
