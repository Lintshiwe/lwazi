import { config } from '../config';

export type WahaSessionStatus =
  | 'STOPPED'
  | 'STARTING'
  | 'SCAN_QR_CODE'
  | 'PASSKEY_REQUIRED'
  | 'PASSKEY_CONFIRMATION_REQUIRED'
  | 'WORKING'
  | 'FAILED'
  | string;

export interface WahaSession {
  name: string;
  status: WahaSessionStatus;
  me?: { id?: string; pushName?: string } | null;
  engine?: string;
  config?: unknown;
}

export class WahaError extends Error {
  constructor(
    public status: number,
    public body: string,
    message?: string
  ) {
    super(message || `WAHA request failed (${status}): ${body.slice(0, 300)}`);
    this.name = 'WahaError';
  }
}

async function wahaFetch(path: string, init: RequestInit = {}, timeoutMs = 20_000): Promise<Response> {
  const headers = new Headers(init.headers || {});
  if (config.wahaApiKey) headers.set('X-Api-Key', config.wahaApiKey);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  let response: Response;
  try {
    response = await fetch(`${config.wahaBaseUrl}${path}`, {
      ...init,
      headers,
      signal: init.signal || AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new WahaError(
      503,
      '',
      'Cannot reach the WhatsApp gateway (WAHA). Make sure the WAHA container is running and WAHA_BASE_URL is correct.'
    );
  }
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new WahaError(response.status, body);
  }
  return response;
}

async function wahaJson<T>(path: string, init: RequestInit = {}, timeoutMs = 20_000): Promise<T> {
  const response = await wahaFetch(path, init, timeoutMs);
  const text = await response.text();
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new WahaError(response.status, text, 'WAHA returned a non-JSON response');
  }
}

export const waha = {
  async listSessions(): Promise<WahaSession[]> {
    return wahaJson<WahaSession[]>('/api/sessions');
  },

  async getSession(name: string, timeoutMs = 20_000): Promise<WahaSession> {
    return wahaJson<WahaSession>(`/api/sessions/${encodeURIComponent(name)}`, {}, timeoutMs);
  },

  async createSession(name: string): Promise<WahaSession> {
    return wahaJson<WahaSession>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ name, start: true }),
    });
  },

  async startSession(name: string): Promise<WahaSession> {
    return wahaJson<WahaSession>(`/api/sessions/${encodeURIComponent(name)}/start`, {
      method: 'POST',
      body: '{}',
    });
  },

  async restartSession(name: string): Promise<WahaSession> {
    return wahaJson<WahaSession>(`/api/sessions/${encodeURIComponent(name)}/restart`, {
      method: 'POST',
      body: '{}',
    });
  },

  async stopSession(name: string): Promise<WahaSession> {
    return wahaJson<WahaSession>(`/api/sessions/${encodeURIComponent(name)}/stop`, {
      method: 'POST',
      body: '{}',
    });
  },

  async logoutSession(name: string): Promise<unknown> {
    return wahaJson(`/api/sessions/${encodeURIComponent(name)}`, { method: 'DELETE' });
  },

  /** Returns a data URL for the live QR code. */
  async getQrDataUrl(name: string): Promise<string> {
    const response = await wahaFetch(`/api/${encodeURIComponent(name)}/auth/qr`, {
      headers: { Accept: 'image/png' },
    });
    const contentType = response.headers.get('content-type') || 'image/png';
    if (contentType.includes('application/json')) {
      const json = (await response.json()) as { data?: string; mimetype?: string };
      if (json.data) {
        return json.data.startsWith('data:') ? json.data : `data:${json.mimetype || 'image/png'};base64,${json.data}`;
      }
      throw new WahaError(422, JSON.stringify(json), 'QR code is not ready');
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    return `data:${contentType.split(';')[0]};base64,${buffer.toString('base64')}`;
  },

  async sendText(session: string, chatId: string, text: string, replyTo?: string) {
    return wahaJson<unknown>('/api/sendText', {
      method: 'POST',
      body: JSON.stringify({ session, chatId, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
  },

  async sendImage(
    session: string,
    chatId: string,
    file: { url: string; mimetype: string; filename: string },
    caption?: string,
    replyTo?: string
  ) {
    return wahaJson<unknown>('/api/sendImage', {
      method: 'POST',
      body: JSON.stringify({
        session,
        chatId,
        file,
        caption: caption || undefined,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
  },

  async sendVideo(
    session: string,
    chatId: string,
    file: { url: string; mimetype: string; filename: string },
    caption?: string,
    convert = true,
    replyTo?: string
  ) {
    return wahaJson<unknown>('/api/sendVideo', {
      method: 'POST',
      body: JSON.stringify({
        session,
        chatId,
        file,
        caption: caption || undefined,
        convert,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
  },

  async sendFile(
    session: string,
    chatId: string,
    file: { url: string; mimetype: string; filename: string },
    caption?: string,
    replyTo?: string
  ) {
    return wahaJson<unknown>('/api/sendFile', {
      method: 'POST',
      body: JSON.stringify({
        session,
        chatId,
        file,
        caption: caption || undefined,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
  },

  async sendVoice(
    session: string,
    chatId: string,
    file: { url: string; mimetype: string; filename: string },
    replyTo?: string
  ) {
    return wahaJson<unknown>('/api/sendVoice', {
      method: 'POST',
      body: JSON.stringify({
        session,
        chatId,
        file,
        convert: true,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
  },

  async sendReaction(session: string, messageId: string, reaction: string) {
    return wahaJson<unknown>('/api/reaction', {
      method: 'PUT',
      body: JSON.stringify({ session, messageId, reaction }),
    });
  },

  async sendLocation(
    session: string,
    chatId: string,
    location: { latitude: number; longitude: number; title?: string; address?: string },
    replyTo?: string
  ) {
    return wahaJson<unknown>('/api/sendLocation', {
      method: 'POST',
      body: JSON.stringify({
        session,
        chatId,
        latitude: location.latitude,
        longitude: location.longitude,
        title: location.title || undefined,
        address: location.address || undefined,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
  },

  async sendContacts(
    session: string,
    chatId: string,
    contacts: Array<{ fullName: string; phoneNumber: string; organization?: string }>,
    replyTo?: string
  ) {
    return wahaJson<unknown>('/api/sendContactVcard', {
      method: 'POST',
      body: JSON.stringify({
        session,
        chatId,
        contacts: contacts.map((c) => ({
          fullName: c.fullName,
          organization: c.organization || undefined,
          phoneNumber: c.phoneNumber,
        })),
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
  },

  async checkNumberExists(session: string, phone: string) {
    return wahaJson<{ numberExists?: boolean; chatId?: string | null; pn?: string | null }>(
      `/api/contacts/check-exists?phone=${encodeURIComponent(phone)}&session=${encodeURIComponent(session)}`
    );
  },

  async getLabels(session: string): Promise<unknown[]> {
    const res = await wahaJson<unknown>(`/api/${encodeURIComponent(session)}/labels`);
    return Array.isArray(res) ? res : [];
  },

  async createLabel(session: string, name: string, colorHex?: string): Promise<{ id?: string }> {
    return wahaJson<{ id?: string }>(`/api/${encodeURIComponent(session)}/labels`, {
      method: 'POST',
      body: JSON.stringify({ name, ...(colorHex ? { colorHex } : {}) }),
    });
  },

  async getChatLabels(session: string, chatId: string): Promise<unknown[]> {
    const res = await wahaJson<unknown>(
      `/api/${encodeURIComponent(session)}/labels/chats/${encodeURIComponent(chatId)}/`
    );
    if (Array.isArray(res)) return res;
    const obj = res as { labels?: unknown[] } | null;
    return Array.isArray(obj?.labels) ? obj!.labels! : [];
  },

  async setChatLabels(session: string, chatId: string, labelIds: string[]): Promise<unknown> {
    return wahaJson(`/api/${encodeURIComponent(session)}/labels/chats/${encodeURIComponent(chatId)}/`, {
      method: 'PUT',
      body: JSON.stringify({ labels: labelIds.map((id) => ({ id })) }),
    });
  },

  async getChatsOverview(session: string, limit = 20): Promise<unknown> {
    return wahaJson<unknown>(
      `/api/${encodeURIComponent(session)}/chats/overview?limit=${limit}&sortBy=messageTimestamp&sortOrder=desc`,
      { signal: AbortSignal.timeout(40000) }
    );
  },

  async getChats(session: string, limit = 20): Promise<unknown> {
    return wahaJson<unknown>(
      `/api/${encodeURIComponent(session)}/chats?limit=${limit}&offset=0&sortBy=messageTimestamp&sortOrder=desc`,
      { signal: AbortSignal.timeout(40000) }
    );
  },

  async getChatMessages(session: string, chatId: string, limit = 50): Promise<unknown> {
    return wahaJson<unknown>(
      `/api/${encodeURIComponent(session)}/chats/${encodeURIComponent(chatId)}/messages?limit=${limit}&downloadMedia=false&sortOrder=desc`,
      { signal: AbortSignal.timeout(40000) }
    );
  },

  async getGroups(session: string): Promise<unknown> {
    return wahaJson<unknown>(
      `/api/${encodeURIComponent(session)}/groups?sortBy=subject&sortOrder=asc&limit=100`,
      { signal: AbortSignal.timeout(30000) }
    );
  },

  async createGroup(session: string, name: string, phones: string[]): Promise<unknown> {
    return wahaJson<unknown>(`/api/${encodeURIComponent(session)}/groups`, {
      method: 'POST',
      body: JSON.stringify({
        name,
        participants: phones.map((phone) => ({ id: `${phone}@c.us` })),
      }),
      signal: AbortSignal.timeout(40000),
    });
  },

  async sendButtons(
    session: string,
    chatId: string,
    body: string,
    buttons: Array<{ id: string; text: string }>,
    headerImage?: { url: string; mimetype: string; filename: string }
  ) {
    return wahaJson<unknown>('/api/sendButtons', {
      method: 'POST',
      body: JSON.stringify({
        session,
        chatId,
        body,
        buttons: buttons.slice(0, 3).map((b) => ({ type: 'reply', id: b.id, text: b.text })),
        ...(headerImage ? { headerImage } : {}),
      }),
    });
  },

  async sendPoll(session: string, chatId: string, name: string, options: string[]) {
    return wahaJson<unknown>('/api/sendPoll', {
      method: 'POST',
      body: JSON.stringify({
        session,
        chatId,
        poll: { name, options: options.slice(0, 12), multipleAnswers: false },
      }),
    });
  },

  async sendSeen(session: string, chatId: string): Promise<void> {
    await wahaFetch('/api/sendSeen', {
      method: 'POST',
      body: JSON.stringify({ session, chatId }),
    });
  },

  async startTyping(session: string, chatId: string): Promise<void> {
    await wahaFetch('/api/startTyping', {
      method: 'POST',
      body: JSON.stringify({ session, chatId }),
    });
  },

  async stopTyping(session: string, chatId: string): Promise<void> {
    await wahaFetch('/api/stopTyping', {
      method: 'POST',
      body: JSON.stringify({ session, chatId }),
    });
  },
};

/** Native WhatsApp buttons are currently reliable on WEBJS/WPP; everything else
 * uses the poll / numbered-menu fallback path. */
export function supportsNativeButtons(engine = config.wahaEngine): boolean {
  return ['WEBJS', 'WPP'].includes(engine.toUpperCase());
}
