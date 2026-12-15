import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  FileText,
  Handshake,
  History,
  Image as ImageIcon,
  ListPlus,
  MapPin,
  MessageSquare,
  Mic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Reply,
  Search,
  Send,
  SmilePlus,
  UserPlus,
  UserRound,
  Users,
  Video,
  X,
} from 'lucide-react';
import { api, errorMessage } from '../api';
import {
  Alert,
  Badge,
  Button,
  Field,
  Input,
  Modal,
  Select,
  Spinner,
  Textarea,
  cx,
  useToast,
} from '../components/ui';
import { avatarColor, clockTime, dateTime, formatPhone, initials, timeAgo } from '../lib/format';
import type { Conversation, Lead, MediaAsset, Message } from '../types';

type ComposerKind = 'text' | 'image' | 'video' | 'audio' | 'document' | 'buttons' | 'location' | 'contact';
const MEDIA_KINDS: ComposerKind[] = ['image', 'video', 'audio', 'document'];
const QUICK_REACTIONS = ['👍', '❤️', '😂', '🙏', '🔥'];

interface ConversationDetail {
  conversation: Conversation;
  messages: Message[];
}

interface Reaction {
  emoji: string;
  from: string;
  fromMe?: boolean;
}

interface ReplyTarget {
  wahaMessageId: string;
  preview: string;
  direction: string;
}

function contactLabel(conversation: Conversation): string {
  if (conversation.isGroup) return conversation.contactName || 'WhatsApp group';
  if (conversation.contactName) return conversation.contactName;
  if (conversation.contactNumber) return formatPhone(conversation.contactNumber);
  return conversation.chatId;
}

function ownerChatStatus(reason: string | null | undefined): 'none' | 'active' | 'waiting' | 'pending' {
  if (reason === 'owner_active') return 'active';
  if (reason && reason.startsWith('owner_pending:')) return 'pending';
  if (reason && reason.startsWith('owner_waiting:')) return 'waiting';
  return 'none';
}

function parseMeta(meta: string | null): Record<string, unknown> {
  if (!meta) return {};
  try {
    const parsed = JSON.parse(meta);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function parseReactions(raw: string | null | undefined): Reaction[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const mapped: Array<Reaction | null> = parsed.map((item) => {
        if (!item || typeof item !== 'object') return null;
        const r = item as Record<string, unknown>;
        if (typeof r.emoji !== 'string' || !r.emoji) return null;
        return {
          emoji: r.emoji,
          from: typeof r.from === 'string' ? r.from : 'unknown',
          fromMe: r.fromMe === true,
        };
      });
    return mapped.filter((r): r is Reaction => r !== null);
  } catch {
    return [];
  }
}

function messageOptions(message: Message): Array<{ id?: string; text: string }> {
  const meta = parseMeta(message.meta);
  const options = meta.options;
  if (!Array.isArray(options)) return [];
  return options
    .map((option) => {
      if (typeof option === 'string') return { text: option };
      if (option && typeof option === 'object') {
        const item = option as Record<string, unknown>;
        return {
          id: typeof item.id === 'string' ? item.id : undefined,
          text: typeof item.text === 'string' ? item.text : '',
        };
      }
      return { text: '' };
    })
    .filter((option) => option.text);
}

function AckIcon({ ack }: { ack: string | null }) {
  if (ack === 'PENDING') {
    return (
      <span title="Pending">
        <Clock size={12} className="text-[#667781]" />
      </span>
    );
  }
  if (ack === 'ERROR') {
    return (
      <span title="Failed to send">
        <AlertCircle size={13} className="text-[#c64545]" />
      </span>
    );
  }
  if (ack === 'SERVER') {
    return (
      <span title="Sent">
        <Check size={13} className="text-[#667781]" />
      </span>
    );
  }
  if (ack === 'DEVICE') {
    return (
      <span title="Delivered">
        <CheckCheck size={13} className="text-[#667781]" />
      </span>
    );
  }
  if (ack === 'READ' || ack === 'PLAYED') {
    return (
      <span title={ack === 'PLAYED' ? 'Played' : 'Read'}>
        <CheckCheck size={13} className="text-[#53bdeb]" />
      </span>
    );
  }
  return (
    <span title="Sent">
      <Check size={13} className="text-[#667781]" />
    </span>
  );
}

export function InboxPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('c');

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [listError, setListError] = useState('');

  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [mobileChat, setMobileChat] = useState(Boolean(selectedId));

  const [composerKind, setComposerKind] = useState<ComposerKind>('text');
  const [text, setText] = useState('');
  const [mediaId, setMediaId] = useState('');
  const [buttonInputs, setButtonInputs] = useState<string[]>(['', '', '']);
  const [locationForm, setLocationForm] = useState({ latitude: '', longitude: '', title: '', address: '' });
  const [contactForm, setContactForm] = useState({ name: '', phone: '', org: '' });
  const [sending, setSending] = useState(false);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [reactionPickerFor, setReactionPickerFor] = useState<string | null>(null);
  const [reactingId, setReactingId] = useState<string | null>(null);

  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [assetsLoaded, setAssetsLoaded] = useState(false);
  const [togglingAi, setTogglingAi] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatForm, setNewChatForm] = useState({ phone: '', name: '' });
  const [validating, setValidating] = useState(false);
  const [creatingChat, setCreatingChat] = useState(false);
  const [newChatError, setNewChatError] = useState('');
  const [numberCheck, setNumberCheck] = useState<{ phone: string; numberExists: boolean; chatId?: string | null } | null>(
    null
  );

  const [leadOpen, setLeadOpen] = useState(false);
  const [leadForm, setLeadForm] = useState({ name: '', phone: '', email: '', interest: '', notes: '' });
  const [savingLead, setSavingLead] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);

  const fetchList = useCallback(
    async (silent = false) => {
      try {
        const q = search.trim();
        const res = await api<{ conversations: Conversation[]; unread: number }>(
          `/inbox/conversations${q ? `?q=${encodeURIComponent(q)}` : ''}`
        );
        setConversations(res.conversations);
        setListError('');
      } catch (err) {
        if (!silent) setListError(errorMessage(err));
      } finally {
        if (!silent) setListLoading(false);
      }
    },
    [search]
  );

  const fetchDetail = useCallback(async (id: string, silent = false) => {
    if (!silent) setDetailLoading(true);
    try {
      const res = await api<ConversationDetail>(`/inbox/conversations/${id}`);
      setDetail(res);
      setChatError('');
      setConversations((current) =>
        current.map((item) =>
          item.id === id ? { ...item, unread: 0, lastMessagePreview: res.conversation.lastMessagePreview } : item
        )
      );
    } catch (err) {
      if (!silent) setChatError(errorMessage(err));
    } finally {
      if (!silent) setDetailLoading(false);
    }
  }, []);

  /* Conversation list: debounce search, poll every 5s when visible */
  useEffect(() => {
    const timer = window.setTimeout(() => void fetchList(), search ? 280 : 0);
    return () => window.clearTimeout(timer);
  }, [fetchList, search]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void fetchList(true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [fetchList]);

  /* Selected conversation: load + reset composer */
  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    setMobileChat(true);
    setComposerKind('text');
    setText('');
    setMediaId('');
    setButtonInputs(['', '', '']);
    setLocationForm({ latitude: '', longitude: '', title: '', address: '' });
    setContactForm({ name: '', phone: '', org: '' });
    setReplyTarget(null);
    setReactionPickerFor(null);
    setChatError('');
    void fetchDetail(selectedId);
  }, [selectedId, fetchDetail]);

  /* Poll open conversation */
  useEffect(() => {
    if (!selectedId) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void fetchDetail(selectedId, true);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [selectedId, fetchDetail]);

  /* Load media library on demand */
  useEffect(() => {
    if (!MEDIA_KINDS.includes(composerKind) || assetsLoaded) return;
    api<{ assets: MediaAsset[] }>('/media')
      .then((res) => {
        setAssets(res.assets);
        setAssetsLoaded(true);
      })
      .catch(() => setAssetsLoaded(true));
  }, [composerKind, assetsLoaded]);

  /* Autoscroll messages */
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [detail?.messages.length, selectedId]);

  const openConversation = (id: string) => {
    setSearchParams({ c: id });
    setMobileChat(true);
  };

  const closeMobileChat = () => {
    setMobileChat(false);
    setSearchParams({});
    void fetchList(true);
  };

  const sendReply = async () => {
    if (!detail || sending) return;
    const conversationId = detail.conversation.id;
    let payload: Record<string, unknown>;

    if (composerKind === 'text') {
      if (!text.trim()) {
        setChatError('Type a message first.');
        return;
      }
      payload = { type: 'text', text: text.trim() };
    } else if (MEDIA_KINDS.includes(composerKind)) {
      if (!mediaId) {
        setChatError(`Choose a ${composerKind} from your library.`);
        return;
      }
      payload = { type: composerKind, mediaId, text: text.trim() || undefined };
    } else if (composerKind === 'location') {
      const latitude = Number(locationForm.latitude);
      const longitude = Number(locationForm.longitude);
      if (!locationForm.latitude.trim() || !locationForm.longitude.trim() || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        setChatError('Enter a valid latitude and longitude.');
        return;
      }
      if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
        setChatError('Latitude must be between -90 and 90 and longitude between -180 and 180.');
        return;
      }
      payload = {
        type: 'location',
        latitude,
        longitude,
        title: locationForm.title.trim() || undefined,
        address: locationForm.address.trim() || undefined,
      };
    } else if (composerKind === 'contact') {
      if (!contactForm.name.trim() || !contactForm.phone.trim()) {
        setChatError('Enter a contact name and phone number.');
        return;
      }
      payload = {
        type: 'contact',
        contactName: contactForm.name.trim(),
        contactPhone: contactForm.phone.trim(),
        contactOrg: contactForm.org.trim() || undefined,
      };
    } else {
      const buttons = buttonInputs.map((value) => value.trim()).filter(Boolean);
      if (buttons.length === 0) {
        setChatError('Add at least one quick-reply option.');
        return;
      }
      payload = { type: 'buttons', buttons, text: text.trim() || undefined };
    }

    if (replyTarget?.wahaMessageId) payload.replyTo = replyTarget.wahaMessageId;

    setSending(true);
    setChatError('');
    try {
      const res = await api<{ messages: Message[]; conversation: Conversation }>(
        `/inbox/conversations/${conversationId}/reply`,
        { method: 'POST', json: payload }
      );
      setDetail((current) => {
        if (!current || current.conversation.id !== conversationId) return current;
        const existingIds = new Set(current.messages.map((m) => m.id));
        const fresh = (res.messages || []).filter((m) => !existingIds.has(m.id));
        return {
          conversation: { ...current.conversation, ...res.conversation, unread: 0 },
          messages: [...current.messages, ...fresh],
        };
      });
      setText('');
      setMediaId('');
      setButtonInputs(['', '', '']);
      setLocationForm({ latitude: '', longitude: '', title: '', address: '' });
      setContactForm({ name: '', phone: '', org: '' });
      setReplyTarget(null);
      setComposerKind('text');
      void fetchList(true);
      void fetchDetail(conversationId, true);
    } catch (err) {
      const message = errorMessage(err);
      setChatError(message);
      toast(message, 'error');
    } finally {
      setSending(false);
    }
  };

  const reactToMessage = async (message: Message, emoji: string) => {
    if (!detail || reactingId) return;
    if (!message.wahaMessageId) {
      toast('This message cannot be reacted to', 'error');
      return;
    }
    const conversationId = detail.conversation.id;
    const current = parseReactions(message.reactions);
    const mine = current.find((r) => r.fromMe);
    const nextEmoji = mine?.emoji === emoji ? '' : emoji;
    const next = current.filter((r) => !r.fromMe && r.from !== 'me');
    if (nextEmoji) next.push({ emoji: nextEmoji, from: 'me', fromMe: true });
    const optimistic = JSON.stringify(next);
    const previous = message.reactions;

    setReactingId(message.id);
    setReactionPickerFor(null);
    setDetail((cur) =>
      cur && cur.conversation.id === conversationId
        ? {
            ...cur,
            messages: cur.messages.map((m) => (m.id === message.id ? { ...m, reactions: optimistic } : m)),
          }
        : cur
    );
    try {
      const res = await api<{ message: Message }>(`/inbox/conversations/${conversationId}/reactions`, {
        method: 'POST',
        json: { messageId: message.id, emoji: nextEmoji },
      });
      setDetail((cur) =>
        cur && cur.conversation.id === conversationId
          ? {
              ...cur,
              messages: cur.messages.map((m) =>
                m.id === message.id ? { ...m, reactions: res.message.reactions } : m
              ),
            }
          : cur
      );
    } catch (err) {
      toast(errorMessage(err), 'error');
      setDetail((cur) =>
        cur && cur.conversation.id === conversationId
          ? {
              ...cur,
              messages: cur.messages.map((m) => (m.id === message.id ? { ...m, reactions: previous } : m)),
            }
          : cur
      );
    } finally {
      setReactingId(null);
    }
  };

  const toggleAi = async () => {
    if (!detail || togglingAi) return;
    const conversationId = detail.conversation.id;
    const nextPaused = !detail.conversation.aiPaused;
    setTogglingAi(true);
    setChatError('');
    try {
      const res = await api<{ conversation: Conversation }>(`/inbox/conversations/${conversationId}/ai`, {
        method: 'PATCH',
        json: { paused: nextPaused },
      });
      setDetail((current) =>
        current && current.conversation.id === conversationId
          ? { ...current, conversation: { ...current.conversation, ...res.conversation, unread: 0 } }
          : current
      );
      toast(nextPaused ? 'AI paused — you have taken over this chat' : 'AI resumed for this chat');
      void fetchList(true);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setTogglingAi(false);
    }
  };

  const endOwnerChat = async () => {
    if (!detail || togglingAi) return;
    const conversation = detail.conversation;
    const status = ownerChatStatus(conversation.handoffReason);
    setTogglingAi(true);
    setChatError('');
    try {
      const res = await api<{
        conversation: Conversation;
        nextConversation: Conversation | null;
        queueLength: number;
      }>(`/inbox/conversations/${conversation.id}/owner-chat/end`, { method: 'POST' });
      setDetail((current) =>
        current && current.conversation.id === conversation.id
          ? { ...current, conversation: { ...current.conversation, ...res.conversation, unread: 0 } }
          : current
      );
      if (res.nextConversation) {
        toast('Owner chat ended. The next customer in the queue is now connected.');
      } else if (status === 'waiting') {
        toast('Removed from the owner queue. AI resumed for this chat.');
      } else if (status === 'pending') {
        toast('Session request cancelled. AI resumed for this chat.');
      } else {
        toast('Owner chat ended. AI resumed for this chat.');
      }
      void fetchList(true);
      void fetchDetail(conversation.id, true);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setTogglingAi(false);
    }
  };

  const runImport = async () => {
    if (importing) return;
    setImporting(true);
    try {
      const res = await api<{
        importedMessages: number;
        importedConversations: number;
        skipped: number;
        chatsChecked: number;
      }>('/inbox/import', { method: 'POST', json: { limitChats: 20, limitMessages: 50 } });
      setImportOpen(false);
      toast(
        `Imported ${res.importedMessages} messages across ${res.importedConversations} new chats (${res.skipped} skipped)`
      );
      void fetchList(true);
      if (selectedId) void fetchDetail(selectedId, true);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setImporting(false);
    }
  };

  const openNewChat = () => {
    setNewChatForm({ phone: '', name: '' });
    setNumberCheck(null);
    setNewChatError('');
    setNewChatOpen(true);
  };

  const validateNumber = async () => {
    if (validating) return;
    if (!newChatForm.phone.trim()) {
      setNewChatError('Enter a phone number with country code.');
      return;
    }
    setValidating(true);
    setNewChatError('');
    setNumberCheck(null);
    try {
      const res = await api<{ phone: string; numberExists: boolean; chatId?: string | null; pn?: string | null }>(
        '/inbox/validate-number',
        { method: 'POST', json: { phone: newChatForm.phone.trim() } }
      );
      setNumberCheck({ phone: res.phone, numberExists: res.numberExists, chatId: res.chatId || res.pn || null });
      if (!res.numberExists) setNewChatError('This number is not on WhatsApp.');
    } catch (err) {
      setNewChatError(errorMessage(err));
    } finally {
      setValidating(false);
    }
  };

  const createNewChat = async () => {
    if (creatingChat) return;
    if (!numberCheck?.numberExists) {
      setNewChatError('Check that the number is on WhatsApp first.');
      return;
    }
    setCreatingChat(true);
    setNewChatError('');
    try {
      const res = await api<{ conversation: Conversation; created: boolean }>('/inbox/conversations', {
        method: 'POST',
        json: { phone: newChatForm.phone.trim(), name: newChatForm.name.trim() || undefined },
      });
      setNewChatOpen(false);
      toast(res.created ? 'Chat started' : 'Opened the existing chat');
      await fetchList(true);
      openConversation(res.conversation.id);
    } catch (err) {
      setNewChatError(errorMessage(err));
    } finally {
      setCreatingChat(false);
    }
  };

  const openLeadModal = () => {
    if (!detail) return;
    const conversation = detail.conversation;
    const latest = conversation.leads?.[0];
    setLeadForm({
      name: latest?.name || conversation.contactName || '',
      phone: latest?.phone || (conversation.chatId.includes('@lid') ? '' : conversation.contactNumber || ''),
      email: latest?.email || '',
      interest: latest?.interest || '',
      notes: latest?.notes || '',
    });
    setLeadOpen(true);
  };

  const saveLead = async () => {
    if (!detail) return;
    if (!leadForm.name.trim() && !leadForm.phone.trim()) {
      toast('Add a name or phone number for the lead', 'error');
      return;
    }
    setSavingLead(true);
    try {
      await api<{ lead: Lead }>('/leads', {
        method: 'POST',
        json: {
          name: leadForm.name.trim() || undefined,
          phone: leadForm.phone.trim() || undefined,
          email: leadForm.email.trim() || undefined,
          interest: leadForm.interest.trim() || undefined,
          notes: leadForm.notes.trim() || undefined,
          conversationId: detail.conversation.id,
          source: 'manual',
        },
      });
      setLeadOpen(false);
      toast('Lead saved');
      void fetchDetail(detail.conversation.id, true);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSavingLead(false);
    }
  };

  const handleComposerKey = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendReply();
    }
  };

  const mediaOptions = assets.filter((asset) => asset.kind === composerKind);
  const showTextInput = composerKind !== 'location' && composerKind !== 'contact';

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-medium tracking-[-0.02em] text-ink sm:text-[34px]">
            Inbox
          </h1>
          <p className="mt-1 text-sm text-muted">
            Live WhatsApp conversations. Take over any chat and the AI steps aside until you resume it.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<History size={14} />}
            onClick={() => setImportOpen(true)}
          >
            Import history
          </Button>
          <Button variant="whatsapp" size="sm" icon={<Plus size={14} />} onClick={openNewChat}>
            New chat
          </Button>
        </div>
      </div>

      <div className="flex h-[calc(100dvh-13.5rem)] min-h-[520px] overflow-hidden rounded-2xl border border-line bg-white shadow-soft lg:h-[calc(100dvh-9.5rem)]">
        {/* Conversation list */}
        <aside
          className={cx(
            'flex w-full shrink-0 flex-col border-line lg:flex lg:w-[336px] lg:border-r',
            selectedId && mobileChat ? 'hidden' : 'flex'
          )}
        >
          <div className="border-b border-line p-3.5">
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, number or message…"
                className="pl-9"
                aria-label="Search conversations"
              />
            </div>
          </div>

          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
            {listError && (
              <div className="p-4">
                <Alert tone="error">{listError}</Alert>
              </div>
            )}
            {listLoading && conversations.length === 0 && (
              <div className="flex justify-center py-10">
                <Spinner />
              </div>
            )}
            {!listLoading && conversations.length === 0 && !listError && (
              <div className="px-5 py-10 text-center">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-paper text-muted">
                  <MessageSquare size={20} />
                </div>
                <p className="text-sm font-medium text-ink">
                  {search.trim() ? 'No conversations match your search' : 'No conversations yet'}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {search.trim()
                    ? 'Try a different name, number or keyword.'
                    : 'Start a new chat with a validated number, import recent history from WhatsApp, or wait for a customer to message you.'}
                </p>
              </div>
            )}
            {conversations.map((conversation) => {
              const active = conversation.id === selectedId;
              return (
                <button
                  key={conversation.id}
                  type="button"
                  onClick={() => openConversation(conversation.id)}
                  className={cx(
                    'flex w-full items-start gap-3 border-b border-line-soft px-3.5 py-3 text-left transition',
                    active ? 'bg-paper' : 'bg-white hover:bg-paper/60'
                  )}
                >
                  <span
                    className={cx(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white',
                      avatarColor(conversation.chatId)
                    )}
                  >
                    {conversation.isGroup ? <Users size={16} /> : initials(contactLabel(conversation))}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-ink">
                          {contactLabel(conversation)}
                        </span>
                        {conversation.isGroup && (
                          <span title="WhatsApp group" className="shrink-0 text-muted">
                            <Users size={12} />
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-[10.5px] text-muted">
                        {timeAgo(conversation.lastMessageAt)}
                      </span>
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-muted">
                        {conversation.lastMessagePreview || 'No messages yet'}
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        {ownerChatStatus(conversation.handoffReason) === 'active' ? (
                          <span title="Owner chat active" className="text-[#b25a3d]">
                            <UserRound size={13} />
                          </span>
                        ) : ownerChatStatus(conversation.handoffReason) === 'pending' ? (
                          <span title="Waiting for customer care to accept" className="text-[#b7791f]">
                            <Clock size={13} />
                          </span>
                        ) : ownerChatStatus(conversation.handoffReason) === 'waiting' ? (
                          <span title="Waiting in owner queue" className="text-[#b7791f]">
                            <Clock size={13} />
                          </span>
                        ) : conversation.handoff ? (
                          <span title="Waiting for a human" className="text-[#b7791f]">
                            <Handshake size={13} />
                          </span>
                        ) : null}
                        {conversation.aiPaused && !conversation.handoff && (
                          <span title="AI paused" className="text-muted">
                            <Pause size={12} />
                          </span>
                        )}
                        {conversation.unread > 0 && (
                          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-[10px] font-bold text-[#062b16]">
                            {conversation.unread > 99 ? '99+' : conversation.unread}
                          </span>
                        )}
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Chat panel */}
        <section
          className={cx(
            'min-w-0 flex-1 flex-col lg:flex',
            selectedId && mobileChat ? 'flex' : 'hidden'
          )}
        >
          {!selectedId && (
            <div className="hidden h-full flex-col items-center justify-center gap-3 p-8 text-center lg:flex">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-paper text-muted">
                <MessageSquare size={26} />
              </div>
              <h2 className="font-display text-xl font-medium text-ink">Pick a conversation</h2>
              <p className="max-w-sm text-sm leading-relaxed text-muted">
                Choose a chat on the left to read the full history, reply with text, photos, videos, voice
                notes, documents, locations or contact cards, react to messages and capture leads.
              </p>
            </div>
          )}

          {selectedId && detailLoading && !detail && (
            <div className="flex h-full items-center justify-center">
              <Spinner />
            </div>
          )}

          {selectedId && !detailLoading && !detail && chatError && (
            <div className="p-6">
              <Alert tone="error">{chatError}</Alert>
            </div>
          )}

          {selectedId && detail && (
            <>
              {/* Chat header */}
              <div className="flex items-center gap-3 border-b border-line bg-white px-3.5 py-3 sm:px-5">
                <button
                  type="button"
                  onClick={closeMobileChat}
                  aria-label="Back to conversations"
                  className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink lg:hidden"
                >
                  <ArrowLeft size={18} />
                </button>
                <span
                  className={cx(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white',
                    avatarColor(detail.conversation.chatId)
                  )}
                >
                  {detail.conversation.isGroup ? (
                    <Users size={16} />
                  ) : (
                    initials(contactLabel(detail.conversation))
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="truncate text-sm font-semibold text-ink">
                      {contactLabel(detail.conversation)}
                    </h2>
                    {detail.conversation.isGroup && (
                      <Badge tone="blue">
                        <span className="inline-flex items-center gap-1">
                          <Users size={11} /> Group
                        </span>
                      </Badge>
                    )}
                    {ownerChatStatus(detail.conversation.handoffReason) === 'active' ? (
                      <Badge tone="green">Owner chat active</Badge>
                    ) : ownerChatStatus(detail.conversation.handoffReason) === 'pending' ? (
                      <Badge tone="amber">Request sent to customer care</Badge>
                    ) : ownerChatStatus(detail.conversation.handoffReason) === 'waiting' ? (
                      <Badge tone="amber">In owner queue</Badge>
                    ) : (
                      detail.conversation.handoff && <Badge tone="amber">Human handoff</Badge>
                    )}
                    {ownerChatStatus(detail.conversation.handoffReason) === 'none' &&
                      (detail.conversation.aiPaused ? (
                        <Badge tone="neutral">AI paused</Badge>
                      ) : (
                        <Badge tone="green">AI active</Badge>
                      ))}
                  </div>
                  <p className="truncate text-[11.5px] text-muted">
                    {detail.conversation.isGroup
                      ? 'WhatsApp group chat'
                      : detail.conversation.contactNumber
                        ? formatPhone(detail.conversation.contactNumber)
                        : detail.conversation.chatId}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {ownerChatStatus(detail.conversation.handoffReason) !== 'none' ? (
                    <Button
                      variant="whatsapp"
                      size="sm"
                      loading={togglingAi}
                      icon={<UserRound size={14} />}
                      onClick={endOwnerChat}
                    >
                      <span className="hidden sm:inline">
                        {ownerChatStatus(detail.conversation.handoffReason) === 'waiting'
                          ? 'Remove from queue'
                          : ownerChatStatus(detail.conversation.handoffReason) === 'pending'
                            ? 'Cancel request'
                            : 'End owner chat'}
                      </span>
                    </Button>
                  ) : (
                    <Button
                      variant={detail.conversation.aiPaused ? 'whatsapp' : 'secondary'}
                      size="sm"
                      loading={togglingAi}
                      icon={detail.conversation.aiPaused ? <Play size={14} /> : <Pause size={14} />}
                      onClick={toggleAi}
                    >
                      <span className="hidden sm:inline">
                        {detail.conversation.aiPaused ? 'Resume AI' : 'Pause AI'}
                      </span>
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<UserPlus size={14} />}
                    onClick={openLeadModal}
                  >
                    <span className="hidden md:inline">Save lead</span>
                  </Button>
                  <button
                    type="button"
                    aria-label="Refresh conversation"
                    onClick={() => void fetchDetail(detail.conversation.id)}
                    className="rounded-lg p-2 text-muted transition hover:bg-paper hover:text-ink"
                  >
                    <RefreshCw size={15} />
                  </button>
                </div>
              </div>

              {detail.conversation.handoffReason && detail.conversation.handoff && (
                <div className="border-b border-[#f0e0b5] bg-[#fdf8ea] px-4 py-2 text-xs leading-relaxed text-[#7a5b08]">
                  {ownerChatStatus(detail.conversation.handoffReason) === 'active' ? (
                    <>
                      <strong>Owner chat active.</strong> Replies you send here go straight to the customer
                      without sharing your number. Press <strong>End owner chat</strong> when done to bring
                      in the next customer in the queue.
                    </>
                  ) : ownerChatStatus(detail.conversation.handoffReason) === 'pending' ? (
                    <>
                      <strong>Session request sent to customer care.</strong> The owner received a WhatsApp
                      request on their private number. It becomes active when they reply ACCEPT; you can
                      reply manually here or cancel the request.
                    </>
                  ) : ownerChatStatus(detail.conversation.handoffReason) === 'waiting' ? (
                    <>
                      <strong>Waiting in owner queue.</strong> This customer will be activated and notified
                      automatically when the current owner chat ends.
                    </>
                  ) : (
                    <>
                      <strong>Handoff reason:</strong> {detail.conversation.handoffReason}
                    </>
                  )}
                </div>
              )}

              {/* Messages */}
              <div
                ref={scrollRef}
                className="chat-wallpaper thin-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 py-5 sm:px-5"
                onClick={() => {
                  if (reactionPickerFor) setReactionPickerFor(null);
                }}
              >
                {detail.messages.length === 0 && (
                  <p className="mx-auto max-w-xs rounded-xl bg-white/80 px-4 py-2.5 text-center text-xs leading-relaxed text-muted shadow-soft">
                    No messages in this conversation yet.
                  </p>
                )}
                {detail.messages.map((message, index) => {
                  const out = message.direction === 'out';
                  const options = messageOptions(message);
                  const meta = parseMeta(message.meta);
                  const reactions = parseReactions(message.reactions);
                  const isSystem = message.type === 'system';
                  const previous = detail.messages[index - 1];
                  const showDate =
                    !previous ||
                    new Date(previous.createdAt).toDateString() !== new Date(message.createdAt).toDateString();
                  const senderName =
                    detail.conversation.isGroup && !out
                      ? String(meta.senderName || meta.senderId || '')
                      : '';
                  const lat = Number(meta.latitude);
                  const lng = Number(meta.longitude);
                  const hasLocation = message.type === 'location' && Number.isFinite(lat) && Number.isFinite(lng);
                  const replyPreview = typeof meta.replyPreview === 'string' ? meta.replyPreview : '';
                  const hasReply = Boolean(meta.replyTo || replyPreview);
                  const groupedReactions = Array.from(new Set(reactions.map((r) => r.emoji))).map((emoji) => ({
                    emoji,
                    count: reactions.filter((r) => r.emoji === emoji).length,
                    mine: reactions.some((r) => r.emoji === emoji && r.fromMe),
                  }));
                  const isAudio = message.type === 'audio';
                  const isDocument = message.type === 'document';

                  if (isSystem) {
                    return (
                      <div key={message.id}>
                        {showDate && <DateSeparator value={message.createdAt} />}
                        <div className="mx-auto w-fit max-w-[90%] rounded-full bg-black/5 px-3 py-1 text-center text-[11px] leading-relaxed text-ink-soft">
                          {message.body || meta.error?.toString() || 'System message'}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={message.id}>
                      {showDate && <DateSeparator value={message.createdAt} />}
                      <div className={cx('flex', out ? 'justify-end' : 'justify-start')}>
                        <div className="relative max-w-[86%] sm:max-w-[72%]">
                          <div
                            className={cx(
                              'rounded-xl px-3 py-2 text-[13.5px] leading-relaxed shadow-[0_1px_1px_rgba(0,0,0,0.08)]',
                              out ? 'bg-[#d9fdd3] text-[#111b21]' : 'bg-white text-[#111b21]'
                            )}
                          >
                            {senderName && (
                              <p className="mb-0.5 text-[11px] font-semibold text-brand-dark">{senderName}</p>
                            )}
                            {hasReply && (
                              <div className="mb-1.5 rounded-md border-l-2 border-brand-dark/50 bg-black/[0.045] px-2 py-1 text-[11.5px]">
                                <p className="font-semibold text-ink-soft">Quoted reply</p>
                                <p className="line-clamp-2 text-muted">{replyPreview || 'Message'}</p>
                              </div>
                            )}
                            {(message.type === 'image' || message.type === 'video') && message.mediaUrl && (
                              <div className="mb-1.5 overflow-hidden rounded-lg bg-black/5">
                                {message.type === 'image' ? (
                                  <a href={message.mediaUrl} target="_blank" rel="noreferrer">
                                    <img
                                      src={message.mediaUrl}
                                      alt={message.body || 'Shared image'}
                                      className="max-h-64 w-full object-cover"
                                    />
                                  </a>
                                ) : (
                                  <video src={message.mediaUrl} controls className="max-h-64 w-full" />
                                )}
                              </div>
                            )}
                            {isAudio &&
                              (message.mediaUrl ? (
                                <audio src={message.mediaUrl} controls className="mb-1 h-9 w-full max-w-[260px]" />
                              ) : (
                                <div className="mb-1 flex items-center gap-1.5 text-xs text-ink-soft">
                                  <Mic size={14} /> Voice note
                                </div>
                              ))}
                            {isDocument &&
                              (message.mediaUrl ? (
                                <a
                                  href={message.mediaUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="mb-1.5 flex items-center gap-2 rounded-lg bg-black/[0.055] px-2.5 py-2 text-xs font-medium text-ink transition hover:bg-black/[0.09]"
                                >
                                  <FileText size={18} className="shrink-0 text-[#b25a3d]" />
                                  <span className="min-w-0 truncate">
                                    {String(meta.filename || message.body || 'Document')}
                                  </span>
                                </a>
                              ) : (
                                <div className="mb-1 flex items-center gap-1.5 text-xs text-ink-soft">
                                  <FileText size={14} /> Document
                                </div>
                              ))}
                            {hasLocation && (
                              <a
                                href={`https://www.google.com/maps?q=${lat},${lng}`}
                                target="_blank"
                                rel="noreferrer"
                                className="mb-1.5 block rounded-lg bg-black/[0.055] px-2.5 py-2 text-xs transition hover:bg-black/[0.09]"
                              >
                                <span className="flex items-center gap-1.5 font-semibold text-ink">
                                  <MapPin size={14} className="text-[#b25a3d]" />
                                  {String(meta.title || 'Shared location')}
                                </span>
                                {typeof meta.address === 'string' && meta.address && (
                                  <span className="mt-0.5 block text-muted">{meta.address}</span>
                                )}
                                <span className="mt-0.5 block text-[11px] text-muted">
                                  {lat.toFixed(5)}, {lng.toFixed(5)} · Open in Maps
                                </span>
                              </a>
                            )}
                            {message.type === 'contact' && (
                              <div className="mb-1.5 flex items-start gap-2 rounded-lg bg-black/[0.055] px-2.5 py-2 text-xs">
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#2f5d8a]">
                                  <UserRound size={16} />
                                </span>
                                <span className="min-w-0">
                                  <span className="block truncate font-semibold text-ink">
                                    {String(meta.fullName || message.body || 'Contact')}
                                  </span>
                                  {typeof meta.phoneNumber === 'string' && meta.phoneNumber && (
                                    <span className="block text-muted">{meta.phoneNumber}</span>
                                  )}
                                  {typeof meta.organization === 'string' && meta.organization && (
                                    <span className="block text-muted">{meta.organization}</span>
                                  )}
                                </span>
                              </div>
                            )}
                            {message.body &&
                              !isAudio &&
                              !(isDocument && message.mediaUrl) &&
                              !(message.type === 'contact' && message.body === meta.fullName) &&
                              !(hasLocation && message.body === (meta.title || meta.address || 'Location')) && (
                                <p className="whitespace-pre-wrap break-words">{message.body}</p>
                              )}
                            {options.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {options.map((option, optionIndex) => (
                                  <span
                                    key={`${message.id}-${optionIndex}`}
                                    className={cx(
                                      'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11.5px] font-medium',
                                      out
                                        ? 'border-[#b7dfae] bg-white/70 text-[#0b5c3c]'
                                        : 'border-line bg-paper text-ink-soft'
                                    )}
                                  >
                                    {optionIndex + 1}. {option.text}
                                  </span>
                                ))}
                              </div>
                            )}
                            {message.type === 'poll' && (
                              <span className="mt-1.5 block text-[10.5px] font-medium uppercase tracking-wide text-muted">
                                Poll fallback
                              </span>
                            )}
                            <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-[#667781]">
                              <button
                                type="button"
                                title="React"
                                aria-label="React to message"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setReactionPickerFor((cur) => (cur === message.id ? null : message.id));
                                }}
                                className="rounded-full p-0.5 text-[#667781] transition hover:bg-black/10 hover:text-ink"
                              >
                                <SmilePlus size={13} />
                              </button>
                              {message.wahaMessageId && (
                                <button
                                  type="button"
                                  title="Reply"
                                  aria-label="Reply to message"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setReplyTarget({
                                      wahaMessageId: message.wahaMessageId || '',
                                      preview: message.body || `[${message.type}]`,
                                      direction: message.direction,
                                    });
                                  }}
                                  className="rounded-full p-0.5 text-[#667781] transition hover:bg-black/10 hover:text-ink"
                                >
                                  <Reply size={13} />
                                </button>
                              )}
                              <span title={dateTime(message.createdAt)}>{clockTime(message.createdAt)}</span>
                              {out && <AckIcon ack={message.ack} />}
                            </div>
                          </div>

                          {groupedReactions.length > 0 && (
                            <div className={cx('mt-1 flex flex-wrap gap-1', out ? 'justify-end' : 'justify-start')}>
                              {groupedReactions.map((r) => (
                                <button
                                  key={r.emoji}
                                  type="button"
                                  disabled={reactingId === message.id}
                                  title={r.mine ? 'Remove your reaction' : 'React with this'}
                                  onClick={() => void reactToMessage(message, r.emoji)}
                                  className={cx(
                                    'inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[11px] shadow-soft transition',
                                    r.mine
                                      ? 'border-brand-dark/30 bg-brand-soft text-brand-deep'
                                      : 'border-line bg-white text-ink-soft hover:bg-paper'
                                  )}
                                >
                                  <span>{r.emoji}</span>
                                  {r.count > 1 && <span className="text-[10px] font-semibold">{r.count}</span>}
                                </button>
                              ))}
                            </div>
                          )}

                          {reactionPickerFor === message.id && (
                            <div
                              className={cx(
                                'absolute bottom-full z-10 mb-1 flex items-center gap-0.5 rounded-full border border-line bg-white px-2 py-1 shadow-lift',
                                out ? 'right-0' : 'left-0'
                              )}
                              onClick={(event) => event.stopPropagation()}
                            >
                              {QUICK_REACTIONS.map((emoji) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  aria-label={`React with ${emoji}`}
                                  disabled={reactingId === message.id}
                                  onClick={() => void reactToMessage(message, emoji)}
                                  className="rounded-full px-1.5 py-0.5 text-base transition hover:scale-125 hover:bg-paper"
                                >
                                  {emoji}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {chatError && (
                <div className="border-t border-line bg-white px-3.5 pt-3">
                  <Alert tone="error">{chatError}</Alert>
                </div>
              )}

              {/* Composer */}
              <div className="border-t border-line bg-white p-3 sm:p-4">
                {replyTarget && (
                  <div className="mb-2.5 flex items-start justify-between gap-2 rounded-lg border-l-2 border-brand-dark bg-paper px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">
                        Replying to {replyTarget.direction === 'out' ? 'your message' : 'the customer'}
                      </p>
                      <p className="truncate text-muted">{replyTarget.preview}</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Cancel reply"
                      onClick={() => setReplyTarget(null)}
                      className="rounded p-0.5 text-muted hover:bg-card hover:text-ink"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                <div className="mb-2.5 flex flex-wrap gap-1.5">
                  {(
                    [
                      { key: 'text', label: 'Text', icon: MessageSquare },
                      { key: 'image', label: 'Photo', icon: ImageIcon },
                      { key: 'video', label: 'Video', icon: Video },
                      { key: 'audio', label: 'Voice', icon: Mic },
                      { key: 'document', label: 'Document', icon: FileText },
                      { key: 'buttons', label: 'Buttons', icon: ListPlus },
                      { key: 'location', label: 'Location', icon: MapPin },
                      { key: 'contact', label: 'Contact', icon: UserRound },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setComposerKind(tab.key);
                        setChatError('');
                      }}
                      className={cx(
                        'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition',
                        composerKind === tab.key
                          ? 'bg-ink text-canvas'
                          : 'bg-paper text-ink-soft hover:bg-card'
                      )}
                    >
                      <tab.icon size={14} />
                      {tab.label}
                    </button>
                  ))}
                </div>

                {MEDIA_KINDS.includes(composerKind) && (
                  <div className="mb-2.5">
                    {mediaOptions.length > 0 ? (
                      <Select
                        value={mediaId}
                        onChange={(event) => setMediaId(event.target.value)}
                        aria-label={`Choose ${composerKind}`}
                      >
                        <option value="">Choose a {composerKind} from your library…</option>
                        {mediaOptions.map((asset) => (
                          <option key={asset.id} value={asset.id}>
                            {asset.caption || asset.originalName}
                            {asset.tags ? ` — ${asset.tags}` : ''}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-line bg-paper/60 px-3 py-2 text-xs text-muted">
                        <span>
                          No {composerKind === 'audio' ? 'voice notes' : composerKind === 'document' ? 'documents' : `${composerKind}s`} in your media library yet.
                        </span>
                        <Link to="/app/media" className="font-semibold text-brand-dark hover:underline">
                          Upload media
                        </Link>
                      </div>
                    )}
                  </div>
                )}

                {composerKind === 'buttons' && (
                  <div className="mb-2.5 grid gap-2 sm:grid-cols-3">
                    {buttonInputs.map((value, index) => (
                      <Input
                        key={index}
                        value={value}
                        maxLength={20}
                        onChange={(event) => {
                          const next = [...buttonInputs];
                          next[index] = event.target.value;
                          setButtonInputs(next);
                        }}
                        placeholder={`Button ${index + 1}`}
                        aria-label={`Quick-reply button ${index + 1}`}
                      />
                    ))}
                  </div>
                )}

                {composerKind === 'location' && (
                  <div className="mb-2.5 grid gap-2 sm:grid-cols-2">
                    <Input
                      value={locationForm.latitude}
                      onChange={(event) => setLocationForm({ ...locationForm, latitude: event.target.value })}
                      placeholder="Latitude, e.g. -26.2041"
                      aria-label="Latitude"
                      inputMode="decimal"
                    />
                    <Input
                      value={locationForm.longitude}
                      onChange={(event) => setLocationForm({ ...locationForm, longitude: event.target.value })}
                      placeholder="Longitude, e.g. 28.0473"
                      aria-label="Longitude"
                      inputMode="decimal"
                    />
                    <Input
                      value={locationForm.title}
                      onChange={(event) => setLocationForm({ ...locationForm, title: event.target.value })}
                      placeholder="Place name (optional)"
                      aria-label="Location title"
                      maxLength={200}
                    />
                    <Input
                      value={locationForm.address}
                      onChange={(event) => setLocationForm({ ...locationForm, address: event.target.value })}
                      placeholder="Address (optional)"
                      aria-label="Location address"
                      maxLength={300}
                    />
                  </div>
                )}

                {composerKind === 'contact' && (
                  <div className="mb-2.5 grid gap-2 sm:grid-cols-3">
                    <Input
                      value={contactForm.name}
                      onChange={(event) => setContactForm({ ...contactForm, name: event.target.value })}
                      placeholder="Contact name"
                      aria-label="Contact name"
                      maxLength={120}
                    />
                    <Input
                      value={contactForm.phone}
                      onChange={(event) => setContactForm({ ...contactForm, phone: event.target.value })}
                      placeholder="+27 82 123 4567"
                      aria-label="Contact phone"
                      maxLength={40}
                    />
                    <Input
                      value={contactForm.org}
                      onChange={(event) => setContactForm({ ...contactForm, org: event.target.value })}
                      placeholder="Business (optional)"
                      aria-label="Contact business"
                      maxLength={120}
                    />
                  </div>
                )}

                <div className="flex items-end gap-2">
                  {showTextInput && (
                    <Textarea
                      value={text}
                      onChange={(event) => setText(event.target.value)}
                      onKeyDown={handleComposerKey}
                      rows={1}
                      maxLength={4000}
                      placeholder={
                        composerKind === 'buttons'
                          ? 'Message above the buttons (optional)…'
                          : composerKind === 'text'
                            ? 'Type a reply… (Enter to send, Shift+Enter for a new line)'
                            : composerKind === 'audio'
                              ? 'Optional follow-up text after the voice note…'
                              : `Add a caption for the ${composerKind}…`
                      }
                      className="max-h-32 min-h-[42px] flex-1 resize-none py-2.5"
                      aria-label="Reply message"
                    />
                  )}
                  <Button
                    variant="whatsapp"
                    loading={sending}
                    icon={<Send size={15} />}
                    onClick={() => void sendReply()}
                    className={cx('h-[42px] shrink-0', !showTextInput && 'ml-auto')}
                  >
                    Send
                  </Button>
                </div>
                <p className="mt-1.5 hidden text-[11px] text-muted sm:block">
                  Sending manually pauses the AI for this chat so it does not talk over you. Reply with the
                  quote or reaction buttons on any message.
                </p>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Lead modal */}
      <Modal
        open={leadOpen}
        onClose={() => setLeadOpen(false)}
        title="Save lead"
        description="Capture this customer's details so you can follow up and export them later."
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name">
              <Input
                value={leadForm.name}
                onChange={(event) => setLeadForm({ ...leadForm, name: event.target.value })}
                placeholder="Customer name"
                maxLength={120}
              />
            </Field>
            <Field label="Phone">
              <Input
                value={leadForm.phone}
                onChange={(event) => setLeadForm({ ...leadForm, phone: event.target.value })}
                placeholder="+27 82 123 4567"
                maxLength={40}
              />
            </Field>
            <Field label="Email" className="sm:col-span-2">
              <Input
                type="email"
                value={leadForm.email}
                onChange={(event) => setLeadForm({ ...leadForm, email: event.target.value })}
                placeholder="customer@example.com"
                maxLength={160}
              />
            </Field>
            <Field label="Interested in" className="sm:col-span-2">
              <Input
                value={leadForm.interest}
                onChange={(event) => setLeadForm({ ...leadForm, interest: event.target.value })}
                placeholder="e.g. Fade haircut, beard trim"
                maxLength={200}
              />
            </Field>
            <Field label="Notes" className="sm:col-span-2">
              <Textarea
                value={leadForm.notes}
                onChange={(event) => setLeadForm({ ...leadForm, notes: event.target.value })}
                placeholder="Preferred time, budget, anything useful for follow-up."
                maxLength={1000}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setLeadOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={savingLead} onClick={() => void saveLead()}>
              Save lead
            </Button>
          </div>
        </div>
      </Modal>

      {/* Import history modal */}
      <Modal
        open={importOpen}
        onClose={() => {
          if (!importing) setImportOpen(false);
        }}
        title="Import WhatsApp history"
        description="Pull recent chats and messages from your linked WhatsApp account into this inbox."
      >
        <div className="space-y-4">
          <Alert tone="info">
            Lwazi imports up to 20 recent chats and the latest 50 messages per chat from WAHA. Existing messages
            are skipped, so it is safe to run again later. Your WhatsApp session must be connected.
          </Alert>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={importing} onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={importing} icon={<History size={15} />} onClick={() => void runImport()}>
              Import history
            </Button>
          </div>
        </div>
      </Modal>

      {/* New chat modal */}
      <Modal
        open={newChatOpen}
        onClose={() => {
          if (!validating && !creatingChat) setNewChatOpen(false);
        }}
        title="New WhatsApp chat"
        description="Confirm the number is on WhatsApp before starting the conversation."
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone number" hint="Include the country code, e.g. +27 82 123 4567">
              <Input
                value={newChatForm.phone}
                onChange={(event) => {
                  setNewChatForm({ ...newChatForm, phone: event.target.value });
                  setNumberCheck(null);
                  setNewChatError('');
                }}
                placeholder="+27 82 123 4567"
                maxLength={40}
                disabled={validating || creatingChat}
              />
            </Field>
            <Field label="Name (optional)">
              <Input
                value={newChatForm.name}
                onChange={(event) => setNewChatForm({ ...newChatForm, name: event.target.value })}
                placeholder="Customer or group contact"
                maxLength={120}
                disabled={validating || creatingChat}
              />
            </Field>
          </div>

          {newChatError && <Alert tone="error">{newChatError}</Alert>}
          {numberCheck?.numberExists && (
            <Alert tone="success">
              This number is on WhatsApp{numberCheck.chatId ? ` (${numberCheck.chatId})` : ''}. You can start the
              chat now.
            </Alert>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={validating || creatingChat} onClick={() => setNewChatOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              loading={validating}
              onClick={() => void validateNumber()}
              disabled={!newChatForm.phone.trim() || creatingChat}
            >
              Check number
            </Button>
            <Button
              variant="whatsapp"
              loading={creatingChat}
              disabled={!numberCheck?.numberExists || validating}
              icon={<MessageSquare size={14} />}
              onClick={() => void createNewChat()}
            >
              Start chat
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function DateSeparator({ value }: { value: string }) {
  const date = new Date(value);
  const today = new Date();
  const label =
    date.toDateString() === today.toDateString()
      ? 'Today'
      : date.toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <div className="my-3 flex justify-center">
      <span className="rounded-full bg-white/85 px-3 py-1 text-[10.5px] font-medium uppercase tracking-wide text-muted shadow-soft">
        {label}
      </span>
    </div>
  );
}
