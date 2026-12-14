import { describe, expect, it } from 'vitest';
import { formatOperatingHours, localTimeInZone } from './ai';

describe('formatOperatingHours', () => {
  it('formats open, closed and missing days', () => {
    const raw = JSON.stringify({
      mon: { open: '09:00', close: '17:00', closed: false },
      tue: { open: '09:00', close: '17:00', closed: false },
      sun: { open: '09:00', close: '13:00', closed: true },
    });
    expect(formatOperatingHours(raw)).toBe('Monday: 09:00-17:00; Tuesday: 09:00-17:00; Sunday: closed');
  });

  it('returns a safe fallback for empty or invalid input', () => {
    expect(formatOperatingHours(null)).toBe('Not specified');
    expect(formatOperatingHours('nope')).toBe('Not specified');
    expect(formatOperatingHours('{}')).toBe('Not specified');
  });
});

describe('localTimeInZone', () => {
  it('formats the current time for a valid zone', () => {
    const value = localTimeInZone('Africa/Johannesburg');
    expect(value.length).toBeGreaterThan(10);
  });

  it('falls back to South African time for invalid zones', () => {
    const value = localTimeInZone('Not/AZone');
    expect(value.length).toBeGreaterThan(10);
  });
});
