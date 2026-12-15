import type { Conversation, MediaAsset, Tenant, TenantSettings } from '@prisma/client';
import { db } from '../db';
import { chatIsSupported, phoneFromChatId } from '../types';
import { generateAiReply, resolveTenantNvidiaKey, type AiHistoryMessage, type AiReply, type CapturedLead } from './ai';
import { extractWahaMessageId, sendOutbound, type OutboundContent } from './delivery';
import { syncLeadLabel } from './labels';
import { resolveMenuSelection, type MenuButton } from './menu';
import {
  OWNER_ACTIVE,
  OWNER_PENDING_PREFIX,
  OWNER_WAITING_PREFIX,
  formatOwnerCareRequest,
  formatOwnerPendingReason,
  formatOwnerWaitingReason,
  isOwnerRequest,
  ownerAcceptedClientMessage,
  ownerActivatedMessage,
  ownerChatStatus,
  ownerConnectedMessage,
  ownerDeclinedConfirmation,
  ownerDeclinedMessage,
  ownerDeclinedWithNextConfirmation,
  ownerEndedConfirmation,
  ownerEndedMessage,
  ownerEndedWithNextConfirmation,
  ownerNoActiveSessionMessage,
  ownerPendingInstructionMessage,
  ownerPendingMessage,
  ownerQueueRemovedMessage,
  ownerStartedConfirmation,
  ownerWaitingMessage,
  parseOwnerCareCommand,
} from './owner-relay';
import { getOwnerRelayConfig, type OwnerRelayConfig } from './owner-relay-store';
import { waha, type WahaSession } from './waha';
import { mapImportedType, normalizeAck, previewForType } from './wa-extras';

interface TenantContext {
  tenant: Tenant;
  settings: TenantSettings;
}

export async function findTenantBySession(sessionName: string): Promise<TenantContext | null> {
  if (!sessionName) return null;
  const settings = await db.tenantSettings.findUnique({
    where: { wahaSession: sessionName },
    include: { tenant: true },
  });
  if (!settings?.tenant) return null;
  const { tenant, ...rest } = settings;
  return { tenant, settings: rest };
}

function extractChatId(payload: any): string | null {
  const candidates = [
    payload?.from,
    payload?.chatId,
    payload?.key?.remoteJid,
    payload?._data?.key?.remoteJid,
    payload?._data?.from,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.length > 0) return c;
  }
  return null;
}

function extractContactName(payload: any): string | null {
  const candidates = [
    payload?._data?.pushName,
    payload?.pushName,
    payload?.notifyName,
    payload?._data?.notifyName,
    payload?._data?.sender?.pushName,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim().slice(0, 80);
  }
  return null;
}

/** Pull readable text out of text messages, captions, button replies and list replies. */
export function extractInboundBody(payload: any): string {
  const d = payload?._data || {};
  const msg = d.message || payload?.message || {};
  const candidates = [
    payload?.body,
    payload?.text,
    payload?.caption,
    msg.buttonsResponseMessage?.selectedDisplayText,
    msg.buttonsResponseMessage?.selectedButtonId,
    msg.listResponseMessage?.title,
    msg.listResponseMessage?.singleSelectReply?.selectedRowId,
    msg.templateButtonReplyMessage?.selectedDisplayText,
    d.buttonsResponseMessage?.selectedDisplayText,
    d.listResponseMessage?.title,
    d.message?.conversation,
    d.message?.extendedTextMessage?.text,
    d.message?.imageMessage?.caption,
    d.message?.videoMessage?.caption,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 0) return c.trim();
  }
  return '';
}

async function upsertConversation(
  tenantId: string,
  chatId: string,
  contactName: string | null,
  isGroup = chatId.endsWith('@g.us')
): Promise<Conversation> {
  const contactNumber = isGroup || chatId.endsWith('@lid') ? null : phoneFromChatId(chatId);
  const safeName = isGroup ? null : contactName;
  return db.conversation.upsert({
    where: { tenantId_chatId: { tenantId, chatId } },
    create: {
      tenantId,
      chatId,
      contactName: safeName,
      contactNumber,
      isGroup,
      lastMessageAt: new Date(),
    },
    update: {
      ...(isGroup ? { isGroup: true } : {}),
      ...(safeName ? { contactName: safeName } : {}),
      ...(contactNumber ? { contactNumber } : {}),
    },
  });
}

async function loadHistory(conversationId: string): Promise<AiHistoryMessage[]> {
  const rows = await db.message.findMany({
    where: { conversationId, type: { not: 'system' } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 16,
    select: { direction: true, type: true, body: true },
  });
  return rows.reverse();
}

async function saveCapturedLead(
  tenantId: string,
  conversationId: string,
  lead: CapturedLead,
  fallbackPhone: string | null
): Promise<void> {
  try {
    const existing = await db.lead.findFirst({
      where: { tenantId, conversationId, status: { notIn: ['won', 'lost'] } },
      orderBy: { createdAt: 'desc' },
    });
    const data = {
      name: lead.name?.slice(0, 160) || undefined,
      phone: lead.phone?.slice(0, 60) || fallbackPhone || undefined,
      email: lead.email?.slice(0, 200) || undefined,
      interest: lead.interest?.slice(0, 400) || undefined,
    };
    if (existing) {
      await db.lead.update({
        where: { id: existing.id },
        data: {
          ...(data.name ? { name: data.name } : {}),
          ...(data.phone ? { phone: data.phone } : {}),
          ...(data.email ? { email: data.email } : {}),
          ...(data.interest ? { interest: data.interest, notes: data.interest } : {}),
        },
      });
    } else {
      await db.lead.create({
        data: {
          tenantId,
          conversationId,
          name: data.name || null,
          phone: data.phone || null,
          email: data.email || null,
          interest: data.interest || null,
          notes: data.interest || null,
          source: 'ai',
          status: 'new',
        },
      });
      void syncLeadLabel(tenantId, conversationId, 'new');
    }
  } catch (err) {
    console.warn(`[bot] Could not save captured lead: ${(err as Error).message}`);
  }
}

function mediaFromAsset(asset: MediaAsset): NonNullable<OutboundContent['media']> {
  return {
    mediaId: asset.id,
    url: asset.url,
    mimetype: asset.mimetype,
    filename: asset.filename,
    kind:
      asset.kind === 'video' || asset.kind === 'audio' || asset.kind === 'document'
        ? asset.kind
        : 'image',
    caption: asset.caption || undefined,
  };
}

function chooseMediaList(
  aiMediaIds: string[],
  aiMediaId: string | null,
  userText: string,
  media: MediaAsset[]
): MediaAsset[] {
  const byId = new Map(media.map((item) => [item.id, item]));
  const explicit: MediaAsset[] = [];
  const addExplicit = (id: string | null | undefined) => {
    const found = id ? byId.get(id.trim()) : undefined;
    if (found && !explicit.some((item) => item.id === found.id)) explicit.push(found);
  };
  for (const id of aiMediaIds || []) addExplicit(id);
  addExplicit(aiMediaId);
  if (explicit.length > 0) return explicit.slice(0, 8);

  const lower = userText.toLowerCase();
  const visualIntent =
    /(photo|picture|pic|image|video|clip|voice|audio|note|pdf|document|brochure|file|show me|view|see the|see all|menu|catalog|catalogue|price list|gallery|range)/i;
  if (!visualIntent.test(lower)) return [];

  const wantsAll =
    /\b(all|every|everything|range|catalog|catalogue|gallery|list of)\b.{0,40}\b(image|photo|picture|pic|product|item|menu|range)\b/i.test(
      lower
    ) ||
    /^\s*(images?|photos?|pictures?|pics?|gallery|all images?)\s*[!?.]*\s*$/i.test(lower) ||
    (/\b(all|every|everything)\b/i.test(lower) && /(image|photo|picture|pic)/i.test(lower));

  const tagMatches = media.filter((m) => {
    if (!m.tags) return false;
    return m.tags
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .some((t) => t.length > 2 && lower.includes(t));
  });
  if (tagMatches.length > 0 && !wantsAll) return tagMatches.slice(0, 6);
  if (wantsAll || tagMatches.length === 0) {
    if (wantsAll) {
      const visuals = media.filter(
        (m) => (m.kind === 'image' || m.kind === 'video') && !/(^|,\s*)logo(\s*,|$)/i.test(m.tags || '')
      );
      if (visuals.length > 0) return visuals.slice(0, 8);
    }
  }
  return tagMatches.slice(0, 6);
}

async function runAiTurn(params: {
  tenant: Tenant;
  settings: TenantSettings;
  conversation: Conversation;
  chatId: string;
  userText: string;
  history: AiHistoryMessage[];
}): Promise<void> {
  const { tenant, settings, conversation, chatId, userText, history } = params;
  const sessionName = settings.wahaSession;

  const [knowledge, media] = await Promise.all([
    db.knowledgeEntry.findMany({ where: { tenantId: tenant.id }, orderBy: { createdAt: 'asc' } }),
    db.mediaAsset.findMany({ where: { tenantId: tenant.id }, orderBy: { createdAt: 'desc' } }),
  ]);

  let ai: AiReply;
  try {
    ai = await generateAiReply({ tenant, settings, knowledge, media, history, incomingText: userText });
  } catch (err) {
    console.error(`[bot] AI failure for tenant ${tenant.id}: ${(err as Error).message}`);
    const canHandoff = settings.handoffEnabled;
    ai = {
      reply: canHandoff
        ? "Sorry, I couldn't answer that automatically. Let me connect you with a team member who can help."
        : "Sorry, I couldn't answer that right now. Please try again in a moment.",
      buttons: canHandoff ? [{ id: 'talk_to_owner', text: 'Talk to Owner' }] : [],
      mediaId: null,
      mediaIds: [],
      handoff: canHandoff,
      handoffReason: `AI error: ${(err as Error).message}`.slice(0, 280),
    };
  }

  let buttons: MenuButton[] = ai.buttons;
  if (ai.handoff && settings.handoffEnabled) {
    const withoutHuman = buttons.filter((b) => !/human|agent|person|owner|seller/i.test(b.text)).slice(0, 2);
    buttons = [...withoutHuman, { id: 'talk_to_owner', text: 'Talk to Owner' }];
  } else if (ai.handoff && !settings.handoffEnabled) {
    buttons = buttons.slice(0, 3);
  }

  const selectedMedia = chooseMediaList(ai.mediaIds || [], ai.mediaId, userText, media);
  const content: OutboundContent = {
    text: ai.reply.trim(),
    media: selectedMedia.length === 1 ? mediaFromAsset(selectedMedia[0]) : null,
    mediaList: selectedMedia.length > 1 ? selectedMedia.map(mediaFromAsset) : null,
    buttons,
    menuHeader: settings.menuHeader,
    menuFooter: settings.menuFooter,
  };

  let deliveryFailed = false;
  try {
    await sendOutbound({
      tenantId: tenant.id,
      conversationId: conversation.id,
      chatId,
      session: sessionName,
      content,
      humanize: true,
    });
  } catch (err) {
    deliveryFailed = true;
    console.error(`[bot] Delivery failed for conversation ${conversation.id}: ${(err as Error).message}`);
    await db.message
      .create({
        data: {
          tenantId: tenant.id,
          conversationId: conversation.id,
          direction: 'out',
          type: 'system',
          body: `Reply could not be delivered: ${(err as Error).message}`.slice(0, 240),
          meta: JSON.stringify({ error: true }),
        },
      })
      .catch(() => undefined);
  }

  if (!deliveryFailed && ai.handoff && settings.handoffEnabled) {
    await db.conversation
      .update({
        where: { id: conversation.id },
        data: {
          handoff: true,
          handoffReason: ai.handoffReason || 'Customer needs human assistance',
          aiPaused: true,
        },
      })
      .catch(() => undefined);
  }

  if (ai.captureLead) {
    const fallbackPhone = conversation.contactNumber || (chatId.endsWith('@lid') ? null : phoneFromChatId(chatId));
    await saveCapturedLead(tenant.id, conversation.id, ai.captureLead, fallbackPhone);
  }
}

function digitsOnly(value: string | null | undefined): string {
  return String(value || '').replace(/\D/g, '');
}

function ownerCareChatId(ownerPhone: string): string {
  return `${digitsOnly(ownerPhone)}@c.us`;
}

function clientLabel(conversation: Conversation): string {
  if (conversation.contactName) return conversation.contactName;
  if (conversation.contactNumber) return conversation.contactNumber;
  return 'WhatsApp customer';
}

function isOwnerCareSender(ownerPhone: string | null, chatId: string): boolean {
  if (!ownerPhone) return false;
  const digits = digitsOnly(phoneFromChatId(chatId));
  return Boolean(digits && digits === digitsOnly(ownerPhone));
}

async function sendOwnerCareRaw(session: string, chatId: string, text: string): Promise<boolean> {
  try {
    await waha.sendText(session, chatId, text);
    return true;
  } catch (err) {
    console.warn(`[owner-relay] WhatsApp message to customer care failed: ${(err as Error).message}`);
    return false;
  }
}

async function sendOwnerCareByPhone(session: string, ownerPhone: string, text: string): Promise<boolean> {
  return sendOwnerCareRaw(session, ownerCareChatId(ownerPhone), text);
}

async function sendOwnerNotice(
  tenantId: string,
  conversationId: string,
  chatId: string,
  session: string,
  text: string
): Promise<void> {
  try {
    await sendOutbound({
      tenantId,
      conversationId,
      chatId,
      session,
      content: { text },
      humanize: true,
    });
  } catch (err) {
    console.error(`[owner-relay] Notice failed for conversation ${conversationId}: ${(err as Error).message}`);
    await db.message
      .create({
        data: {
          tenantId,
          conversationId,
          direction: 'out',
          type: 'system',
          body: `Message could not be delivered: ${(err as Error).message}`.slice(0, 240),
          meta: JSON.stringify({ error: true, ownerRelay: true }),
        },
      })
      .catch(() => undefined);
  }
}

async function offerOwnerCareRequest(
  tenant: Tenant,
  settings: TenantSettings,
  conversation: Conversation,
  relay: OwnerRelayConfig
): Promise<void> {
  if (!relay.enabled || !relay.ownerWhatsApp) return;
  await sendOwnerCareByPhone(
    settings.wahaSession,
    relay.ownerWhatsApp,
    formatOwnerCareRequest({
      businessName: tenant.businessName,
      clientLabel: clientLabel(conversation),
      clientNumber: conversation.contactNumber,
      preview: conversation.lastMessagePreview,
    })
  );
}

/**
 * Put a customer into the owner relay queue. Only one customer per tenant is
 * connected to the owner at a time; extra requests wait in FIFO order.
 * When a private customer-care WhatsApp number is enabled, the front customer
 * is offered to that number first and waits for an ACCEPT reply.
 */
const ownerRelayLocks = new Map<string, Promise<unknown>>();

function withOwnerRelayLock<T>(tenantId: string, task: () => Promise<T>): Promise<T> {
  const previous = ownerRelayLocks.get(tenantId) || Promise.resolve();
  const run = previous.catch(() => undefined).then(task);
  ownerRelayLocks.set(tenantId, run);
  return run;
}

export function handleOwnerChatRequest(params: {
  tenant: Tenant;
  settings: TenantSettings;
  conversation: Conversation;
  chatId: string;
}): Promise<Conversation> {
  return withOwnerRelayLock(params.tenant.id, () => handleOwnerChatRequestCore(params));
}

async function handleOwnerChatRequestCore(params: {
  tenant: Tenant;
  settings: TenantSettings;
  conversation: Conversation;
  chatId: string;
}): Promise<Conversation> {
  const { tenant, settings, conversation, chatId } = params;
  const currentStatus = ownerChatStatus(conversation.handoffReason);
  if (currentStatus === 'active' || currentStatus === 'pending') return conversation;

  const relay = getOwnerRelayConfig(tenant.id);
  const active = await db.conversation.findFirst({
    where: {
      tenantId: tenant.id,
      id: { not: conversation.id },
      handoff: true,
      handoffReason: OWNER_ACTIVE,
    },
  });
  const pending = await db.conversation.findFirst({
    where: {
      tenantId: tenant.id,
      id: { not: conversation.id },
      handoff: true,
      handoffReason: { startsWith: OWNER_PENDING_PREFIX },
    },
  });

  if (!active && !pending) {
    if (relay.enabled && relay.ownerWhatsApp) {
      const updated = await db.conversation.update({
        where: { id: conversation.id },
        data: {
          handoff: true,
          handoffReason: formatOwnerPendingReason(),
          aiPaused: true,
          pendingMenu: null,
        },
      });
      await sendOwnerNotice(
        tenant.id,
        updated.id,
        chatId,
        settings.wahaSession,
        ownerPendingMessage()
      );
      await offerOwnerCareRequest(tenant, settings, updated, relay);
      return updated;
    }

    const updated = await db.conversation.update({
      where: { id: conversation.id },
      data: {
        handoff: true,
        handoffReason: OWNER_ACTIVE,
        aiPaused: true,
        pendingMenu: null,
      },
    });
    await sendOwnerNotice(
      tenant.id,
      updated.id,
      chatId,
      settings.wahaSession,
      ownerConnectedMessage(tenant.businessName)
    );
    return updated;
  }

  // Keep an existing queue position if the customer texts again while waiting.
  const waitingReason =
    currentStatus === 'waiting' && conversation.handoffReason
      ? conversation.handoffReason
      : formatOwnerWaitingReason();
  const updated = await db.conversation.update({
    where: { id: conversation.id },
    data: {
      handoff: true,
      handoffReason: waitingReason,
      aiPaused: true,
      pendingMenu: null,
    },
  });
  const waitingAhead = await db.conversation.count({
    where: {
      tenantId: tenant.id,
      handoff: true,
      handoffReason: { startsWith: OWNER_WAITING_PREFIX, lte: waitingReason },
    },
  });
  await sendOwnerNotice(
    tenant.id,
    updated.id,
    chatId,
    settings.wahaSession,
    ownerWaitingMessage(Math.max(1, waitingAhead + (pending ? 1 : 0)), tenant.businessName)
  );
  return updated;
}

export interface EndOwnerChatResult {
  conversation: Conversation;
  nextConversation: Conversation | null;
  queueLength: number;
}

/**
 * End or remove a customer from the owner chat. If an active or pending slot is
 * freed, the next waiting customer is offered/activated automatically. AI replies
 * resume for the customer whose owner session ended.
 */
export async function endOwnerChat(
  tenantId: string,
  conversationId: string
): Promise<EndOwnerChatResult | null> {
  const conversation = await db.conversation.findFirst({
    where: { id: conversationId, tenantId },
  });
  if (!conversation) return null;

  const [tenant, settings] = await Promise.all([
    db.tenant.findUnique({ where: { id: tenantId } }),
    db.tenantSettings.findUnique({ where: { tenantId } }),
  ]);
  const status = ownerChatStatus(conversation.handoffReason);
  const updated = await db.conversation.update({
    where: { id: conversation.id },
    data: { aiPaused: false, handoff: false, handoffReason: null, pendingMenu: null },
  });

  let nextConversation: Conversation | null = null;
  if (status !== 'none' && settings) {
    const message =
      status === 'waiting'
        ? ownerQueueRemovedMessage()
        : status === 'pending'
          ? ownerDeclinedMessage()
          : ownerEndedMessage();
    await sendOwnerNotice(tenantId, updated.id, updated.chatId, settings.wahaSession, message);
  }

  if ((status === 'active' || status === 'pending') && settings) {
    const next = await db.conversation.findFirst({
      where: {
        tenantId,
        id: { not: conversation.id },
        handoff: true,
        handoffReason: { startsWith: OWNER_WAITING_PREFIX },
      },
      orderBy: { handoffReason: 'asc' },
    });
    if (next) {
      const relay = getOwnerRelayConfig(tenantId);
      if (relay.enabled && relay.ownerWhatsApp) {
        nextConversation = await db.conversation.update({
          where: { id: next.id },
          data: {
            handoff: true,
            handoffReason: formatOwnerPendingReason(),
            aiPaused: true,
            unread: { increment: 1 },
            pendingMenu: null,
          },
        });
        await sendOwnerNotice(
          tenantId,
          nextConversation.id,
          nextConversation.chatId,
          settings.wahaSession,
          ownerPendingMessage()
        );
        await offerOwnerCareRequest(tenant!, settings, nextConversation, relay);
      } else {
        nextConversation = await db.conversation.update({
          where: { id: next.id },
          data: {
            handoff: true,
            handoffReason: OWNER_ACTIVE,
            aiPaused: true,
            unread: { increment: 1 },
            pendingMenu: null,
          },
        });
        await sendOwnerNotice(
          tenantId,
          nextConversation.id,
          nextConversation.chatId,
          settings.wahaSession,
          ownerActivatedMessage(tenant?.businessName || 'the owner')
        );
      }
    }
  }

  const queueLength = await db.conversation.count({
    where: {
      tenantId,
      handoff: true,
      handoffReason: { startsWith: OWNER_WAITING_PREFIX },
    },
  });
  return { conversation: updated, nextConversation, queueLength };
}

/**
 * Handle inbound WhatsApp messages from the configured owner/customer-care number:
 * ACCEPT / DECLINE session requests, END an active chat, or relay text replies to
 * the active client. The client never sees the owner's private number.
 */
function handleOwnerCareInbound(params: {
  tenant: Tenant;
  settings: TenantSettings;
  chatId: string;
  body: string;
  hasMedia: boolean;
}): Promise<void> {
  return withOwnerRelayLock(params.tenant.id, () => handleOwnerCareInboundCore(params));
}

async function handleOwnerCareInboundCore(params: {
  tenant: Tenant;
  settings: TenantSettings;
  chatId: string;
  body: string;
  hasMedia: boolean;
}): Promise<void> {
  const { tenant, settings, chatId } = params;
  const session = settings.wahaSession;
  const body = (params.body || '').trim();

  if (!body) {
    if (params.hasMedia) {
      await sendOwnerCareRaw(
        session,
        chatId,
        'Please send text replies here. For photos, voice notes or documents, open the Lwazi dashboard Inbox for this client.'
      );
    }
    return;
  }

  const pending = await db.conversation.findFirst({
    where: {
      tenantId: tenant.id,
      handoff: true,
      handoffReason: { startsWith: OWNER_PENDING_PREFIX },
    },
    orderBy: { handoffReason: 'asc' },
  });
  const active = await db.conversation.findFirst({
    where: { tenantId: tenant.id, handoff: true, handoffReason: OWNER_ACTIVE },
  });
  const command = parseOwnerCareCommand(body);

  if (command === 'accept') {
    if (!pending) {
      await sendOwnerCareRaw(
        session,
        chatId,
        active
          ? 'A session is already active. Type your reply here, or reply END to finish it.'
          : ownerNoActiveSessionMessage()
      );
      return;
    }
    const started = await db.conversation.update({
      where: { id: pending.id },
      data: { handoff: true, handoffReason: OWNER_ACTIVE, aiPaused: true, pendingMenu: null },
    });
    await sendOwnerNotice(
      tenant.id,
      started.id,
      started.chatId,
      session,
      ownerAcceptedClientMessage(tenant.businessName)
    );
    await sendOwnerCareRaw(session, chatId, ownerStartedConfirmation(clientLabel(started)));
    return;
  }

  if (command === 'decline') {
    if (!pending) {
      await sendOwnerCareRaw(
        session,
        chatId,
        active
          ? 'There is no pending request to decline. A session is already active. Type your reply here, or reply END to finish it.'
          : 'There is no pending client request right now.'
      );
      return;
    }
    const res = await endOwnerChat(tenant.id, pending.id);
    await sendOwnerCareRaw(
      session,
      chatId,
      res?.nextConversation ? ownerDeclinedWithNextConfirmation() : ownerDeclinedConfirmation()
    );
    return;
  }

  if (command === 'end') {
    if (!active) {
      await sendOwnerCareRaw(
        session,
        chatId,
        pending ? ownerPendingInstructionMessage() : ownerNoActiveSessionMessage()
      );
      return;
    }
    const res = await endOwnerChat(tenant.id, active.id);
    await sendOwnerCareRaw(
      session,
      chatId,
      res?.nextConversation ? ownerEndedWithNextConfirmation() : ownerEndedConfirmation()
    );
    return;
  }

  if (active) {
    try {
      await sendOutbound({
        tenantId: tenant.id,
        conversationId: active.id,
        chatId: active.chatId,
        session,
        content: { text: body },
        humanize: true,
      });
    } catch (err) {
      console.error(`[owner-relay] Owner reply failed: ${(err as Error).message}`);
      await db.message
        .create({
          data: {
            tenantId: tenant.id,
            conversationId: active.id,
            direction: 'out',
            type: 'system',
            body: `Reply could not be delivered: ${(err as Error).message}`.slice(0, 240),
            meta: JSON.stringify({ error: true, ownerRelay: true }),
          },
        })
        .catch(() => undefined);
      await sendOwnerCareRaw(
        session,
        chatId,
        'Your message could not be delivered to the client. Please try again or use the dashboard Inbox.'
      );
    }
    return;
  }

  if (pending) {
    await sendOwnerCareRaw(session, chatId, ownerPendingInstructionMessage());
    return;
  }
  await sendOwnerCareRaw(session, chatId, ownerNoActiveSessionMessage());
}

/** Handle a WAHA `message` webhook (inbound customer message). */
export async function handleInboundMessage(sessionName: string, payload: any): Promise<void> {
  if (!payload) return;
  if (payload.fromMe === true || payload._data?.key?.fromMe === true) return;

  const ctx = await findTenantBySession(sessionName);
  if (!ctx) return;
  const { tenant, settings } = ctx;

  const chatId = extractChatId(payload);
  if (!chatId || !chatIsSupported(chatId, settings.groupsEnabled)) return;
  const isGroup = chatId.endsWith('@g.us');

  const ownerRelayConfig = getOwnerRelayConfig(tenant.id);
  if (
    !isGroup &&
    ownerRelayConfig.enabled &&
    isOwnerCareSender(ownerRelayConfig.ownerWhatsApp, chatId)
  ) {
    await handleOwnerCareInbound({
      tenant,
      settings,
      chatId,
      body: extractInboundBody(payload),
      hasMedia: Boolean(payload.hasMedia),
    });
    return;
  }

  const wahaMessageId = extractWahaMessageId(payload);
  if (wahaMessageId) {
    const duplicate = await db.message
      .findUnique({ where: { tenantId_wahaMessageId: { tenantId: tenant.id, wahaMessageId } } })
      .catch(() => null);
    if (duplicate) return;
  }

  const body = extractInboundBody(payload);
  const rawType = String(payload.type || payload._data?.type || 'text').toLowerCase();
  const mappedType = mapImportedType(rawType, Boolean(payload.hasMedia));
  const mediaKind = ['image', 'video', 'audio', 'document'].includes(mappedType) ? mappedType : null;
  const inboundType =
    mediaKind || ['location', 'contact', 'poll'].includes(mappedType) ? mediaKind || mappedType : 'text';
  const contactName = extractContactName(payload);
  const conversation = await upsertConversation(tenant.id, chatId, contactName, isGroup);
  const inboundMeta: Record<string, unknown> = { rawType: rawType.slice(0, 40) };
  if (isGroup) {
    const participant = payload.participant || payload.author || payload._data?.key?.participant || payload._data?.participant;
    if (typeof participant === 'string' && participant) inboundMeta.senderId = participant;
    if (contactName) inboundMeta.senderName = contactName;
  }
  if (inboundType === 'location') {
    const loc = payload._data?.message?.locationMessage || payload.location || payload;
    const lat = Number(loc.degreesLatitude ?? loc.latitude);
    const lng = Number(loc.degreesLongitude ?? loc.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      inboundMeta.latitude = lat;
      inboundMeta.longitude = lng;
    }
    if (typeof loc.name === 'string') inboundMeta.title = loc.name;
    if (typeof loc.address === 'string') inboundMeta.address = loc.address;
  }
  const history = conversation.aiPaused || conversation.handoff ? [] : await loadHistory(conversation.id);

  try {
    await db.message.create({
      data: {
        tenantId: tenant.id,
        conversationId: conversation.id,
        direction: 'in',
        type: inboundType,
        body:
          body ||
          (mediaKind
            ? `[${mediaKind}]`
            : inboundType === 'location'
              ? '[location]'
              : inboundType === 'contact'
                ? '[contact card]'
                : null),
        wahaMessageId,
        meta: JSON.stringify(inboundMeta),
      },
    });
  } catch (err) {
    // Unique constraint race (duplicate webhook delivery) — stop silently.
    if ((err as { code?: string }).code === 'P2002') return;
    throw err;
  }

  const preview = previewForType(inboundType, body);
  const updated = await db.conversation.update({
    where: { id: conversation.id },
    data: {
      lastMessageAt: new Date(),
      lastMessagePreview: preview,
      unread: { increment: 1 },
    },
  });

  const currentOwnerStatus = ownerChatStatus(updated.handoffReason);
  if (!isGroup && currentOwnerStatus === 'active') {
    const relay = getOwnerRelayConfig(tenant.id);
    if (relay.enabled && relay.ownerWhatsApp) {
      const label = clientLabel(updated);
      const forwarded = body
        ? `Client (${label}): ${body}`
        : `Client (${label}) sent a ${inboundType} message. Open the Lwazi Inbox to view it and reply, or ask them to type a message.`;
      await sendOwnerCareByPhone(settings.wahaSession, relay.ownerWhatsApp, forwarded);
    }
    return;
  }

  const selected = resolveMenuSelection(body, updated.pendingMenu);
  const isManualPause =
    updated.aiPaused && !updated.handoff && ownerChatStatus(updated.handoffReason) === 'none';
  if (
    !isGroup &&
    settings.handoffEnabled &&
    !isManualPause &&
    (isOwnerRequest(body) || (selected ? isOwnerRequest(selected) : false))
  ) {
    await handleOwnerChatRequest({ tenant, settings, conversation: updated, chatId });
    return;
  }

  if (!settings.aiEnabled || updated.aiPaused || updated.handoff) return;

  const userText =
    selected ||
    body ||
    (mediaKind
      ? `The customer sent a ${mediaKind === 'audio' ? 'voice note' : mediaKind === 'document' ? 'document' : mediaKind} with no text. Confirm you received it and ask how you can help.`
      : inboundType === 'location'
        ? 'The customer shared a location pin. Ask how you can help with that location.'
        : inboundType === 'contact'
          ? 'The customer shared a contact card. Ask how you can help.'
          : 'The customer sent a message with no readable text. Politely ask them to type their question.');

  await runAiTurn({
    tenant,
    settings,
    conversation: updated,
    chatId,
    userText,
    history,
  });
}

/** Handle a WAHA `poll.vote` webhook. */
export async function handlePollVote(sessionName: string, body: any): Promise<void> {
  const ctx = await findTenantBySession(sessionName);
  if (!ctx) return;
  const { tenant, settings } = ctx;

  const data = body?.payload || body || {};
  const vote = data.vote || body?.vote;
  if (!vote || vote.fromMe === true) return;
  const chatId: string | undefined = vote.from || data.from;
  if (!chatId || !chatIsSupported(chatId, settings.groupsEnabled)) return;
  const selectedOptions: string[] = Array.isArray(vote.selectedOptions) ? vote.selectedOptions : [];
  const option = (selectedOptions[0] || '').trim();
  if (!option) return;

  const conversation = await upsertConversation(tenant.id, chatId, null);

  // A `message` webhook with the same vote text may arrive too — avoid double replies.
  const recentDuplicate = await db.message.findFirst({
    where: {
      tenantId: tenant.id,
      conversationId: conversation.id,
      direction: 'in',
      body: option,
      createdAt: { gte: new Date(Date.now() - 15_000) },
    },
    orderBy: { createdAt: 'desc' },
  });
  if (recentDuplicate) return;

  const history = conversation.aiPaused || conversation.handoff ? [] : await loadHistory(conversation.id);

  await db.message
    .create({
      data: {
        tenantId: tenant.id,
        conversationId: conversation.id,
        direction: 'in',
        type: 'poll',
        body: option,
        meta: JSON.stringify({ pollId: data.poll?.id || body?.poll?.id || null }),
      },
    })
    .catch(() => undefined);

  const updated = await db.conversation.update({
    where: { id: conversation.id },
    data: {
      lastMessageAt: new Date(),
      lastMessagePreview: option.slice(0, 160),
      unread: { increment: 1 },
    },
  });

  const selected = resolveMenuSelection(option, updated.pendingMenu) || option;
  const isGroup = chatId.endsWith('@g.us');
  const isManualPause =
    updated.aiPaused && !updated.handoff && ownerChatStatus(updated.handoffReason) === 'none';
  if (!isGroup && settings.handoffEnabled && !isManualPause && isOwnerRequest(selected)) {
    await handleOwnerChatRequest({ tenant, settings, conversation: updated, chatId });
    return;
  }

  if (!settings.aiEnabled || updated.aiPaused || updated.handoff) return;

  await runAiTurn({
    tenant,
    settings,
    conversation: updated,
    chatId,
    userText: selected,
    history,
  });
}

/** Handle WAHA `session.status` webhook — keeps the dashboard in sync. */
export async function handleSessionStatus(sessionName: string, body: any): Promise<void> {
  const ctx = await findTenantBySession(sessionName);
  if (!ctx) return;

  const status = body?.payload?.status || body?.status || body?.payload?.data?.status;
  const me = body?.me || body?.payload?.me || body?.payload?.data?.me;
  const update: Partial<TenantSettings> = {};

  if (typeof status === 'string' && status.trim()) {
    update.wahaStatus = status.trim().toUpperCase();
  }
  if (me && typeof me === 'object') {
    if (typeof me.id === 'string' && me.id) {
      update.wahaPhone = phoneFromChatId(me.id) || me.id.slice(0, 40);
    }
    if (typeof me.pushName === 'string' && me.pushName.trim()) {
      update.wahaPushName = me.pushName.trim().slice(0, 80);
    }
  }
  if (Object.keys(update).length === 0) return;

  await db.tenantSettings.update({ where: { id: ctx.settings.id }, data: update });
  invalidateSessionStateCache(ctx.tenant.id);
  console.log(`[webhook] session ${sessionName} -> ${update.wahaStatus || 'unchanged'}`);
}

/** Handle WAHA `message.ack` webhook — stores read receipt state on outbound messages. */
export async function handleMessageAck(sessionName: string, body: any): Promise<void> {
  const ctx = await findTenantBySession(sessionName);
  if (!ctx) return;
  const data = body?.payload || body || {};
  const id =
    extractWahaMessageId(data) ||
    (typeof data.id === 'string' ? data.id : typeof data._data?.id === 'string' ? data._data.id : null);
  const ack = normalizeAck(data.ack, data.ackName);
  if (!id || !ack) return;
  await db.message
    .updateMany({
      where: { tenantId: ctx.tenant.id, wahaMessageId: id, direction: 'out' },
      data: { ack, ackUpdatedAt: new Date() },
    })
    .catch(() => undefined);
}

interface StoredReaction {
  emoji: string;
  from: string;
  fromMe?: boolean;
}

/** Handle WAHA `message.reaction` webhook — keeps reactions in sync on the target message. */
export async function handleMessageReaction(sessionName: string, body: any): Promise<void> {
  const ctx = await findTenantBySession(sessionName);
  if (!ctx) return;
  const payload = body?.payload || body || {};
  const reaction = payload.reaction || {};
  const targetId: string | undefined = reaction.messageId || payload.messageId || payload.replyTo;
  if (!targetId) return;
  const emoji = typeof reaction.text === 'string' ? reaction.text.trim().slice(0, 24) : '';
  const from = String(payload.participant || payload.from || payload.chatId || 'unknown');
  const fromMe = payload.fromMe === true;

  const message = await db.message
    .findUnique({ where: { tenantId_wahaMessageId: { tenantId: ctx.tenant.id, wahaMessageId: targetId } } })
    .catch(() => null);
  if (!message) return;

  let reactions: StoredReaction[] = [];
  try {
    const parsed = JSON.parse(message.reactions || '[]');
    if (Array.isArray(parsed)) reactions = parsed as StoredReaction[];
  } catch {
    reactions = [];
  }
  reactions = reactions.filter((r) => r.from !== from);
  if (emoji) reactions.push({ emoji, from, ...(fromMe ? { fromMe: true } : {}) });

  await db.message
    .update({ where: { id: message.id }, data: { reactions: JSON.stringify(reactions) } })
    .catch(() => undefined);
}

export async function handleWahaWebhook(body: any): Promise<void> {
  const event = body?.event;
  const sessionName = body?.session;
  if (!event || !sessionName) return;

  if (event === 'message' || event === 'message.any') {
    await handleInboundMessage(sessionName, body.payload || body);
  } else if (event === 'session.status') {
    await handleSessionStatus(sessionName, body);
  } else if (event === 'poll.vote') {
    await handlePollVote(sessionName, body);
  } else if (event === 'message.ack') {
    await handleMessageAck(sessionName, body);
  } else if (event === 'message.reaction') {
    await handleMessageReaction(sessionName, body);
  }
}

export interface LiveSessionState {
  status: string;
  phone: string | null;
  pushName: string | null;
  engine?: string;
}

const sessionStateCache = new Map<string, { at: number; state: LiveSessionState }>();
const SESSION_STATE_TTL_MS = 2500;

/** Drop the short-lived live status cache after explicit connect/restart/disconnect actions. */
export function invalidateSessionStateCache(tenantId?: string): void {
  if (tenantId) sessionStateCache.delete(tenantId);
  else sessionStateCache.clear();
}

/**
 * Query WAHA for the live session status and persist it. Returns STOPPED if unknown.
 * Results are cached briefly and the WAHA call has a short timeout so dashboard
 * polling never piles up when the gateway is busy or restarting.
 */
export async function refreshSessionState(
  tenantId: string,
  settings: TenantSettings
): Promise<LiveSessionState> {
  const cached = sessionStateCache.get(tenantId);
  if (cached && Date.now() - cached.at < SESSION_STATE_TTL_MS) return cached.state;

  let session: WahaSession | null = null;
  try {
    session = await waha.getSession(settings.wahaSession, 4000);
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status !== 404) {
      console.warn(`[waha] status check failed for ${settings.wahaSession}: ${(err as Error).message}`);
    }
  }

  const liveStatus = session?.status || 'STOPPED';
  const me = session?.me;
  let phone = settings.wahaPhone;
  let pushName = settings.wahaPushName;
  if (me && typeof me === 'object') {
    if (typeof me.id === 'string' && me.id) phone = phoneFromChatId(me.id) || me.id.slice(0, 40);
    if (typeof me.pushName === 'string' && me.pushName.trim()) pushName = me.pushName.trim().slice(0, 80);
  }

  if (liveStatus !== settings.wahaStatus || phone !== settings.wahaPhone || pushName !== settings.wahaPushName) {
    await db.tenantSettings
      .update({
        where: { tenantId },
        data: { wahaStatus: liveStatus, wahaPhone: phone || null, wahaPushName: pushName || null },
      })
      .catch(() => undefined);
  }

  const state: LiveSessionState = { status: liveStatus, phone, pushName, engine: session?.engine };
  sessionStateCache.set(tenantId, { at: Date.now(), state });
  return state;
}

export function hasNvidiaAccess(settings: TenantSettings): boolean {
  return Boolean(resolveTenantNvidiaKey(settings));
}
