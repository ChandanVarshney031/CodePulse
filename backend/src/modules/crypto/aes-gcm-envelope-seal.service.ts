import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * AES-256-GCM Envelope Encryption Sealer [CRYPTO-GUARD-02]
 * Generates a unique per-record data encryption key (DEK), seals the payload
 * with authenticated encryption, and wraps the DEK under the master KEK.
 */

export interface SealedEnvelope {
  wrappedDekHex: string;
  dekIvHex: string;
  dekTagHex: string;
  ciphertextHex: string;
  payloadIvHex: string;
  payloadTagHex: string;
}

export class AesGcmEnvelopeSealService {
  public seal(plaintext: string, kek: Buffer): SealedEnvelope {
    if (kek.length !== 32) {
      throw new Error('KEK must be 32 bytes for AES-256-GCM');
    }
    const dek = randomBytes(32);
    const payloadIv = randomBytes(12);
    const payloadCipher = createCipheriv('aes-256-gcm', dek, payloadIv);
    const ciphertext = Buffer.concat([payloadCipher.update(plaintext, 'utf8'), payloadCipher.final()]);
    const payloadTag = payloadCipher.getAuthTag();

    const dekIv = randomBytes(12);
    const dekCipher = createCipheriv('aes-256-gcm', kek, dekIv);
    const wrappedDek = Buffer.concat([dekCipher.update(dek), dekCipher.final()]);
    const dekTag = dekCipher.getAuthTag();

    return {
      wrappedDekHex: wrappedDek.toString('hex'),
      dekIvHex: dekIv.toString('hex'),
      dekTagHex: dekTag.toString('hex'),
      ciphertextHex: ciphertext.toString('hex'),
      payloadIvHex: payloadIv.toString('hex'),
      payloadTagHex: payloadTag.toString('hex'),
    };
  }

  public unseal(envelope: SealedEnvelope, kek: Buffer): string {
    const dekDecipher = createDecipheriv('aes-256-gcm', kek, Buffer.from(envelope.dekIvHex, 'hex'));
    dekDecipher.setAuthTag(Buffer.from(envelope.dekTagHex, 'hex'));
    const dek = Buffer.concat([
      dekDecipher.update(Buffer.from(envelope.wrappedDekHex, 'hex')),
      dekDecipher.final(),
    ]);

    const payloadDecipher = createDecipheriv('aes-256-gcm', dek, Buffer.from(envelope.payloadIvHex, 'hex'));
    payloadDecipher.setAuthTag(Buffer.from(envelope.payloadTagHex, 'hex'));
    const plaintext = Buffer.concat([
      payloadDecipher.update(Buffer.from(envelope.ciphertextHex, 'hex')),
      payloadDecipher.final(),
    ]);
    return plaintext.toString('utf8');
  }
}
