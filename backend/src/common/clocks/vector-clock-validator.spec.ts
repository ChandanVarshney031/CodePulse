import { VectorClockValidator } from './vector-clock-validator';

describe('VectorClockValidator', () => {
  const validator = new VectorClockValidator();

  it('validates causally ready updates and flags missing dependencies', () => {
    expect(validator.compare({ a: 1, b: 0 }, { a: 0, b: 1 })).toBe('concurrent');
    expect(validator.validateIncoming({ a: 1, b: 2 }, { a: 2, b: 2 }, 'a').valid).toBe(true);

    const outOfOrder = validator.validateIncoming({ a: 1, b: 0 }, { a: 3, b: 1 }, 'a');
    expect(outOfOrder.valid).toBe(false);
    expect(outOfOrder.missingDependencies).toHaveLength(2);
    expect(validator.merge({ a: 1, b: 2 }, { a: 3, c: 1 })).toEqual({ a: 3, b: 2, c: 1 });
  });
});
