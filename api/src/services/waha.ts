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

async function wahaFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  if (config.wahaApiKey) headers.set('X-Api-Key', config.wahaApiKey);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  let response: Response;
  try {
    response = await fetch(`${config.wahaBaseUrl}${path}`, {
      ...init,
      headers,
      signal: init.signal || AbortSignal.timeout(20_000),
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

async function wahaJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await wahaFetch(path, init);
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

  async getSession(name: string): Promise<WahaSession> {
    return wahaJson<WahaSession>(`/api/sessions/${encodeURIComponent(name)}`);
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
    caption?: string
  ) {
    return wahaJson<unknown>('/api/sendImage', {
      method: 'POST',
      body: JSON.stringify({ session, chatId, file, caption: caption || undefined }),
    });
  },

  async sendVideo(
    session: string,
    chatId: string,
    file: { url: string; mimetype: string; filename: string },
    caption?: string,
    convert = true
  ) {
    return wahaJson<unknown>('/api/sendVideo', {
      method: 'POST',
      body: JSON.stringify({ session, chatId, file, caption: caption || undefined, convert }),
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
