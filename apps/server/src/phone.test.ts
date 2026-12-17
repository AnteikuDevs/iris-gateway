import { describe, expect, it } from 'vitest';
import { normalizePhone } from './phone.js';
describe('normalizePhone', () => {
  it('normalizes local and international Indonesian numbers', () => {
    expect(normalizePhone('081234567890')).toBe('6281234567890');
    expect(normalizePhone('+6281234567890')).toBe('6281234567890');
  });
  it('rejects unsupported or malformed numbers', () => { expect(() => normalizePhone('1234')).toThrow('INVALID_PHONE'); });
});
