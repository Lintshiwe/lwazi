export const MAX_MENU_OPTIONS = 12;

export interface MenuButton {
  id: string;
  text: string;
  icon?: string;
  url?: string;
}

/**
 * Normalise an optional http(s) link. Bare domains get https:// prefixed.
 * Anything that is not a valid web URL returns null.
 */
export function normalizeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value) return null;
  if (value.length > 500) return null;
  if (value.startsWith('//')) value = `https:${value}`;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname || (!url.hostname.includes('.') && url.hostname !== 'localhost')) return null;
    if (url.username || url.password) return null;
    let out = url.toString();
    if (url.pathname === '/' && !url.search && !url.hash) out = out.replace(/\/$/, '');
    return out.slice(0, 400);
  } catch {
    return null;
  }
}

/**
 * Clean user/AI supplied menu options: trimmed, unique labels, optional
 * decorative icon/symbol and optional website link. Up to 12 options so the
 * delivery layer can use buttons (3 or fewer), a poll, or a numbered menu.
 */
export function normalizeButtons(input: unknown, max = MAX_MENU_OPTIONS): MenuButton[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const result: MenuButton[] = [];
  for (const raw of input) {
    if (result.length >= max) break;
    let text = '';
    let id = '';
    let icon = '';
    let url = '';
    if (typeof raw === 'string') {
      text = raw;
    } else if (raw && typeof raw === 'object') {
      const obj = raw as Record<string, unknown>;
      text =
        typeof obj.text === 'string'
          ? obj.text
          : typeof obj.label === 'string'
            ? obj.label
            : typeof obj.reply === 'string'
              ? obj.reply
              : '';
      id = typeof obj.id === 'string' ? obj.id : '';
      icon = typeof obj.icon === 'string' ? obj.icon : typeof obj.emoji === 'string' ? obj.emoji : '';
      url = typeof obj.url === 'string' ? obj.url : typeof obj.link === 'string' ? obj.link : '';
    }
    text = text.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    icon = icon.replace(/\s+/g, ' ').trim().slice(0, 8);
    const cleanUrl = normalizeUrl(url);
    let cleanId = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    if (!cleanId) cleanId = `opt_${result.length + 1}_${key.replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`;
    const button: MenuButton = { id: cleanId, text };
    if (icon) button.icon = icon;
    if (cleanUrl) button.url = cleanUrl;
    result.push(button);
  }
  return result;
}

/** Render one numbered-menu line, including optional icon and clickable link. */
export function formatMenuOption(button: MenuButton, index: number): string {
  const icon = button.icon ? `${button.icon} ` : '';
  const link = button.url ? `: ${button.url}` : '';
  return `${index + 1}. ${icon}${button.text}${link}`;
}

function selectedValue(option: MenuButton): string {
  return option.url ? `${option.text} (link: ${option.url})` : option.text;
}

/**
 * Resolve a free-text reply against a pending menu (numbered text fallback or
 * a poll displayed in the chat). Accepts "1", "2.", "option 2", the exact
 * label, or an option id. Returns the selected option text (plus its link when
 * present) or null.
 */
export function resolveMenuSelection(body: string, pendingMenuJson: string | null | undefined): string | null {
  if (!body || !pendingMenuJson) return null;
  let options: MenuButton[];
  try {
    const parsed = JSON.parse(pendingMenuJson);
    options = normalizeButtons(parsed);
  } catch {
    return null;
  }
  if (options.length === 0) return null;

  const trimmed = body.trim().toLowerCase();
  const numeric = trimmed.match(/^(?:option\s*)?(\d{1,2})[.):\s]*$/);
  if (numeric) {
    const index = Number(numeric[1]) - 1;
    if (index >= 0 && index < options.length) return selectedValue(options[index]);
  }
  const exact = options.find((opt) => {
    const plain = opt.text.toLowerCase();
    const decorated = `${opt.icon ? `${opt.icon} ` : ''}${opt.text}`.toLowerCase();
    return plain === trimmed || decorated === trimmed;
  });
  if (exact) return selectedValue(exact);

  // Also match when the reply equals the option id (native button click).
  const byId = options.find((opt) => opt.id.toLowerCase() === trimmed);
  if (byId) return selectedValue(byId);
  return null;
}
