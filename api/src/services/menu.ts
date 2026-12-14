export interface MenuButton {
  id: string;
  text: string;
}

/** Clean user/AI supplied buttons: max 3, trimmed, short labels, unique ids. */
export function normalizeButtons(input: unknown): MenuButton[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const result: MenuButton[] = [];
  for (const raw of input) {
    if (result.length >= 3) break;
    let text = '';
    let id = '';
    if (typeof raw === 'string') {
      text = raw;
    } else if (raw && typeof raw === 'object') {
      const obj = raw as Record<string, unknown>;
      text = typeof obj.text === 'string' ? obj.text : typeof obj.label === 'string' ? obj.label : '';
      id = typeof obj.id === 'string' ? obj.id : '';
    }
    text = text.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    let cleanId = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    if (!cleanId) cleanId = `opt_${result.length + 1}_${key.replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`;
    result.push({ id: cleanId, text });
  }
  return result;
}

/**
 * Resolve a free-text reply against a pending menu (numbered text fallback or
 * a poll displayed in the chat). Accepts "1", "2.", "option 2", or the exact
 * button label. Returns the selected option's text or null.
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
    if (index >= 0 && index < options.length) return options[index].text;
  }
  const exact = options.find((opt) => opt.text.toLowerCase() === trimmed);
  if (exact) return exact.text;

  // Also match when the reply equals the option id (native button click).
  const byId = options.find((opt) => opt.id.toLowerCase() === trimmed);
  if (byId) return byId.text;
  return null;
}
