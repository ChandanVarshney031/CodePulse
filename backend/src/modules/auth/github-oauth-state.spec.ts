import { UnauthorizedException } from '@nestjs/common';
import { AuthController } from './auth.controller';

describe('AuthController.githubLogin anti-CSRF state verification (#8396)', () => {
  it('rejects invalid OAuth state before calling authenticateWithGitHub', async () => {
    const authService = {
      authenticateWithGitHub: jest.fn(),
    };
    const githubOAuthStateService = {
      extractStateCookie: jest.fn().mockReturnValue('cookie-val'),
      clearStateCookie: jest.fn(),
      verifyAndConsumeState: jest
        .fn()
        .mockRejectedValue(new UnauthorizedException('Missing or mismatched OAuth state')),
    };
    const controller = new AuthController(
      authService as never,
      undefined,
      undefined,
      undefined,
      githubOAuthStateService as never,
      undefined,
    );

    const req = { headers: {}, cookies: {} } as never;
    const res = { clearCookie: jest.fn(), cookie: jest.fn() } as never;

    await expect(
      controller.githubLogin({ code: 'gh-code-123', state: 'bad-state' } as never, req, res),
    ).rejects.toThrow(UnauthorizedException);

    expect(githubOAuthStateService.clearStateCookie).toHaveBeenCalledWith(req, res);
    expect(githubOAuthStateService.verifyAndConsumeState).toHaveBeenCalled();
    expect(authService.authenticateWithGitHub).not.toHaveBeenCalled();
  });

  it('verifies OAuth state before authenticating with GitHub', async () => {
    const callOrder: string[] = [];
    const authService = {
      authenticateWithGitHub: jest.fn().mockImplementation(async () => {
        callOrder.push('authenticateWithGitHub');
        return { access_token: 'tok', user: { id: 'u1' } };
      }),
    };
    const githubOAuthStateService = {
      extractStateCookie: jest.fn().mockReturnValue('cookie-val'),
      clearStateCookie: jest.fn(),
      verifyAndConsumeState: jest.fn().mockImplementation(async () => {
        callOrder.push('verifyAndConsumeState');
      }),
    };
    const controller = new AuthController(
      authService as never,
      undefined,
      undefined,
      undefined,
      githubOAuthStateService as never,
      undefined,
    );

    const req = { headers: {}, cookies: {} } as never;
    const res = { clearCookie: jest.fn(), cookie: jest.fn() } as never;

    const result = await controller.githubLogin(
      { code: 'gh-code-123', state: 'valid-state' } as never,
      req,
      res,
    );

    expect(callOrder).toEqual(['verifyAndConsumeState', 'authenticateWithGitHub']);
    expect(result).toBeDefined();
  });
});
