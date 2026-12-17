import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const deriveEncryptionKey = (secret: string) => createHash('sha256').update(secret).digest();

export function encryptApiKey(value: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveEncryptionKey(secret), iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

export function decryptApiKey(encrypted: string, secret: string): string {
  const [version, ivPart, tagPart, ciphertextPart, extra] = encrypted.split('.');
  if (version !== 'v1' || !ivPart || !tagPart || !ciphertextPart || extra)
    throw new Error('INVALID_ENCRYPTED_API_KEY');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    deriveEncryptionKey(secret),
    Buffer.from(ivPart, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextPart, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
