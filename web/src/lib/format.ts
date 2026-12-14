export const DAYS: Array<{ key: string; label: string }> = [
  { key: 'mon', label: 'Monday' },
  { key: 'tue', label: 'Tuesday' },
  { key: 'wed', label: 'Wednesday' },
  { key: 'thu', label: 'Thursday' },
  { key: 'fri', label: 'Friday' },
  { key: 'sat', label: 'Saturday' },
  { key: 'sun', label: 'Sunday' },
];

export const DEFAULT_HOURS = {
  mon: { open: '09:00', close: '17:00', closed: false },
  tue: { open: '09:00', close: '17:00', closed: false },
  wed: { open: '09:00', close: '17:00', closed: false },
  thu: { open: '09:00', close: '17:00', closed: false },
  fri: { open: '09:00', close: '17:00', closed: false },
  sat: { open: '09:00', close: '13:00', closed: false },
  sun: { open: '09:00', close: '17:00', closed: true },
};

export const TIMEZONES = [
  'Africa/Johannesburg',
  'Africa/Cape_Town',
  'Africa/Maputo',
  'Africa/Harare',
  'Africa/Gaborone',
  'Africa/Windhoek',
  'Africa/Nairobi',
  'Africa/Lagos',
  'Africa/Accra',
  'Africa/Cairo',
  'Europe/London',
  'Europe/Amsterdam',
  'America/New_York',
  'Australia/Sydney',
  'Asia/Dubai',
];

export const INDUSTRIES = [
  { value: 'salon', label: 'Salon & Barbershop' },
  { value: 'trades', label: 'Trades & Home Services' },
  { value: 'takeaway', label: 'Takeaway & Restaurant' },
  { value: 'retail', label: 'Retail & E-Commerce' },
  { value: 'other', label: 'Other' },
];

export const KNOWLEDGE_TYPES = [
  { value: 'faq', label: 'FAQ' },
  { value: 'pricing', label: 'Pricing' },
  { value: 'service', label: 'Service / Product' },
  { value: 'hours', label: 'Hours & Location' },
  { value: 'policy', label: 'Policy' },
];

export function timeAgo(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  const diff = Date.now() - date.getTime();
  if (Number.isNaN(diff)) return '';
  const seconds = Math.floor(diff / 1000);
  if (seconds < 45) return 'now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function clockTime(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function dateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function initials(value: string | null | undefined): string {
  const text = (value || '?').trim();
  const parts = text.split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() || '').join('') || '?';
}

export function avatarColor(seed: string): string {
  const palette = [
    'bg-[#128c4a]',
    'bg-[#cc785c]',
    'bg-[#3b6ea5]',
    'bg-[#7a5ba6]',
    'bg-[#b8862d]',
    'bg-[#2f7f7a]',
    'bg-[#9c4f6c]',
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return palette[hash % palette.length];
}

export function formatPhone(value: string | null | undefined): string {
  if (!value) return '';
  const digits = value.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('27')) {
    return `+27 ${digits.slice(2, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  return value.startsWith('+') ? value : `+${digits}`;
}

export function daySummary(
  hours: Record<string, { open: string; close: string; closed: boolean }> | undefined
): string {
  if (!hours) return 'Hours not set';
  const openDays = DAYS.filter((day) => hours[day.key] && !hours[day.key].closed);
  if (openDays.length === 0) return 'Closed';
  if (openDays.length === 7) {
    const first = hours.mon;
    const same = DAYS.every(
      (day) => hours[day.key].open === first.open && hours[day.key].close === first.close
    );
    if (same) return `Every day ${first.open}–${first.close}`;
  }
  return `${openDays.length} days a week`;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
