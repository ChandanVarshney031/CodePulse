import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PreviewOpaDecisionDto, VerifyWebAuthnDto } from './dto/auth.dto';
import { Fido2AttestationService } from './fido2-attestation.service';
import { BruteForceGuard } from './guards/brute-force.guard';
import { PowChallengeGuard } from '../../common/guards/pow-challenge.guard';

describe('AuthController DTO validation', () => {
  let controller: AuthController;
  let fido2Mock: { verifyAttestation: jest.Mock };

  beforeEach(async () => {
    fido2Mock = {
      verifyAttestation: jest
        .fn()
        .mockReturnValue({ deviceType: 'HARDWARE_TOKEN' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: {} },
        { provide: Fido2AttestationService, useValue: fido2Mock },
      ],
    })
      .overrideGuard(PowChallengeGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(BruteForceGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('rejects invalid VerifyWebAuthnDto and PreviewOpaDecisionDto payloads', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    await expect(
      pipe.transform(
        { origin: '', rpId: 'example.com', unexpected: true },
        { type: 'body', metatype: VerifyWebAuthnDto },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          user: { id: 'u1', roles: ['ADMIN'], tenantId: 't1' },
          action: 'read',
          resource: {
            type: 'battle',
            tenantId: 't1',
            battleState: 'invalid_state',
          },
          context: { clientIp: '127.0.0.1' },
        },
        { type: 'body', metatype: PreviewOpaDecisionDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('accepts valid WebAuthn and OPA preview DTOs', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    const webAuthnDto = (await pipe.transform(
      {
        origin: 'https://codepulse.dev',
        rpId: 'codepulse.dev',
        clientDataJSON: 'eyJvcmlnaW4iOiJodHRwczovL2NvZGVwdWxzZS5kZXYifQ==',
        authenticatorData: 'dGVzdA==',
      },
      { type: 'body', metatype: VerifyWebAuthnDto },
    )) as VerifyWebAuthnDto;

    expect(controller.verifyWebAuthnAttestation(webAuthnDto)).toEqual({
      deviceType: 'HARDWARE_TOKEN',
    });

    const opaDto = (await pipe.transform(
      {
        user: { id: 'u1', roles: ['ADMIN'], tenantId: 't1' },
        action: 'battle:read',
        resource: { type: 'battle', tenantId: 't1', battleState: 'waiting' },
        context: { clientIp: '127.0.0.1' },
      },
      { type: 'body', metatype: PreviewOpaDecisionDto },
    )) as PreviewOpaDecisionDto;

    const result = controller.previewOpaDecision(opaDto);
    expect(typeof result.allow).toBe('boolean');
  });
});
