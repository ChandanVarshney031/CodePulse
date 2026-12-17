import { ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { WsException } from '@nestjs/websockets';
import { GATEWAY_OPTIONS } from '@nestjs/websockets/constants';
import * as jwt from 'jsonwebtoken';
import type { Socket } from 'socket.io';
import { WS_CORS_OPTIONS } from '../../common/config/ws-cors';
import { PtyStreamGateway, PtyWsJwtGuard } from './pty-stream.gateway';

describe('PtyStreamGateway (#7967)', () => {
  const secret = 'dev-fallback-secret-codepulse-key-management-32b';

  it('uses WS_CORS_OPTIONS instead of wildcard origin and attaches PtyWsJwtGuard', () => {
    const options = Reflect.getMetadata(GATEWAY_OPTIONS, PtyStreamGateway) as {
      cors?: typeof WS_CORS_OPTIONS;
    };
    expect(options?.cors).toBe(WS_CORS_OPTIONS);

    for (const method of [
      'handleInit',
      'handleInput',
      'handleResize',
    ] as const) {
      const desc = Object.getOwnPropertyDescriptor(
        PtyStreamGateway.prototype,
        method,
      );
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        desc?.value as object,
      ) as unknown[];
      expect(guards).toContain(PtyWsJwtGuard);
    }
  });

  it('disconnects unauthenticated connections and accepts valid JWT connections', () => {
    const gateway = new PtyStreamGateway();
    const badDisconnect = jest.fn();
    const badClient = {
      id: 'sock-1',
      handshake: { auth: {}, headers: {} },
      data: {},
      disconnect: badDisconnect,
    } as unknown as Socket;

    gateway.handleConnection(badClient);
    expect(badDisconnect).toHaveBeenCalledWith(true);

    const token = jwt.sign({ sub: 'user-123', username: 'ada' }, secret);
    const goodDisconnect = jest.fn();
    const goodEmit = jest.fn();
    const goodClient = {
      id: 'sock-2',
      handshake: { auth: { token }, headers: {} },
      data: {},
      disconnect: goodDisconnect,
      emit: goodEmit,
    } as unknown as Socket;

    gateway.handleConnection(goodClient);
    expect(goodDisconnect).not.toHaveBeenCalled();

    gateway.handleInit(goodClient, { userId: 'spoofed-id' });
    const [eventName, readyPayload] = goodEmit.mock.calls[0] as [
      string,
      { sessionId: string; containerId: string },
    ];
    expect(eventName).toBe('pty:ready');
    expect(readyPayload.sessionId).toMatch(/^pty-sess-[0-9a-f-]{36}$/);
    expect(readyPayload.containerId).toMatch(/^ephemeral-box-[0-9a-f]{8}$/);
  });

  it('PtyWsJwtGuard rejects missing/invalid JWTs', () => {
    const guard = new PtyWsJwtGuard();
    const ctx = {
      switchToWs: () => ({
        getClient: () => ({
          handshake: { auth: { token: 'invalid' }, headers: {} },
          data: {},
        }),
      }),
    } as unknown as ExecutionContext;

    expect(() => guard.canActivate(ctx)).toThrow(WsException);
  });
});
