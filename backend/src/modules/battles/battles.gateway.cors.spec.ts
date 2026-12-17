import { GATEWAY_OPTIONS } from '@nestjs/websockets/constants';
import { WS_CORS_OPTIONS } from '../../common/config/ws-cors';
import { BattlesGateway } from './battles.gateway';

describe('BattlesGateway WebSocket CORS (#7964)', () => {
  it('uses restricted WS_CORS_OPTIONS instead of wildcard origin', () => {
    const options = Reflect.getMetadata(GATEWAY_OPTIONS, BattlesGateway) as {
      cors?: typeof WS_CORS_OPTIONS;
    };
    expect(options?.cors).toBe(WS_CORS_OPTIONS);
    expect(options?.cors?.origin).not.toBe('*');
  });

  it('rejects untrusted third-party origins via WS_CORS_OPTIONS', () => {
    const cb = jest.fn();
    WS_CORS_OPTIONS.origin('https://attacker.example.com', cb);
    expect(cb).toHaveBeenCalledWith(null, false);
  });
});
