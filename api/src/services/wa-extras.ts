export type MediaKind = 'image' | 'video' | 'audio' | 'document';

export function kindFromMime(mimetype: string): MediaKind | null {
  const mime = (mimetype || '').toLowerCase().split(';')[0].trim();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (
    mime === 'application/pdf' ||
    mime === 'application/msword' ||
    mime === 'application/rtf' ||
    mime.startsWith('application/vnd.') ||
    mime.startsWith('application/vnd.openxmlformats') ||
    mime.startsWith('text/') ||
    mime === 'application/zip'
  ) {
    return 'document';
  }
  return null;
}

export function normalizePhoneInput(raw: string): string | null {
  const digits = (raw || '').replace(/[^\d]/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

export type AckState = 'ERROR' | 'PENDING' | 'SERVER' | 'DEVICE' | 'READ' | 'PLAYED';
const ACK_BY_CODE: Record<number, AckState> = {
  [-1]: 'ERROR',
  0: 'PENDING',
  1: 'SERVER',
  2: 'DEVICE',
  3: 'READ',
  4: 'PLAYED',
};

export function normalizeAck(ack: unknown, ackName: unknown): AckState | null {
  if (typeof ackName === 'string' && ackName.trim()) {
    const name = ackName.trim().toUpperCase();
    if (['ERROR', 'PENDING', 'SERVER', 'DEVICE', 'READ', 'PLAYED'].includes(name)) return name as AckState;
  }
  if (typeof ack === 'number' && ACK_BY_CODE[ack]) return ACK_BY_CODE[ack];
  if (typeof ack === 'string') {
    const upper = ack.toUpperCase();
    if (['ERROR', 'PENDING', 'SERVER', 'DEVICE', 'READ', 'PLAYED'].includes(upper)) return upper as AckState;
    const num = Number(ack);
    if (Number.isInteger(num) && ACK_BY_CODE[num]) return ACK_BY_CODE[num];
  }
  return null;
}

export const LEAD_STATUSES = ['new', 'contacted', 'won', 'lost'] as const;
export const LEAD_LABEL_PREFIX = 'Lwazi: ';
export const LEAD_STATUS_COLORS: Record<string, string> = {
  new: '#2f5d8a',
  contacted: '#b25a3d',
  won: '#128c4a',
  lost: '#6c6a64',
};

export function leadStatusLabelName(status: string): string {
  const label = status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();
  return `${LEAD_LABEL_PREFIX}${label}`;
}

export function isLwaziLeadLabel(name: string): boolean {
  return name.startsWith(LEAD_LABEL_PREFIX);
}

export function previewForType(type: string, body?: string | null): string {
  const text = (body || '').trim();
  if (text) return text.slice(0, 160);
  switch (type) {
    case 'image':
      return 'Photo';
    case 'video':
      return 'Video';
    case 'audio':
      return 'Voice note';
    case 'document':
      return 'Document';
    case 'location':
      return 'Location';
    case 'contact':
      return 'Contact card';
    case 'buttons':
    case 'poll':
    case 'menu':
    case 'interactive':
      return 'Menu';
    default:
      return 'Message';
  }
}

export function mapImportedType(rawType: string, hasMedia: boolean): string {
  const t = (rawType || '').toLowerCase();
  if (!t) return hasMedia ? 'image' : 'text';
  if (t.includes('image') || t === 'photo') return 'image';
  if (t.includes('video') || t === 'ptv' || t === 'gif') return 'video';
  if (t.includes('audio') || t === 'ptt' || t === 'voice') return 'audio';
  if (t.includes('document')) return 'document';
  if (t.includes('location')) return 'location';
  if (t.includes('contact') || t === 'vcard' || t === 'multi_vcard') return 'contact';
  if (t.includes('poll')) return 'poll';
  if (t.includes('button')) return 'buttons';
  if (t === 'reaction' || t === 'protocol' || t === 'system') return 'system';
  return 'text';
}
