import { AcmeClientService } from './acme-client.service';

describe('AcmeClientService (#7977)', () => {
  it('generates high-entropy CSPRNG nonces, challenge tokens, and serial numbers', async () => {
    const svc = new AcmeClientService();
    const order1 = await svc.createOrder(['example.com']);
    const order2 = await svc.createOrder(['example.com']);

    expect(order1.orderId).not.toEqual(order2.orderId);
    expect(order1.challenges[0].token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(order1.challenges[0].token).not.toEqual(order2.challenges[0].token);
    expect(order1.challenges[0].keyAuthorization).toMatch(/^auth_[A-Za-z0-9_-]{43}$/);

    const cert = await svc.finalizeOrderAndIssueCert(
      order1.orderId,
      'example.com',
    );
    expect(cert.serialNumber).toMatch(/^04:[0-9a-f]+:[0-9a-f]{8}$/);
    expect(cert.certPem).toContain('BEGIN CERTIFICATE');
  });
});
