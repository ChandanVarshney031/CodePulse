jest.mock('./prediction-market.service', () => ({
  PredictionMarketService: class PredictionMarketService {},
}));

import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { EsportsController } from './esports.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  RolesGuard,
  UserRole,
  ROLES_KEY,
} from '../../common/guards/roles.guard';

describe('EsportsController Route Guards (#7990)', () => {
  it('leaves public read routes unguarded and enforces JWT/ADMIN guards on mutations and wallets', () => {
    for (const pubMethod of ['getHighlight', 'getPool'] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(
        EsportsController.prototype,
        pubMethod,
      );
      expect(
        Reflect.getMetadata(GUARDS_METADATA, descriptor?.value as object),
      ).toBeUndefined();
    }

    for (const jwtMethod of [
      'generateHighlight',
      'getWallet',
      'placeWager',
    ] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(
        EsportsController.prototype,
        jwtMethod,
      );
      expect(
        Reflect.getMetadata(GUARDS_METADATA, descriptor?.value as object),
      ).toEqual([JwtAuthGuard]);
    }

    for (const adminMethod of ['createPool', 'resolvePool'] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(
        EsportsController.prototype,
        adminMethod,
      );
      expect(
        Reflect.getMetadata(GUARDS_METADATA, descriptor?.value as object),
      ).toEqual([JwtAuthGuard, RolesGuard]);
      expect(
        Reflect.getMetadata(ROLES_KEY, descriptor?.value as object),
      ).toEqual([UserRole.ADMIN, UserRole.SUPER_ADMIN]);
    }
  });
});
