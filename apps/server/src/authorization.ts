import crypto from 'node:crypto';

export function ownedInstanceFilter(workspaceId: string, instanceId: string) { return { id: instanceId, workspaceId }; }
export function assertInstanceCapacity(count: number): void { if (count >= 2) throw new Error('INSTANCE_LIMIT'); }
export function verifyApiKeyHash(rawKey: string, storedHash: string | null): boolean {
  const candidate = crypto.createHash('sha256').update(rawKey).digest();
  const stored = Buffer.from(storedHash ?? '0'.repeat(64), 'hex');
  return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored) && storedHash !== null;
}
