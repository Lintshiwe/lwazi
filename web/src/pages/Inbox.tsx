import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bot,
  CheckCheck,
  Handshake,
  Image as ImageIcon,
  ListPlus,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  Search,
  Send,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { api, errorMessage } from '../api';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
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

type ComposerKind = 'text' | 'image' | 'video' | 'buttons';

interface ConversationDetail {
  conversation: Conversation;
  messages: Message[];
}

function contactLabel(conversation: Conversation): string {
  if (conversation.contactName) return conversation.contactName;
  if (conversation.contactNumber) return formatPhone(conversation.contactNumber);
  return conversation.chatId;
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
  const [sending, setSending] = useState(false);

  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [assetsLoaded, setAssetsLoaded] = useState(false);
  const [togglingAi, setTogglingAi] = useState(false);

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
    if (composerKind !== 'image' && composerKind !== 'video') return;
    if (assetsLoaded) return;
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
    } else if (composerKind === 'image' || composerKind === 'video') {
      if (!mediaId) {
        setChatError(`Choose a ${composerKind} from your library.`);
        return;
      }
      payload = { type: composerKind, mediaId, text: text.trim() || undefined };
    } else {
      const buttons = buttonInputs.map((value) => value.trim()).filter(Boolean);
      if (buttons.length === 0) {
        setChatError('Add at least one quick-reply option.');
        return;
      }
      payload = { type: 'buttons', buttons, text: text.trim() || undefined };
    }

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
                    : 'When a customer messages your connected WhatsApp number, the chat appears here.'}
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
                    {initials(contactLabel(conversation))}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-ink">
                        {contactLabel(conversation)}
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
                        {conversation.handoff && (
                          <span title="Waiting for a human" className="text-[#b7791f]">
                            <Handshake size={13} />
                          </span>
                        )}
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
                Choose a chat on the left to read the full history, reply with text, photos, videos or
                quick-reply buttons, and capture leads.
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
                  {initials(contactLabel(detail.conversation))}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="truncate text-sm font-semibold text-ink">
                      {contactLabel(detail.conversation)}
                    </h2>
                    {detail.conversation.handoff && <Badge tone="amber">Human handoff</Badge>}
                    {detail.conversation.aiPaused ? (
                      <Badge tone="neutral">AI paused</Badge>
                    ) : (
                      <Badge tone="green">AI active</Badge>
                    )}
                  </div>
                  <p className="truncate text-[11.5px] text-muted">
                    {detail.conversation.contactNumber
                      ? formatPhone(detail.conversation.contactNumber)
                      : detail.conversation.chatId}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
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
                  <strong>Handoff reason:</strong> {detail.conversation.handoffReason}
                </div>
              )}

              {/* Messages */}
              <div
                ref={scrollRef}
                className="chat-wallpaper thin-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 py-5 sm:px-5"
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
                  const isSystem = message.type === 'system';
                  const previous = detail.messages[index - 1];
                  const showDate =
                    !previous ||
                    new Date(previous.createdAt).toDateString() !== new Date(message.createdAt).toDateString();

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
                        <div
                          className={cx(
                            'max-w-[86%] rounded-xl px-3 py-2 text-[13.5px] leading-relaxed shadow-[0_1px_1px_rgba(0,0,0,0.08)] sm:max-w-[72%]',
                            out ? 'bg-[#d9fdd3] text-[#111b21]' : 'bg-white text-[#111b21]'
                          )}
                        >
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
                          {message.body && (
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
                          <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#667781]">
                            <span title={dateTime(message.createdAt)}>{clockTime(message.createdAt)}</span>
                            {out && <CheckCheck size={13} className="text-[#53bdeb]" />}
                          </div>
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
                <div className="mb-2.5 flex flex-wrap gap-1.5">
                  {(
                    [
                      { key: 'text', label: 'Text', icon: MessageSquare },
                      { key: 'image', label: 'Photo', icon: ImageIcon },
                      { key: 'video', label: 'Video', icon: Video },
                      { key: 'buttons', label: 'Buttons', icon: ListPlus },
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

                {(composerKind === 'image' || composerKind === 'video') && (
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
                          No {composerKind === 'image' ? 'photos' : 'videos'} in your media library yet.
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

                <div className="flex items-end gap-2">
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
                          : `Add a caption for the ${composerKind}…`
                    }
                    className="max-h-32 min-h-[42px] flex-1 resize-none py-2.5"
                    aria-label="Reply message"
                  />
                  <Button
                    variant="whatsapp"
                    loading={sending}
                    icon={<Send size={15} />}
                    onClick={() => void sendReply()}
                    className="h-[42px] shrink-0"
                  >
                    Send
                  </Button>
                </div>
                <p className="mt-1.5 hidden text-[11px] text-muted sm:block">
                  Sending manually pauses the AI for this chat so it does not talk over you.
                </p>
              </div>
            </>
          )}
        </section>
      </div>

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
