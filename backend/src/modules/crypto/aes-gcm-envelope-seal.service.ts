import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export interface SealedEnvelope {
  keyId: string;
  algorithm: 'aes-256-gcm';
  iv: string;
  authTag: string;
  ciphertext: string;
  wrappedDek: string;
  dekIv: string;
  dekAuthTag: string;
}

export class AesGcmEnvelopeSealService {
  private static readonly ALGORITHM = 'aes-256-gcm' as const;
  private static readonly KEY_BYTES = 32;
  private static readonly IV_BYTES = 12;

  public seal(
    plaintext: string | Buffer,
    kek: Buffer,
    keyId: string,
    aad?: string | Buffer,
  ): SealedEnvelope {
    this.assertValidKek(kek);
    if (!keyId) {
      throw new Error('keyId must not be empty');
    }

    const dek = randomBytes(AesGcmEnvelopeSealService.KEY_BYTES);
    const dataIv = randomBytes(AesGcmEnvelopeSealService.IV_BYTES);
    const dataCipher = createCipheriv(AesGcmEnvelopeSealService.ALGORITHM, dek, dataIv);
    if (aad !== undefined) {
      dataCipher.setAAD(typeof aad === 'string' ? Buffer.from(aad, 'utf8') : aad);
    }
    const payload = typeof plaintext === 'string' ? Buffer.from(plaintext, 'utf8') : plaintext;
    const ciphertext = Buffer.concat([dataCipher.update(payload), dataCipher.final()]);
    const authTag = dataCipher.getAuthTag();

    const dekIv = randomBytes(AesGcmEnvelopeSealService.IV_BYTES);
    const kekCipher = createCipheriv(AesGcmEnvelopeSealService.ALGORITHM, kek, dekIv);
    kekCipher.setAAD(Buffer.from(keyId, 'utf8'));
    const wrappedDek = Buffer.concat([kekCipher.update(dek), kekCipher.final()]);
    const dekAuthTag = kekCipher.getAuthTag();

    dek.fill(0);

    return {
      keyId,
      algorithm: AesGcmEnvelopeSealService.ALGORITHM,
      iv: dataIv.toString('base64'),
      authTag: authTag.toString('base64'),
      ciphertext: ciphertext.toString('base64'),
      wrappedDek: wrappedDek.toString('base64'),
      dekIv: dekIv.toString('base64'),
      dekAuthTag: dekAuthTag.toString('base64'),
    };
  }

  public unseal(envelope: SealedEnvelope, kek: Buffer, aad?: string | Buffer): Buffer {
    this.assertValidKek(kek);
    if (envelope.algorithm !== AesGcmEnvelopeSealService.ALGORITHM) {
      throw new Error(`Unsupported algorithm: ${String(envelope.algorithm)}`);
    }

    const kekDecipher = createDecipheriv(
      AesGcmEnvelopeSealService.ALGORITHM,
      kek,
      Buffer.from(envelope.dekIv, 'base64'),
    );
    kekDecipher.setAAD(Buffer.from(envelope.keyId, 'utf8'));
    kekDecipher.setAuthTag(Buffer.from(envelope.dekAuthTag, 'base64'));
    const dek = Buffer.concat([
      kekDecipher.update(Buffer.from(envelope.wrappedDek, 'base64')),
      kekDecipher.final(),
    ]);

    try {
      const dataDecipher = createDecipheriv(
        AesGcmEnvelopeSealService.ALGORITHM,
        dek,
        Buffer.from(envelope.iv, 'base64'),
      );
      if (aad !== undefined) {
        dataDecipher.setAAD(typeof aad === 'string' ? Buffer.from(aad, 'utf8') : aad);
      }
      dataDecipher.setAuthTag(Buffer.from(envelope.authTag, 'base64'));
      return Buffer.concat([
        dataDecipher.update(Buffer.from(envelope.ciphertext, 'base64')),
        dataDecipher.final(),
      ]);
    } finally {
      dek.fill(0);
    }
  }

  private assertValidKek(kek: Buffer): void {
    if (!Buffer.isBuffer(kek) || kek.length !== AesGcmEnvelopeSealService.KEY_BYTES) {
      throw new RangeError('KEK must be a 32-byte Buffer for AES-256-GCM');
    }
  }
}
