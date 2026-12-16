import 'reflect-metadata';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ROLES_KEY, RolesGuard, UserRole } from '../../common/guards/roles.guard';
import { ContinuousKeystrokeDynamicsBehavioralController } from './continuous-keystroke-dynamics-behavioral/continuous-keystroke-dynamics-behavioral.controller';
import { DifferentialPrivacyTelemetryAggregatorController } from './differential-privacy-telemetry-aggregator/differential-privacy-telemetry-aggregator.controller';
import { DistributedIpPenaltyBoxController } from './distributed-ip-penalty-box/distributed-ip-penalty-box.controller';
import { HighspeedGitCommitSecretController } from './highspeed-git-commit-secret/highspeed-git-commit-secret.controller';
import { SqlNosqlAstTaintController } from './sql-nosql-ast-taint/sql-nosql-ast-taint.controller';
import { SupplyChainAttackDependencyController } from './supply-chain-attack-dependency/supply-chain-attack-dependency.controller';
import { DeclarativePolicyascodeEngineViaController } from './declarative-policyascode-engine-via/declarative-policyascode-engine-via.controller';
import { ZeroknowledgeProofZksnarksGroth16Controller } from './zeroknowledge-proof-zksnarks-groth16/zeroknowledge-proof-zksnarks-groth16.controller';

describe('Security Threat, Biometrics, Taint & Supply-Chain Controllers Routing & Guards (#8013)', () => {
  it.each([
    [
      ContinuousKeystrokeDynamicsBehavioralController,
      'security/continuous-keystroke-dynamics-behavioral',
    ],
    [
      DifferentialPrivacyTelemetryAggregatorController,
      'security/differential-privacy-telemetry-aggregator',
    ],
    [DistributedIpPenaltyBoxController, 'security/distributed-ip-penalty-box'],
    [HighspeedGitCommitSecretController, 'security/highspeed-git-commit-secret'],
    [SqlNosqlAstTaintController, 'security/sql-nosql-ast-taint'],
    [
      SupplyChainAttackDependencyController,
      'security/supply-chain-attack-dependency',
    ],
    [
      DeclarativePolicyascodeEngineViaController,
      'security/declarative-policyascode-engine-via',
    ],
    [
      ZeroknowledgeProofZksnarksGroth16Controller,
      'security/zeroknowledge-proof-zksnarks-groth16',
    ],
  ])(
    '%p mounts under %s without duplicate api/v1 prefix and enforces ADMIN JwtAuthGuard + RolesGuard',
    (ControllerClass, expectedPath) => {
      const path: unknown = Reflect.getMetadata(PATH_METADATA, ControllerClass);
      expect(path).toBe(expectedPath);
      const guards: unknown = Reflect.getMetadata(
        GUARDS_METADATA,
        ControllerClass,
      );
      expect(guards).toEqual(
        expect.arrayContaining([JwtAuthGuard, RolesGuard]),
      );
      const roles: unknown = Reflect.getMetadata(ROLES_KEY, ControllerClass);
      expect(roles).toEqual(
        expect.arrayContaining([UserRole.ADMIN, UserRole.SUPER_ADMIN]),
      );
    },
  );
});
