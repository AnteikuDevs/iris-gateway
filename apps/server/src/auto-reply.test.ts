import { describe, expect, it } from 'vitest';
import { findKeywordReply, formatFaqMenu, selectFaqMenuItem } from './auto-reply.js';

describe('auto-reply matching', () => {
  it('chooses the highest-priority matching rule within the active device scope', () => {
    const rules = [
      { keyword: 'halo', response: 'Balasan umum', priority: 1, enabled: true, instanceId: null },
      { keyword: 'halo admin', response: 'Balasan spesifik', priority: 5, enabled: true, instanceId: 'device-a' },
      { keyword: 'halo admin', response: 'Device lain', priority: 10, enabled: true, instanceId: 'device-b' },
    ];
    expect(findKeywordReply('Halo Admin, mau tanya', 'device-a', rules)).toBe('Balasan spesifik');
  });

  it('formats a numbered FAQ menu and validates a numeric selection', () => {
    expect(formatFaqMenu([{ question: 'Cek pesanan' }, { question: 'Jam operasional' }])).toBe('1. Cek pesanan\n2. Jam operasional');
    expect(selectFaqMenuItem('2', 2)).toBe(1);
    expect(selectFaqMenuItem('3', 2)).toBeNull();
    expect(selectFaqMenuItem('dua', 2)).toBeNull();
  });
});
