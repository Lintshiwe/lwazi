import { describe, expect, it } from 'vitest';
import { normalizeButtons, normalizeUrl, resolveMenuSelection } from './menu';

describe('normalizeButtons', () => {
  it('accepts strings and objects, trims and dedupes', () => {
    expect(normalizeButtons(['  Book now ', { id: 'services', text: 'Services' }, 'book NOW'])).toEqual([
      { id: 'opt_1_book_now', text: 'Book now' },
      { id: 'services', text: 'Services' },
    ]);
  });

  it('keeps up to twelve options and drops extras', () => {
    const labels = Array.from({ length: 14 }, (_, index) => `Option ${index + 1}`);
    expect(normalizeButtons(labels)).toHaveLength(12);
    expect(normalizeButtons(labels)[11].text).toBe('Option 12');
  });

  it('keeps decorative icons and normalises optional links', () => {
    const result = normalizeButtons([
      { text: 'Book now', icon: ' ✂️ ', url: 'example.co.za/book' },
      { text: 'Prices', icon: '💰', url: 'javascript:alert(1)' },
    ]);
    expect(result[0]).toEqual({
      id: 'opt_1_book_now',
      text: 'Book now',
      icon: '✂️',
      url: 'https://example.co.za/book',
    });
    expect(result[1]).toEqual({ id: 'opt_2_prices', text: 'Prices', icon: '💰' });
  });

  it('normalises website links', () => {
    expect(normalizeUrl('https://sizwe.co.za')).toBe('https://sizwe.co.za');
    expect(normalizeUrl('sizwe.co.za/prices')).toBe('https://sizwe.co.za/prices');
    expect(normalizeUrl('ftp://sizwe.co.za')).toBeNull();
    expect(normalizeUrl('not a link')).toBeNull();
    expect(normalizeUrl('')).toBeNull();
  });

  it('ignores empty input', () => {
    expect(normalizeButtons(null)).toEqual([]);
    expect(normalizeButtons([{ text: '   ' }, ''])).toEqual([]);
  });
});

describe('resolveMenuSelection', () => {
  const menu = JSON.stringify([
    { id: 'services', text: 'Services & prices' },
    { id: 'booking', text: 'Book appointment', url: 'https://sizwe.co.za/book' },
    { id: 'human', text: 'Talk to a Human' },
  ]);

  it('maps numeric replies to options', () => {
    expect(resolveMenuSelection('2', menu)).toBe('Book appointment (link: https://sizwe.co.za/book)');
    expect(resolveMenuSelection('3.', menu)).toBe('Talk to a Human');
    expect(resolveMenuSelection('option 1', menu)).toBe('Services & prices');
  });

  it('maps exact text and ids', () => {
    expect(resolveMenuSelection('  talk to a human ', menu)).toBe('Talk to a Human');
    expect(resolveMenuSelection('booking', menu)).toBe('Book appointment (link: https://sizwe.co.za/book)');
  });

  it('rejects out-of-range and unmatched replies', () => {
    expect(resolveMenuSelection('9', menu)).toBeNull();
    expect(resolveMenuSelection('hello', menu)).toBeNull();
    expect(resolveMenuSelection('1', null)).toBeNull();
    expect(resolveMenuSelection('1', 'not-json')).toBeNull();
  });
});
