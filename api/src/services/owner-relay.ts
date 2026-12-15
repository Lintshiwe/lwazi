/**
 * Owner relay queue helpers.
 *
 * We deliberately reuse Conversation.handoff / handoffReason instead of adding
 * schema columns, so existing databases and self-hosted deployments keep working.
 * Values:
 *   owner_active             -> this customer is currently connected to the owner
 *   owner_waiting:<epochMs>  -> waiting in FIFO order; fixed-width epoch sorts lexically
 */
export const OWNER_ACTIVE = 'owner_active';
export const OWNER_WAITING_PREFIX = 'owner_waiting:';

const OWNER_WORDS =
  '(?:owner|boss|manager|seller|business\\s*owner|human|real\\s*person|someone|somebody|agent|staff|team\\s*member|attendant|consultant)';

const OWNER_ACTION_RE = new RegExp(
  `\\b(?:talk|speak|chat|connect|contact|message|call|reach)\\b.{0,35}\\b${OWNER_WORDS}\\b`,
  'i'
);
const OWNER_WANT_RE = new RegExp(
  `\\b(?:want|need|looking\\s+for|can\\s+i\\s+(?:speak|talk|get)|let\\s+me\\s+(?:speak|talk))\\b.{0,25}\\b${OWNER_WORDS}\\b`,
  'i'
);
const OWNER_STANDALONE_RE =
  /^\s*(?:the\s+)?(?:owner|boss|manager|seller|business\s+owner|human|real\s+person|talk\s+to\s+(?:the\s+)?(?:owner|seller|boss|manager|human)|speak\s+to\s+(?:the\s+)?(?:owner|seller|boss|manager|human))\s*[!?.]*\s*$/i;

/** True when the customer is asking to speak to the owner/seller or a real person. */
export function isOwnerRequest(text: string | null | undefined): boolean {
  if (!text) return false;
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean || clean.length > 220) return false;
  return OWNER_ACTION_RE.test(clean) || OWNER_WANT_RE.test(clean) || OWNER_STANDALONE_RE.test(clean);
}

export function formatOwnerWaitingReason(nowMs: number = Date.now()): string {
  return `${OWNER_WAITING_PREFIX}${String(Math.max(0, Math.floor(nowMs))).padStart(13, '0')}`;
}

export function parseOwnerWaitingReason(reason: string | null | undefined): number | null {
  if (!reason || !reason.startsWith(OWNER_WAITING_PREFIX)) return null;
  const raw = reason.slice(OWNER_WAITING_PREFIX.length);
  if (!/^\d{1,20}$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export type OwnerChatStatus = 'none' | 'active' | 'waiting';

export function ownerChatStatus(reason: string | null | undefined): OwnerChatStatus {
  if (reason === OWNER_ACTIVE) return 'active';
  if (parseOwnerWaitingReason(reason) !== null) return 'waiting';
  return 'none';
}

export function isOwnerHandoffReason(reason: string | null | undefined): boolean {
  return ownerChatStatus(reason) !== 'none';
}

export function ownerConnectedMessage(businessName: string): string {
  const name = businessName?.trim() || 'the team';
  return `You are now connected with ${name}. The owner will reply right here in this chat shortly. Please share what you need.`;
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

export function ownerQueueRemovedMessage(): string {
  return 'You have been removed from the owner queue. Our AI assistant is back and happy to help you with anything else.';
}
