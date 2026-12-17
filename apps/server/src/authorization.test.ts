import { describe, expect, it } from 'vitest';
import { assertInstanceCapacity, ownedInstanceFilter, verifyApiKeyHash } from './authorization.js';
describe('instance ownership', () => {
  it('prevents workspace A from accessing workspace B instance', () => {
    const rows = [{ id: 'instance-b', workspaceId: 'workspace-b' }];
    const filter = ownedInstanceFilter('workspace-a', 'instance-b');
    expect(rows.filter((row) => row.id === filter.id && row.workspaceId === filter.workspaceId)).toEqual([]);
    expect(ownedInstanceFilter('workspace-a', 'instance-a')).toEqual({ id: 'instance-a', workspaceId: 'workspace-a' });
  });
});
describe('instance capacity', () => {
  it('allows no more than two instances per user', () => {
    expect(() => assertInstanceCapacity(1)).not.toThrow();
    expect(() => assertInstanceCapacity(2)).toThrow('INSTANCE_LIMIT');
  });
});
describe('API key validation', () => {
  it('accepts a matching SHA-256 hash and rejects invalid keys', async () => {
    const crypto = await import('node:crypto');
    const hash = crypto.createHash('sha256').update('wwg-0123456789abcdef0123456789abcdef').digest('hex');
    expect(verifyApiKeyHash('wwg-0123456789abcdef0123456789abcdef', hash)).toBe(true);
    expect(verifyApiKeyHash('incorrect', hash)).toBe(false);
    expect(verifyApiKeyHash('wwg-0123456789abcdef0123456789abcdef', null)).toBe(false);
  });
});
