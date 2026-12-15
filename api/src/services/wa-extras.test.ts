import { describe, expect, it } from 'vitest';
import {
  kindFromMime,
  leadStatusLabelName,
  mapImportedType,
  normalizeAck,
  normalizePhoneInput,
  previewForType,
} from './wa-extras';

describe('kindFromMime', () => {
  it('maps image, video, audio and documents', () => {
    expect(kindFromMime('image/png')).toBe('image');
    expect(kindFromMime('video/mp4')).toBe('video');
    expect(kindFromMime('audio/ogg')).toBe('audio');
    expect(kindFromMime('application/pdf')).toBe('document');
    expect(kindFromMime('text/csv')).toBe('document');
    expect(kindFromMime('application/x-msdownload')).toBeNull();
  });
});

describe('normalizePhoneInput', () => {
  it('strips formatting and validates length', () => {
    expect(normalizePhoneInput('+27 82 123 4567')).toBe('27821234567');
    expect(normalizePhoneInput('(27) 82-123-4567')).toBe('27821234567');
    expect(normalizePhoneInput('12345')).toBeNull();
    expect(normalizePhoneInput('call me')).toBeNull();
    expect(normalizePhoneInput('2782123456789012345')).toBeNull();
  });
});

describe('normalizeAck', () => {
  it('accepts names and numeric codes', () => {
    expect(normalizeAck(3, undefined)).toBe('READ');
    expect(normalizeAck(undefined, 'played')).toBe('PLAYED');
    expect(normalizeAck(-1, '')).toBe('ERROR');
    expect(normalizeAck(0, undefined)).toBe('PENDING');
    expect(normalizeAck('DEVICE', undefined)).toBe('DEVICE');
    expect(normalizeAck(99, 'unknown')).toBeNull();
    expect(normalizeAck(undefined, undefined)).toBeNull();
  });
});

describe('lead labels', () => {
  it('builds prefixed WhatsApp label names per lead status', () => {
    expect(leadStatusLabelName('new')).toBe('Lwazi: New');
    expect(leadStatusLabelName('contacted')).toBe('Lwazi: Contacted');
    expect(leadStatusLabelName('won')).toBe('Lwazi: Won');
    expect(leadStatusLabelName('lost')).toBe('Lwazi: Lost');
  });
});

describe('preview and import mapping', () => {
  it('describes media previews', () => {
    expect(previewForType('audio', null)).toBe('Voice note');
    expect(previewForType('document', null)).toBe('Document');
    expect(previewForType('location', null)).toBe('Location');
    expect(previewForType('contact', null)).toBe('Contact card');
    expect(previewForType('text', ' hello ')).toBe('hello');
  });
  it('maps imported WAHA messages', () => {
    expect(mapImportedType('image', true)).toBe('image');
    expect(mapImportedType('audio', true)).toBe('audio');
    expect(mapImportedType('document', true)).toBe('document');
    expect(mapImportedType('ptv', true)).toBe('video');
    expect(mapImportedType('location', false)).toBe('location');
    expect(mapImportedType('text', false)).toBe('text');
  });
});
