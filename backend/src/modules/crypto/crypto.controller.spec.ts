import {
  BadRequestException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CryptoController } from './crypto.controller';
import { VerifyGroth16ZkpDto } from './dto/zkp.dto';
import { PostQuantumService } from './post-quantum.service';
import { ZkSnarkVerifierService } from './zk-snark-verifier.service';
import { ZkpVerifierService } from './zkp-verifier.service';

describe('CryptoController', () => {
  let controller: CryptoController;
  let zkSnarkMock: { verifyProof: jest.Mock };

  beforeEach(async () => {
    zkSnarkMock = {
      verifyProof: jest.fn().mockResolvedValue({ valid: true }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CryptoController],
      providers: [
        {
          provide: ZkpVerifierService,
          useValue: {
            verifyZkpProof: jest.fn(),
            getVerificationKey: jest.fn(),
          },
        },
        { provide: ZkSnarkVerifierService, useValue: zkSnarkMock },
        { provide: PostQuantumService, useValue: {} },
      ],
    }).compile();

    controller = module.get<CryptoController>(CryptoController);
  });

  it('protects verifyGroth16Zkp with JwtAuthGuard', () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      CryptoController.prototype,
      'verifyGroth16Zkp',
    );
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      descriptor?.value as object,
    ) as unknown[];
    expect(guards).toContain(JwtAuthGuard);
  });

  it('binds userId from authenticated request and rejects missing identity', async () => {
    const payload: VerifyGroth16ZkpDto = {
      challengeId: 'ch-1',
      proof: {
        pi_a: ['1', '2'],
        pi_b: [
          ['1', '2'],
          ['3', '4'],
        ],
        pi_c: ['5', '6'],
        protocol: 'groth16',
        curve: 'bn128',
      },
      publicSignals: ['100'],
    };

    await expect(controller.verifyGroth16Zkp(payload)).rejects.toThrow(
      UnauthorizedException,
    );

    await controller.verifyGroth16Zkp(payload, { user: { id: 'user-jwt' } });
    expect(zkSnarkMock.verifyProof).toHaveBeenCalledWith({
      userId: 'user-jwt',
      challengeId: 'ch-1',
      proof: payload.proof,
      publicSignals: ['100'],
    });
  });

  it('rejects invalid Groth16 payloads via ValidationPipe', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    await expect(
      pipe.transform(
        {
          challengeId: 'ch-1',
          proof: {
            pi_a: ['1'],
            pi_b: [['1']],
            pi_c: ['1'],
            protocol: 'plonk',
            curve: 'bls12',
          },
          publicSignals: [],
          extra: 'bad',
        },
        { type: 'body', metatype: VerifyGroth16ZkpDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
