import {
  BadRequestException,
  ExecutionContext,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Test, TestingModule } from '@nestjs/testing';
import * as crypto from 'crypto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import {
  GithubWebhookPayloadDto,
  ReplayWebhooksDto,
} from './dto/github-webhook.dto';
import { GithubWebhookController } from './github.webhook.controller';
import { GithubWebhookService } from './github.webhook.service';
import { GithubWebhookGuard } from './guards/github-webhook.guard';

describe('GithubWebhookController', () => {
  let controller: GithubWebhookController;
  let webhookServiceMock: {
    isDeliveryProcessed: jest.Mock;
    recordDelivery: jest.Mock;
  };

  beforeEach(async () => {
    webhookServiceMock = {
      isDeliveryProcessed: jest.fn().mockReturnValue(false),
      recordDelivery: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [GithubWebhookController],
      providers: [
        { provide: GithubWebhookService, useValue: webhookServiceMock },
      ],
    }).compile();

    controller = module.get<GithubWebhookController>(GithubWebhookController);
  });

  it('uses normalized github/webhooks prefix without duplicate api/v1', () => {
    const path = Reflect.getMetadata(
      PATH_METADATA,
      GithubWebhookController,
    ) as string;
    expect(path).toBe('github/webhooks');
  });

  it('attaches GithubWebhookGuard to handleWebhook and admin guards to bridge routes', () => {
    const webhookDesc = Object.getOwnPropertyDescriptor(
      GithubWebhookController.prototype,
      'handleWebhook',
    );
    const webhookGuards = Reflect.getMetadata(
      GUARDS_METADATA,
      webhookDesc?.value as object,
    ) as unknown[];
    expect(webhookGuards).toContain(GithubWebhookGuard);

    for (const method of [
      'getBridgeMetrics',
      'replayFailedWebhooks',
    ] as const) {
      const desc = Object.getOwnPropertyDescriptor(
        GithubWebhookController.prototype,
        method,
      );
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        desc?.value as object,
      ) as unknown[];
      expect(guards).toEqual([JwtAuthGuard, RolesGuard]);
    }
  });

  it('GithubWebhookGuard enforces valid X-Hub-Signature-256 HMAC', () => {
    const guard = new GithubWebhookGuard();
    const payload = { zen: 'Keep it logically awesome.' };
    const secret = 'codepulse-webhook-secret';
    const sig = `sha256=${crypto
      .createHmac('sha256', secret)
      .update(JSON.stringify(payload))
      .digest('hex')}`;

    const makeCtx = (headers: Record<string, string>) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({ headers, body: payload }),
        }),
      }) as unknown as ExecutionContext;

    expect(guard.canActivate(makeCtx({ 'x-hub-signature-256': sig }))).toBe(
      true,
    );
    expect(() =>
      guard.canActivate(makeCtx({ 'x-hub-signature-256': 'sha256=deadbeef' })),
    ).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(makeCtx({}))).toThrow(UnauthorizedException);
  });

  it('validates GithubWebhookPayloadDto and ReplayWebhooksDto', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
    });
    const dto = (await pipe.transform(
      { zen: 'pong', unknownWebhookField: true },
      { type: 'body', metatype: GithubWebhookPayloadDto },
    )) as GithubWebhookPayloadDto;
    expect(dto.zen).toBe('pong');

    const replayPipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    await expect(
      replayPipe.transform(
        { limit: 9999 },
        { type: 'body', metatype: ReplayWebhooksDto },
      ),
    ).rejects.toThrow(BadRequestException);

    const payload = { zen: 'ok' };
    const sig = `sha256=${crypto
      .createHmac('sha256', 'codepulse-webhook-secret')
      .update(JSON.stringify(payload))
      .digest('hex')}`;
    await expect(
      controller.handleWebhook(sig, 'ping', 'deliv-1', payload),
    ).resolves.toEqual({ status: 'pong', zen: 'ok' });
  });
});
