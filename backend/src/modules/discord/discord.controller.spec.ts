import type { Request, Response } from 'express';
import { DiscordController } from './discord.controller';
import type { DiscordOAuthService } from './discord-oauth.service';

describe('DiscordController', () => {
  it('routes status, oauth url, callback, revoke, and public lookup correctly', async () => {
    const service = {
      getLinkStatus: jest.fn().mockResolvedValue({
        linked: true,
        discordUserId: '123456789012345678',
        discordUsername: 'octodev',
      }),
      issueState: jest.fn().mockResolvedValue({
        state: 'state-123',
        cookieValue: 'cookie-val',
        expiresAt: Date.now() + 60_000,
        ttlMs: 300_000,
      }),
      attachStateCookie: jest.fn(),
      buildAuthorizeUrl: jest
        .fn()
        .mockReturnValue('https://discord.com/oauth2/authorize?state=state-123'),
      resolveFrontendUrl: jest.fn().mockReturnValue('https://codepulse.test'),
      clearStateCookie: jest.fn(),
      completeOAuthCallback: jest.fn().mockResolvedValue({
        linked: true,
        discordUserId: '123456789012345678',
        discordUsername: 'octodev',
      }),
      revokeLink: jest.fn().mockResolvedValue({ linked: false, revoked: true }),
      lookupByDiscordUserId: jest.fn().mockResolvedValue({
        linked: true,
        discordUserId: '123456789012345678',
        user: { username: 'octocat', rating: { level: 28, xp: 18450, rank: 4 } },
      }),
    } as unknown as DiscordOAuthService;

    const controller = new DiscordController(service);
    const req = { user: { id: 'user-1' } } as Request & { user: { id: string } };
    const res = { redirect: jest.fn() } as unknown as Response;

    const status = await controller.getStatus(req);
    expect(status.linked).toBe(true);

    const urlRes = await controller.getOAuthUrl(req, res);
    expect(urlRes).toEqual({
      authorizeUrl: 'https://discord.com/oauth2/authorize?state=state-123',
      state: 'state-123',
      expiresIn: 300,
    });
    expect(service.attachStateCookie).toHaveBeenCalled();

    await controller.handleOAuthRedirectCallback(
      'code-1',
      'state-123',
      undefined,
      req,
      res,
    );
    expect(res.redirect).toHaveBeenCalledWith(
      302,
      'https://codepulse.test/settings?tab=integrations&discord=linked',
    );

    const postCallback = await controller.completeOAuthPost(
      { code: 'code-1', state: 'state-123' },
      req,
      res,
    );
    expect(postCallback.discordUsername).toBe('octodev');

    const revoked = await controller.revokeLink(req);
    expect(revoked).toEqual({ linked: false, revoked: true });

    const lookup = await controller.lookupDiscordUser('123456789012345678');
    expect(lookup.linked).toBe(true);
  });
});
