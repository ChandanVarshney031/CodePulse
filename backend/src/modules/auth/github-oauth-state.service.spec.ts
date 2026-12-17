import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import {
  GITHUB_OAUTH_STATE_COOKIE,
  GITHUB_OAUTH_STATE_HOST_COOKIE,
  GithubOAuthStateService,
} from './github-oauth-state.service';
import { RedisService } from '../../common/redis/redis.service';

function createConfig(overrides: Record<string, string | undefined> = {}) {
  const map: Record<string, string | undefined> = {
    GITHUB_OAUTH_STATE_SECRET: 'test-github-oauth-state-secret',
    GITHUB_CLIENT_ID: 'gh-client-123',
    NODE_ENV: 'test',
    ...overrides,
  };
  return {
    get: jest.fn((key: string) => map[key]),
  } as unknown as ConfigService;
}

function createMockRes() {
  const cookies = new Map<string, { value: string; options: any }>();
  const cleared: Array<{ name: string; options: any }> = [];
  const res = {
    cookie: jest.fn((name: string, value: string, options: any) => {
      cookies.set(name, { value, options });
    }),
    clearCookie: jest.fn((name: string, options: any) => {
      cookies.delete(name);
      cleared.push({ name, options });
    }),
    redirect: jest.fn(),
  };
  return { res: res as unknown as Response, raw: res, cookies, cleared };
}

describe('GithubOAuthStateService & AuthController GitHub OAuth State (#7829)', () => {
  describe('GithubOAuthStateService', () => {
    it('generates a unique random state per login attempt and accepts valid matching state once', async () => {
      const service = new GithubOAuthStateService(createConfig());

      const first = await service.issueState({ now: 1_000_000, ttlMs: 300_000 });
      const second = await service.issueState({ now: 1_000_000, ttlMs: 300_000 });

      expect(first.state).not.toBe(second.state);
      expect(first.state.length).toBeGreaterThanOrEqual(32);

      const url = service.buildAuthorizeUrl('gh-client-123', first.state);
      expect(url).toContain('https://github.com/login/oauth/authorize?');
      expect(url).toContain('client_id=gh-client-123');
      expect(url).toContain(`state=${encodeURIComponent(first.state)}`);

      // Valid state + matching cookie succeeds
      await expect(
        service.verifyAndConsumeState({
          state: first.state,
          cookieValue: first.cookieValue,
          now: 1_100_000,
        }),
      ).resolves.toEqual({ valid: true });

      // Reusing the same state + cookie must fail (single-use)
      await expect(
        service.verifyAndConsumeState({
          state: first.state,
          cookieValue: first.cookieValue,
          now: 1_100_001,
        }),
      ).rejects.toThrow(
        new UnauthorizedException(
          'GitHub OAuth state has already been used or is invalid.',
        ),
      );
    });

    it('rejects missing state parameter and missing state cookie', async () => {
      const service = new GithubOAuthStateService(createConfig());
      const issued = await service.issueState({ now: 1_000_000, ttlMs: 300_000 });

      await expect(
        service.verifyAndConsumeState({
          state: '',
          cookieValue: issued.cookieValue,
          now: 1_001_000,
        }),
      ).rejects.toThrow(
        new UnauthorizedException('Missing GitHub OAuth state parameter.'),
      );

      await expect(
        service.verifyAndConsumeState({
          state: undefined,
          cookieValue: issued.cookieValue,
          now: 1_001_000,
        }),
      ).rejects.toThrow(UnauthorizedException);

      await expect(
        service.verifyAndConsumeState({
          state: issued.state,
          cookieValue: undefined,
          now: 1_001_000,
        }),
      ).rejects.toThrow(
        new UnauthorizedException(
          'Missing GitHub OAuth state cookie. Please restart sign-in.',
        ),
      );
    });

    it('rejects mismatched states and tampered cookie signatures without consuming legitimate state', async () => {
      const service = new GithubOAuthStateService(createConfig());
      const userA = await service.issueState({ now: 1_000_000, ttlMs: 300_000 });
      const userB = await service.issueState({ now: 1_000_000, ttlMs: 300_000 });

      // Cross-session mismatch (login CSRF attempt)
      await expect(
        service.verifyAndConsumeState({
          state: userB.state,
          cookieValue: userA.cookieValue,
          now: 1_010_000,
        }),
      ).rejects.toThrow(
        new UnauthorizedException(
          'GitHub OAuth state mismatch. Possible login CSRF detected.',
        ),
      );

      // Tampered cookie signature
      const [payload, sig] = userA.cookieValue.split('.');
      const tamperedCookie = `${payload}.${sig.slice(0, -2)}aa`;
      await expect(
        service.verifyAndConsumeState({
          state: userA.state,
          cookieValue: tamperedCookie,
          now: 1_010_000,
        }),
      ).rejects.toThrow(
        new UnauthorizedException(
          'Invalid GitHub OAuth state cookie signature.',
        ),
      );

      // Legitimate userA state was not consumed by attacker probes and still succeeds once
      await expect(
        service.verifyAndConsumeState({
          state: userA.state,
          cookieValue: userA.cookieValue,
          now: 1_010_000,
        }),
      ).resolves.toEqual({ valid: true });
    });

    it('rejects expired states and purges expired in-memory entries', async () => {
      const service = new GithubOAuthStateService(createConfig());
      const issued = await service.issueState({ now: 1_000_000, ttlMs: 60_000 });

      await expect(
        service.verifyAndConsumeState({
          state: issued.state,
          cookieValue: issued.cookieValue,
          now: 1_060_001,
        }),
      ).rejects.toThrow(
        new UnauthorizedException(
          'GitHub OAuth state has expired. Please restart sign-in.',
        ),
      );

      const issued2 = await service.issueState({ now: 2_000_000, ttlMs: 10_000 });
      expect(issued2.state).toBeDefined();
      expect(service.purgeExpiredStates(2_020_000)).toBe(1);
    });

    it('supports Redis-backed single-use state enforcement across instances', async () => {
      const store = new Map<string, string>();
      const redisMock = {
        set: jest.fn(async (k: string, v: string) => {
          store.set(k, v);
        }),
        get: jest.fn(async (k: string) => store.get(k) ?? null),
        del: jest.fn(async (k: string) => (store.delete(k) ? 1 : 0)),
      };

      const issuer = new GithubOAuthStateService(
        createConfig(),
        redisMock as unknown as RedisService,
      );
      const verifier = new GithubOAuthStateService(
        createConfig(),
        redisMock as unknown as RedisService,
      );

      const issued = await issuer.issueState({ now: 1_000_000, ttlMs: 300_000 });
      expect(redisMock.set).toHaveBeenCalledTimes(1);

      await expect(
        verifier.verifyAndConsumeState({
          state: issued.state,
          cookieValue: issued.cookieValue,
          now: 1_010_000,
        }),
      ).resolves.toEqual({ valid: true });

      // Second verification in any instance is rejected
      await expect(
        verifier.verifyAndConsumeState({
          state: issued.state,
          cookieValue: issued.cookieValue,
          now: 1_010_001,
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('AuthController GitHub OAuth endpoints', () => {
    let authService: { authenticateWithGitHub: jest.Mock };
    let stateService: GithubOAuthStateService;
    let controller: AuthController;

    beforeEach(() => {
      authService = {
        authenticateWithGitHub: jest.fn().mockResolvedValue({
          accessToken: 'jwt-access',
          refreshToken: 'rt-1',
          expiresIn: 900,
          user: { id: 'u1', username: 'octocat', name: 'Octo', email: null },
        }),
      };
      const cfg = createConfig();
      stateService = new GithubOAuthStateService(cfg);
      controller = new AuthController(
        authService as unknown as AuthService,
        undefined,
        undefined,
        undefined,
        stateService,
        cfg,
      );
    });

    it('issues state bound to HttpOnly SameSite=Lax cookie on GET /auth/github and exchanges valid callback', async () => {
      const initReq = { secure: false, headers: {} } as unknown as Request;
      const initRes = createMockRes();

      const init = await controller.getGithubAuthorizeUrl(initReq, initRes.res);
      expect(init.authorizeUrl).toContain('state=' + encodeURIComponent(init.state));
      expect(init.expiresIn).toBe(300);

      const cookieEntry = initRes.cookies.get(GITHUB_OAUTH_STATE_COOKIE);
      expect(cookieEntry).toBeDefined();
      expect(cookieEntry?.options).toMatchObject({
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
      });

      // Simulate browser callback with matching cookie and state
      const cbReq = {
        headers: {
          cookie: `${GITHUB_OAUTH_STATE_COOKIE}=${encodeURIComponent(cookieEntry!.value)}`,
        },
      } as unknown as Request;
      const cbRes = createMockRes();

      const authRes = await controller.githubCallback(
        'gh-code-123',
        init.state,
        undefined,
        cbReq,
        cbRes.res,
      );

      expect(authRes.accessToken).toBe('jwt-access');
      expect(authService.authenticateWithGitHub).toHaveBeenCalledWith('gh-code-123');
      expect(cbRes.cleared.map((c) => c.name)).toContain(GITHUB_OAUTH_STATE_COOKIE);

      // Replaying the same callback request must fail before calling authenticateWithGitHub again
      await expect(
        controller.githubCallback('gh-code-123', init.state, undefined, cbReq, cbRes.res),
      ).rejects.toThrow(UnauthorizedException);
      expect(authService.authenticateWithGitHub).toHaveBeenCalledTimes(1);
    });

    it('supports POST /auth/github with state + cookie and rejects missing/mismatched state before code exchange', async () => {
      const initReq = {
        secure: true,
        headers: { 'x-forwarded-proto': 'https' },
      } as unknown as Request;
      const initRes = createMockRes();

      const { state } = await controller.getGithubAuthorizeUrl(initReq, initRes.res);
      const hostCookie = initRes.cookies.get(GITHUB_OAUTH_STATE_HOST_COOKIE);
      expect(hostCookie).toBeDefined();
      expect(hostCookie?.options.secure).toBe(true);

      // Mismatched state is rejected before calling authenticateWithGitHub
      const badReq = {
        cookies: { [GITHUB_OAUTH_STATE_HOST_COOKIE]: hostCookie!.value },
      } as unknown as Request;
      const badRes = createMockRes();

      await expect(
        controller.githubLogin(
          { code: 'gh-code-999', state: 'wrong-state' },
          badReq,
          badRes.res,
        ),
      ).rejects.toThrow(UnauthorizedException);
      expect(authService.authenticateWithGitHub).not.toHaveBeenCalled();

      // Valid state succeeds on POST /auth/github (and notice wrong attempt did not consume valid state if re-bound)
      const goodRes = createMockRes();
      const loginResult = await controller.githubLogin(
        { code: 'gh-code-999', state },
        badReq,
        goodRes.res,
      );
      expect(loginResult.accessToken).toBe('jwt-access');
      expect(authService.authenticateWithGitHub).toHaveBeenCalledWith('gh-code-999');
    });

    it('redirects browser on GET /auth/github/login with state parameter and cookie', async () => {
      const req = { secure: false, headers: {} } as unknown as Request;
      const res = createMockRes();

      await controller.redirectGithubLogin(req, res.res);
      expect(res.cookies.has(GITHUB_OAUTH_STATE_COOKIE)).toBe(true);
      expect(res.raw.redirect).toHaveBeenCalledWith(
        302,
        expect.stringContaining('https://github.com/login/oauth/authorize?'),
      );
    });
  });
});
