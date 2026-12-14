import { describe, expect, it } from 'vitest';
import { normalizeButtons, resolveMenuSelection } from './menu';

describe('normalizeButtons', () => {
  it('accepts strings and objects, trims and dedupes', () => {
    expect(normalizeButtons(['  Book now ', { id: 'services', text: 'Services' }, 'book NOW'])).toEqual([
      { id: 'opt_1_book_now', text: 'Book now' },
      { id: 'services', text: 'Services' },
    ]);
  });

  it('caps buttons at three', () => {
    expect(normalizeButtons(['One', 'Two', 'Three', 'Four'])).toHaveLength(3);
  });

  it('ignores empty input', () => {
    expect(normalizeButtons(null)).toEqual([]);
    expect(normalizeButtons([{ text: '   ' }, ''])).toEqual([]);
  });
});

describe('resolveMenuSelection', () => {
  const menu = JSON.stringify([
    { id: 'services', text: 'Services & prices' },
    { id: 'booking', text: 'Book appointment' },
    { id: 'human', text: 'Talk to a Human' },
  ]);

  it('maps numeric replies to options', () => {
    expect(resolveMenuSelection('2', menu)).toBe('Book appointment');
    expect(resolveMenuSelection('3.', menu)).toBe('Talk to a Human');
    expect(resolveMenuSelection('option 1', menu)).toBe('Services & prices');
  });

  it('maps exact text and ids', () => {
    expect(resolveMenuSelection('  talk to a human ', menu)).toBe('Talk to a Human');
    expect(resolveMenuSelection('booking', menu)).toBe('Book appointment');
  });

  it('rejects out-of-range and unmatched replies', () => {
    expect(resolveMenuSelection('9', menu)).toBeNull();
    expect(resolveMenuSelection('hello', menu)).toBeNull();
    expect(resolveMenuSelection('1', null)).toBeNull();
    expect(resolveMenuSelection('1', 'not-json')).toBeNull();
  });
});
