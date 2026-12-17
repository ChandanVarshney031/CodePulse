import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import request from 'supertest';
import { CookieCsrfGuard } from '../../common/guards/cookie-csrf.guard';
import { CsrfMiddleware } from '../../common/middleware/csrf.middleware';
import {
  DEFAULT_CSRF_SECRET,
  generateCsrfToken,
} from '../../common/security/csrf.util';
import {
  ACCESS_TOKEN_COOKIE,
  ACCESS_TOKEN_HOST_COOKIE,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_HOST_COOKIE,
  extractAuthCookie,
  setAuthCookies,
} from './auth-cookies.util';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { BruteForceGuard } from './guards/brute-force.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { JwtStrategy } from './strategies/jwt.strategy';
import { TokenBlacklistService } from './token-blacklist.service';
import { PowChallengeGuard } from '../../common/guards/pow-challenge.guard';

describe('Auth httpOnly Cookies, CSRF Protection & Migration (#7828)', () => {
  describe('Cookie Attributes & Extractors', () => {
    it('sets httpOnly, SameSite=Lax, Path=/ cookies and enables Secure + __Host- prefix over HTTPS', () => {
      const cookies = new Map<string, { value: string; options: any }>();
      const res = {
        cookie: jest.fn((name: string, value: string, options: any) => {
          cookies.set(name, { value, options });
        }),
      };

      // Local HTTP dev request
      setAuthCookies(
        { secure: false, headers: {} } as unknown as Request,
        res as any,
        { accessToken: 'acc-1', refreshToken: 'ref-1', expiresIn: 900 },
      );

      expect(cookies.get(ACCESS_TOKEN_COOKIE)).toEqual({
        value: 'acc-1',
        options: expect.objectContaining({
          httpOnly: true,
          secure: false,
          sameSite: 'lax',
          path: '/',
          maxAge: 900_000,
        }),
      });
      expect(cookies.get(REFRESH_TOKEN_COOKIE)?.options).toMatchObject({
        httpOnly: true,
        secure: false,
        sameSite: 'lax',
        path: '/',
      });
      expect(cookies.has(ACCESS_TOKEN_HOST_COOKIE)).toBe(false);

      // HTTPS production request
      cookies.clear();
      setAuthCookies(
        {
          secure: true,
          headers: { 'x-forwarded-proto': 'https' },
        } as unknown as Request,
        res as any,
        { accessToken: 'acc-2', refreshToken: 'ref-2', expiresIn: 900 },
      );

      expect(cookies.get(ACCESS_TOKEN_HOST_COOKIE)?.options).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
      });
      expect(cookies.get(REFRESH_TOKEN_HOST_COOKIE)?.options).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
      });
    });

    it('extracts JWT from httpOnly access_token cookie in JwtStrategy and falls back to Bearer header', () => {
      const config = {
        get: jest.fn((key: string) =>
          key === 'JWT_SECRET' ? 'jwt-test-secret' : undefined,
        ),
      } as unknown as ConfigService;

      const strategy = new JwtStrategy(config);
      const extractor = (strategy as any)._jwtFromRequest;

      expect(
        extractor({
          headers: { cookie: `${ACCESS_TOKEN_COOKIE}=cookie-jwt-123` },
        } as unknown as Request),
      ).toBe('cookie-jwt-123');

      expect(
        extractor({
          headers: {
            cookie: `${ACCESS_TOKEN_HOST_COOKIE}=host-jwt-456; ${ACCESS_TOKEN_COOKIE}=cookie-jwt-123`,
          },
        } as unknown as Request),
      ).toBe('host-jwt-456');

      // Migration path: existing Bearer header still extracted when no cookie is present
      expect(
        extractor({
          headers: { authorization: 'Bearer legacy-bearer-789' },
        } as unknown as Request),
      ).toBe('legacy-bearer-789');
    });

    it('checks token blacklist for httpOnly cookie access tokens in JwtAuthGuard', async () => {
      const blacklist = {
        isTokenBlacklisted: jest.fn().mockResolvedValue(true),
      } as unknown as TokenBlacklistService;
      const guard = new JwtAuthGuard(blacklist);

      const ctx = {
        switchToHttp: () => ({
          getRequest: () => ({
            headers: { cookie: `${ACCESS_TOKEN_COOKIE}=revoked-cookie-jwt` },
          }),
        }),
      } as any;

      await expect(guard.canActivate(ctx)).rejects.toThrow(
        'Token has been revoked',
      );
      expect(blacklist.isTokenBlacklisted).toHaveBeenCalledWith(
        'revoked-cookie-jwt',
      );
    });
  });

  describe('End-to-End Login, Refresh, Logout & Cross-Site CSRF Rejection', () => {
    let app: INestApplication;
    let authServiceMock: {
      authenticateWithPassword: jest.Mock;
      refreshAccessToken: jest.Mock;
      logout: jest.Mock;
      register: jest.Mock;
    };

    beforeEach(async () => {
      authServiceMock = {
        authenticateWithPassword: jest.fn().mockResolvedValue({
          accessToken: 'jwt-access-1',
          refreshToken: 'rt-refresh-1',
          expiresIn: 900,
          user: {
            id: 'user-1',
            username: 'alice',
            name: 'Alice',
            email: 'alice@example.com',
          },
        }),
        refreshAccessToken: jest.fn().mockResolvedValue({
          accessToken: 'jwt-access-2',
          refreshToken: 'rt-refresh-2',
          expiresIn: 900,
          user: {
            id: 'user-1',
            username: 'alice',
            name: 'Alice',
            email: 'alice@example.com',
          },
        }),
        logout: jest.fn().mockResolvedValue({ message: 'Successfully logged out' }),
        register: jest.fn(),
      };

      const moduleRef = await Test.createTestingModule({
        imports: [ConfigModule.forRoot({ isGlobal: true })],
        controllers: [AuthController],
        providers: [
          { provide: AuthService, useValue: authServiceMock },
          { provide: APP_GUARD, useClass: CookieCsrfGuard },
        ],
      })
        .overrideGuard(PowChallengeGuard)
        .useValue({ canActivate: () => true })
        .overrideGuard(BruteForceGuard)
        .useValue({ canActivate: () => true })
        .overrideGuard(ThrottlerGuard)
        .useValue({ canActivate: () => true })
        .overrideGuard(JwtAuthGuard)
        .useValue({
          canActivate: (ctx: any) => {
            const req = ctx.switchToHttp().getRequest();
            const hasCookie = Boolean(extractAuthCookie(req, 'access'));
            const hasBearer = Boolean(
              req.headers?.authorization?.startsWith('Bearer '),
            );
            if (!hasCookie && !hasBearer) return false;
            req.user = { id: 'user-1', username: 'alice' };
            return true;
          },
        })
        .compile();

      app = moduleRef.createNestApplication();
      const csrfMiddleware = new CsrfMiddleware();
      app.use((req: any, res: any, next: any) =>
        csrfMiddleware.use(req, res, next),
      );
      app.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          transform: true,
          forbidNonWhitelisted: true,
        }),
      );
      await app.init();
    });

    afterEach(async () => {
      if (app) {
        await app.close();
      }
    });

    it('completes login -> refresh -> logout via httpOnly cookies without exposing tokens to JS', async () => {
      const server = app.getHttpServer();

      // 1. Bootstrap CSRF token
      const csrfRes = await request(server).get('/auth/csrf-token').expect(200);
      const csrfToken = csrfRes.body.csrfToken;
      expect(csrfToken).toBeDefined();

      // 2. Login: sets httpOnly cookies, omits raw tokens from JSON body
      const loginRes = await request(server)
        .post('/auth/login')
        .set('Cookie', [`csrf-token=${csrfToken}`])
        .set('x-csrf-token', csrfToken)
        .send({ email: 'alice@example.com', password: 'password123' })
        .expect(200);

      expect(loginRes.body.accessToken).toBeUndefined();
      expect(loginRes.body.refreshToken).toBeUndefined();
      expect(loginRes.body.authenticated).toBe(true);
      expect(loginRes.body.user.username).toBe('alice');

      const setCookies = loginRes.headers['set-cookie'] as unknown as string[];
      const accessCookie = setCookies.find((c) => c.startsWith('access_token='));
      const refreshCookie = setCookies.find((c) =>
        c.startsWith('refresh_token='),
      );
      expect(accessCookie).toContain('HttpOnly');
      expect(accessCookie).toContain('SameSite=Lax');
      expect(refreshCookie).toContain('HttpOnly');
      expect(refreshCookie).toContain('SameSite=Lax');

      // 3. Refresh using httpOnly refresh_token cookie + CSRF header
      const refreshPair = refreshCookie!.split(';')[0];
      const refreshRes = await request(server)
        .post('/auth/refresh')
        .set('Cookie', [`csrf-token=${csrfToken}`, refreshPair])
        .set('x-csrf-token', csrfToken)
        .send({})
        .expect(200);

      expect(authServiceMock.refreshAccessToken).toHaveBeenCalledWith(
        'rt-refresh-1',
        undefined,
      );
      expect(refreshRes.body.accessToken).toBeUndefined();
      expect(refreshRes.body.refreshToken).toBeUndefined();
      expect(refreshRes.body.authenticated).toBe(true);

      const rotatedCookies = refreshRes.headers['set-cookie'] as unknown as string[];
      const rotatedAccess = rotatedCookies.find((c) =>
        c.startsWith('access_token='),
      );
      const rotatedRefresh = rotatedCookies.find((c) =>
        c.startsWith('refresh_token='),
      );
      expect(rotatedAccess).toContain('jwt-access-2');
      expect(rotatedRefresh).toContain('rt-refresh-2');

      // 4. Logout revokes cookie tokens and clears cookies
      const logoutRes = await request(server)
        .post('/auth/logout')
        .set('Cookie', [
          `csrf-token=${csrfToken}`,
          rotatedAccess!.split(';')[0],
          rotatedRefresh!.split(';')[0],
        ])
        .set('x-csrf-token', csrfToken)
        .send({})
        .expect(200);

      expect(authServiceMock.logout).toHaveBeenCalledWith(
        'rt-refresh-2',
        'jwt-access-2',
      );
      expect(logoutRes.body).toEqual({ message: 'Successfully logged out' });

      const clearedCookies = logoutRes.headers['set-cookie'] as unknown as string[];
      expect(
        clearedCookies.some(
          (c) => c.startsWith('access_token=;') && c.includes('Expires='),
        ),
      ).toBe(true);
      expect(
        clearedCookies.some(
          (c) => c.startsWith('refresh_token=;') && c.includes('Expires='),
        ),
      ).toBe(true);
    });

    it('rejects cross-site state-changing requests and missing/mismatched CSRF tokens', async () => {
      const server = app.getHttpServer();
      const validCsrf = generateCsrfToken(DEFAULT_CSRF_SECRET).token;

      // 1. Cross-site Origin is rejected with 403 even with matching CSRF tokens
      const crossSiteRes = await request(server)
        .post('/auth/refresh')
        .set('Origin', 'https://evil-attacker.example')
        .set('Cookie', [
          `csrf-token=${validCsrf}`,
          'refresh_token=rt-refresh-1',
        ])
        .set('x-csrf-token', validCsrf)
        .send({})
        .expect(403);

      expect(crossSiteRes.body.message).toContain(
        'Cross-origin request rejected',
      );
      expect(authServiceMock.refreshAccessToken).not.toHaveBeenCalled();

      // 2. Cookie-authenticated state-changing request without x-csrf-token header is rejected
      await request(server)
        .post('/auth/logout')
        .set('Cookie', [`csrf-token=${validCsrf}`, 'access_token=jwt-access-1'])
        .send({})
        .expect(403);
      expect(authServiceMock.logout).not.toHaveBeenCalled();

      // 3. Mismatched CSRF token is rejected
      const otherCsrf = generateCsrfToken(DEFAULT_CSRF_SECRET).token;
      await request(server)
        .post('/auth/logout')
        .set('Cookie', [`csrf-token=${validCsrf}`, 'access_token=jwt-access-1'])
        .set('x-csrf-token', otherCsrf)
        .send({})
        .expect(403);
      expect(authServiceMock.logout).not.toHaveBeenCalled();
    });

    it('supports legacy Bearer session migration to httpOnly cookie via POST /auth/session/migrate', async () => {
      const server = app.getHttpServer();
      const validCsrf = generateCsrfToken(DEFAULT_CSRF_SECRET).token;

      const res = await request(server)
        .post('/auth/session/migrate')
        .set('Authorization', 'Bearer legacy-jwt-token')
        .set('Cookie', [`csrf-token=${validCsrf}`])
        .set('x-csrf-token', validCsrf)
        .send({})
        .expect(200);

      expect(res.body).toEqual({
        migrated: true,
        user: { id: 'user-1', username: 'alice' },
      });
      const setCookies = res.headers['set-cookie'] as unknown as string[];
      const migratedAccess = setCookies.find((c) =>
        c.startsWith('access_token=legacy-jwt-token'),
      );
      expect(migratedAccess).toContain('HttpOnly');
    });
  });
});
