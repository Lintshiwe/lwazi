/**
 * Owner relay queue helpers.
 *
 * Reuses Conversation.handoff / handoffReason instead of schema columns, so
 * existing databases and self-hosted deployments keep working. Values:
 *   owner_active             -> this customer is connected to the owner
 *   owner_pending:<epochMs>  -> offered to customer care, waiting for ACCEPT
 *   owner_waiting:<epochMs>  -> waiting in FIFO order; fixed-width epoch sorts lexically
 */
export const OWNER_ACTIVE = 'owner_active';
export const OWNER_PENDING_PREFIX = 'owner_pending:';
export const OWNER_WAITING_PREFIX = 'owner_waiting:';

const OWNER_WORDS =
  '(?:owner|boss|manager|seller|business\\s*owner|human|real\\s*person|customer\\s*care|support|someone|somebody|agent|staff|team\\s*member|attendant|consultant)';

const OWNER_ACTION_RE = new RegExp(
  `\\b(?:talk|speak|chat|connect|contact|message|call|reach)\\b.{0,35}\\b${OWNER_WORDS}\\b`,
  'i'
);
const OWNER_WANT_RE = new RegExp(
  `\\b(?:want|need|looking\\s+for|can\\s+i\\s+(?:speak|talk|get)|let\\s+me\\s+(?:speak|talk))\\b.{0,25}\\b${OWNER_WORDS}\\b`,
  'i'
);
const OWNER_STANDALONE_RE =
  /^\s*(?:the\s+)?(?:owner|boss|manager|seller|business\s+owner|human|real\s+person|customer\s+care|talk\s+to\s+(?:the\s+)?(?:owner|seller|boss|manager|human|customer\s+care)|speak\s+to\s+(?:the\s+)?(?:owner|seller|boss|manager|human|customer\s+care))\s*[!?.]*\s*$/i;

/** True when the customer is asking to speak to the owner/seller or a real person. */
export function isOwnerRequest(text: string | null | undefined): boolean {
  if (!text) return false;
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean || clean.length > 220) return false;
  return OWNER_ACTION_RE.test(clean) || OWNER_WANT_RE.test(clean) || OWNER_STANDALONE_RE.test(clean);
}

function formatTimestampedReason(prefix: string, nowMs: number): string {
  return `${prefix}${String(Math.max(0, Math.floor(nowMs))).padStart(13, '0')}`;
}

function parseTimestampedReason(prefix: string, reason: string | null | undefined): number | null {
  if (!reason || !reason.startsWith(prefix)) return null;
  const raw = reason.slice(prefix.length);
  if (!/^\d{1,20}$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function formatOwnerWaitingReason(nowMs: number = Date.now()): string {
  return formatTimestampedReason(OWNER_WAITING_PREFIX, nowMs);
}

export function parseOwnerWaitingReason(reason: string | null | undefined): number | null {
  return parseTimestampedReason(OWNER_WAITING_PREFIX, reason);
}

export function formatOwnerPendingReason(nowMs: number = Date.now()): string {
  return formatTimestampedReason(OWNER_PENDING_PREFIX, nowMs);
}

export function parseOwnerPendingReason(reason: string | null | undefined): number | null {
  return parseTimestampedReason(OWNER_PENDING_PREFIX, reason);
}

export type OwnerChatStatus = 'none' | 'active' | 'pending' | 'waiting';

export function ownerChatStatus(reason: string | null | undefined): OwnerChatStatus {
  if (reason === OWNER_ACTIVE) return 'active';
  if (parseOwnerPendingReason(reason) !== null) return 'pending';
  if (parseOwnerWaitingReason(reason) !== null) return 'waiting';
  return 'none';
}

export function isOwnerHandoffReason(reason: string | null | undefined): boolean {
  return ownerChatStatus(reason) !== 'none';
}

export type OwnerCareCommand = 'accept' | 'decline' | 'end' | 'none';

/** Commands an owner/customer-care contact can type on WhatsApp. */
export function parseOwnerCareCommand(text: string | null | undefined): OwnerCareCommand {
  if (!text) return 'none';
  const clean = text.trim().toLowerCase();
  if (/^(accept|start)\b/.test(clean)) return 'accept';
  if (/^(decline|skip)\b/.test(clean)) return 'decline';
  if (/^(end|stop|done|close|finish)\b/.test(clean)) return 'end';
  return 'none';
}

export function ownerConnectedMessage(businessName: string): string {
  const name = businessName?.trim() || 'the team';
  return `You are now connected with ${name}. The owner will reply right here in this chat shortly. Please share what you need.`;
}

export function ownerAcceptedClientMessage(businessName: string): string {
  const name = businessName?.trim() || 'our customer care team';
  return `You are now connected with ${name}. Our customer care team has accepted your chat and will reply here shortly. Please share what you need.`;
}

export function ownerPendingMessage(): string {
  return 'Please hold on while we connect you with our customer care team. They will accept your chat shortly.';
}

export function ownerWaitingMessage(position: number, businessName: string): string {
  const name = businessName?.trim() || 'the owner';
  return `The owner of ${name} is currently chatting with another customer. You are number ${position} in the queue. Please stay in this chat and I will let you know as soon as it is your turn.`;
}

export function ownerActivatedMessage(businessName: string): string {
  const name = businessName?.trim() || 'the owner';
  return `It is your turn. ${name} is now available and will reply here shortly. Thank you for waiting.`;
}

export function ownerEndedMessage(): string {
  return 'The owner has left this chat. Our AI assistant is back and happy to help you with anything else.';
}

export function ownerDeclinedMessage(): string {
  return 'Sorry, our customer care team is unavailable right now. Our AI assistant is back and happy to help you with anything else.';
}

export function ownerQueueRemovedMessage(): string {
  return 'You have been removed from the owner queue. Our AI assistant is back and happy to help you with anything else.';
}

export function formatOwnerCareRequest(params: {
  businessName: string;
  clientLabel: string;
  clientNumber?: string | null;
  preview?: string | null;
}): string {
  const name = params.businessName?.trim() || 'your business';
  const number = params.clientNumber?.trim();
  const client = params.clientLabel?.trim() || 'WhatsApp customer';
  const preview = (params.preview || 'The customer asked to speak to the owner or customer care.').trim().slice(0, 280);
  return [
    `New chat session opened for ${name}`,
    '',
    `Client: ${client}${number ? ` (${number})` : ''}`,
    `Message: ${preview}`,
    '',
    'Reply ACCEPT to start chatting with this client through this WhatsApp chat, or DECLINE to skip.',
  ].join('\n');
}

export function ownerStartedConfirmation(clientLabel: string): string {
  return `Session started with ${clientLabel || 'the client'}. Any message you send in this chat will be delivered to the client. Reply END when the conversation is finished.`;
}

export function ownerEndedConfirmation(): string {
  return 'Session ended. Messages you send here will no longer be delivered to that client.';
}

export function ownerEndedWithNextConfirmation(): string {
  return 'Session ended. The next waiting customer has been sent to you above.';
}

export function ownerDeclinedConfirmation(): string {
  return 'Request declined.';
}

export function ownerDeclinedWithNextConfirmation(): string {
  return 'Request declined. The next waiting customer has been sent to you above.';
}

export function ownerNoActiveSessionMessage(): string {
  return 'There is no active client session right now. When a client asks to speak to customer care, you will receive a request here. Reply ACCEPT to talk to them.';
}

export function ownerPendingInstructionMessage(): string {
  return 'You have a pending client request above. Reply ACCEPT to start chatting with the client or DECLINE to skip.';
}

/** True when a WhatsApp webhook sender is the configured private owner/customer-care number. */
export function isOwnerCareSender(ownerPhone: string | null | undefined, chatId: string, payload?: unknown): boolean {
  const owner = String(ownerPhone || '').replace(/\D/g, '');
  if (!owner) return false;
  const data = (payload && typeof payload === 'object' ? payload : {}) as Record<string, any>;
  const candidates: unknown[] = [
    chatId,
    data.from,
    data._data?.Info?.SenderAlt,
    data._data?.Info?.Sender,
    data._data?.Info?.Chat,
    data._data?.Info?.RecipientAlt,
    data._data?.key?.remoteJidAlt,
    data._data?.key?.participantAlt,
    data._data?.key?.participantPn,
    data.participant,
    data.participantPn,
    data.senderPn,
    data._data?.senderPn,
    data.remoteJidAlt,
  ];
  return candidates.some((value) => {
    if (typeof value !== 'string' || !value) return false;
    return value.replace(/\D/g, '') === owner;
  });
}
