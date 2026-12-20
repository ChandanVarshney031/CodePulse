import { createPublicKey, verify } from 'node:crypto';

// ASN.1 SPKI prefix for a raw 32-byte Ed25519 public key
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/**
 * Verifies a Discord HTTP interaction request signature (`X-Signature-Ed25519` + `X-Signature-Timestamp`)
 * using Node's native Ed25519 implementation without third-party dependencies.
 */
export function verifyDiscordSignature(params: {
  publicKeyHex: string;
  signatureHex?: string;
  timestamp?: string;
  rawBody: string | Buffer;
}): boolean {
  const { publicKeyHex, signatureHex, timestamp, rawBody } = params;
  if (!publicKeyHex || !signatureHex || !timestamp) {
    return false;
  }
  if (!/^[0-9a-f]{64}$/i.test(publicKeyHex)) {
    return false;
  }
  if (!/^[0-9a-f]{128}$/i.test(signatureHex)) {
    return false;
  }

  try {
    const rawKeyBytes = Buffer.from(publicKeyHex, 'hex');
    const spkiDer = Buffer.concat([ED25519_SPKI_PREFIX, rawKeyBytes]);
    const keyObject = createPublicKey({
      key: spkiDer,
      format: 'der',
      type: 'spki',
    });

    const bodyBuf = Buffer.isBuffer(rawBody)
      ? rawBody
      : Buffer.from(rawBody, 'utf8');
    const message = Buffer.concat([Buffer.from(timestamp, 'utf8'), bodyBuf]);
    const signature = Buffer.from(signatureHex, 'hex');

    return verify(null, message, keyObject, signature);
  } catch {
    return false;
  }
}
