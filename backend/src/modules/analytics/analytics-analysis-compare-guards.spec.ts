jest.mock('../compare/compare.service', () => ({
  CompareService: class CompareService {},
}));

import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ActivityStreamController } from './activity-stream.controller';
import { CodeAnalysisController } from '../code-analysis/code-analysis.controller';
import { CompareController } from '../compare/compare.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

describe('ActivityStream, CodeAnalysis & Compare Controllers Guards (#7995)', () => {
  it('enforces JwtAuthGuard on ActivityStreamController, CodeAnalysisController, and CompareController', () => {
    for (const ctrl of [
      ActivityStreamController,
      CodeAnalysisController,
      CompareController,
    ]) {
      const guards = Reflect.getMetadata(GUARDS_METADATA, ctrl) as unknown[];
      expect(guards).toEqual([JwtAuthGuard]);
    }
  });
});
