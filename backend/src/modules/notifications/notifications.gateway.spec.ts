import { GATEWAY_OPTIONS } from '@nestjs/websockets/constants';
import { WS_CORS_OPTIONS } from '../../common/config/ws-cors';
import { CasterStudioGateway } from '../esports/caster-studio.gateway';
import { QuicRelayGateway } from '../networking/quic-relay.gateway';
import { NotificationsGateway } from './notifications.gateway';

describe('Realtime & Notifications WebSocket CORS (#7968)', () => {
  it.each([
    ['CasterStudioGateway', CasterStudioGateway],
    ['QuicRelayGateway', QuicRelayGateway],
    ['NotificationsGateway', NotificationsGateway],
  ])(
    '%s uses restricted WS_CORS_OPTIONS instead of wildcard origin',
    (_name, GatewayClass) => {
      const options = Reflect.getMetadata(GATEWAY_OPTIONS, GatewayClass) as {
        cors?: typeof WS_CORS_OPTIONS;
      };
      expect(options?.cors).toBe(WS_CORS_OPTIONS);
      expect(options?.cors?.origin).not.toBe('*');
    },
  );

  it('rejects untrusted origins and allows configured origins via WS_CORS_OPTIONS', () => {
    const callback = jest.fn();
    WS_CORS_OPTIONS.origin('https://evil.example.com', callback);
    expect(callback).toHaveBeenCalledWith(null, false);

    const allowedCallback = jest.fn();
    WS_CORS_OPTIONS.origin(
      'https://code-pulse-three.vercel.app',
      allowedCallback,
    );
    expect(allowedCallback).toHaveBeenCalledWith(null, true);
  });
});
