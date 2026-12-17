export function normalizePhone(input: string): string {
  const compact = input.trim().replace(/[\s().-]/g, '');
  let digits = compact.startsWith('+') ? compact.slice(1) : compact;
  if (!/^\d{8,15}$/.test(digits)) throw new Error('INVALID_PHONE');
  if (digits.startsWith('08')) digits = `62${digits.slice(1)}`;
  if (digits.startsWith('8')) digits = `62${digits}`;
  if (!digits.startsWith('62')) throw new Error('INVALID_PHONE');
  return digits;
}
