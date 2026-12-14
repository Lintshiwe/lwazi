import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  Circle,
  Handshake,
  Inbox,
  MessageCircle,
  Settings2,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { api, errorMessage } from '../api';
import { ConnectPanel } from '../components/ConnectPanel';
import {
  Alert,
  Badge,
  Button,
  Card,
  cx,
  EmptyState,
  PageLoader,
  useToast,
} from '../components/ui';
import { useAuth } from '../context';
import type { DashboardData } from '../types';
import { avatarColor, initials, timeAgo } from '../lib/format';

const MODEL_LABELS: Record<string, string> = {
  'nvidia/nemotron-3.5-lightning-30b-a3b': 'Nemotron 3.5 Lightning 30B',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning': 'Nemotron 3 Nano Omni 30B',
  'mistralai/mistral-large-4-1t-a52b': 'Mistral Large 4',
  'moonshotai/kimi-k3.1-pro': 'Kimi K3.1 Pro',
};

export function DashboardPage() {
  const { tenant, setTenant } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (silent = true) => {
    try {
      const next = await api<DashboardData>('/dashboard');
      setData(next);
      setError(null);
    } catch (err) {
      if (!silent) setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 15000);
    const onVisible = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const handleStatusChange = useCallback(
    (status: string) => {
      if (tenant && tenant.settings.wahaStatus !== status) {
        setTenant({ ...tenant, settings: { ...tenant.settings, wahaStatus: status } });
      }
      void load();
    },
    [tenant, setTenant, load]
  );

  if (loading && !data) return <PageLoader label="Loading your dashboard…" />;
  if (error && !data) {
    return (
      <div className="space-y-4">
        <Alert>{error}</Alert>
        <Button onClick={() => void load(false)}>Try again</Button>
      </div>
    );
  }
  if (!data || !tenant) return null;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = tenant.ownerName?.split(' ')[0];
  const doneCount = data.setup.checklist.filter((item) => item.done).length;
  const progress = Math.round((doneCount / data.setup.checklist.length) * 100);
  const connected = data.connection.status === 'WORKING';

  const stats = [
    {
      label: 'Conversations',
      value: data.stats.conversations,
      sub: `${data.stats.newConversations} new in 24h`,
      icon: Users,
      tone: 'bg-paper text-ink',
    },
    {
      label: 'Inbound messages',
      value: data.stats.inbound24h,
      sub: 'Last 24 hours',
      icon: MessageCircle,
      tone: 'bg-brand-soft text-brand-dark',
    },
    {
      label: 'Leads captured',
      value: data.stats.leads,
      sub: `${data.stats.newLeads} awaiting follow-up`,
      icon: UserPlus,
      tone: 'bg-[#fbf3dd] text-[#8a6508]',
    },
    {
      label: 'Human handoffs',
      value: data.stats.handoffs,
      sub: data.stats.unread > 0 ? `${data.stats.unread} unread messages` : 'Inbox is up to date',
      icon: Handshake,
      tone: 'bg-[#f8ece7] text-coral',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-dark">
            {tenant.businessName}
          </div>
          <h1 className="mt-1.5 font-display text-[32px] font-medium leading-tight tracking-[-0.025em] text-ink sm:text-[38px]">
            {greeting}
            {firstName ? `, ${firstName}` : ''}.
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            {connected
              ? 'Your assistant is live on WhatsApp. Here is what is happening today.'
              : 'Connect your WhatsApp number to start answering customers automatically.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/app/inbox"
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-medium text-ink shadow-soft transition hover:border-[#cfc6bb] hover:bg-paper"
          >
            <Inbox size={16} />
            Open inbox
            {data.stats.unread > 0 && (
              <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#062b16]">
                {data.stats.unread}
              </span>
            )}
          </Link>
        </div>
      </div>

      {/* Onboarding reminder */}
      {!data.setup.complete && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#f0e0b5] bg-[#fdf8ea] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#8a6508] shadow-soft">
              <Sparkles size={17} />
            </div>
            <div>
              <div className="text-sm font-semibold text-[#5f4607]">Finish setting up your assistant</div>
              <div className="mt-0.5 text-[13px] leading-relaxed text-[#7d641f]">
                You are on step {data.setup.step} of 4. Complete the wizard to get the best answers from day one.
              </div>
            </div>
          </div>
          <Link
            to="/onboarding"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-canvas transition hover:bg-[#2b2b28]"
          >
            Continue setup <ArrowRight size={15} />
          </Link>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label} padding="sm" className="relative overflow-hidden p-4 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="text-[12.5px] font-medium text-muted">{stat.label}</div>
              <div className={cx('flex h-8 w-8 items-center justify-center rounded-lg', stat.tone)}>
                <stat.icon size={15} />
              </div>
            </div>
            <div className="mt-2 font-display text-[34px] font-medium leading-none tracking-[-0.02em] text-ink">
              {stat.value}
            </div>
            <div className="mt-2 text-[11.5px] leading-snug text-muted">{stat.sub}</div>
          </Card>
        ))}
      </div>

      {/* Connection + Setup */}
      <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-medium text-ink">WhatsApp connection</h2>
            <Link
              to="/app/settings"
              className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-ink"
            >
              Advanced settings <ArrowUpRight size={13} />
            </Link>
          </div>
          <ConnectPanel onStatusChange={handleStatusChange} />
          {connected && (
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: 'Knowledge entries', href: '/app/knowledge', action: 'Add FAQ or pricing' },
                { label: 'Media library', href: '/app/media', action: 'Upload photos & videos' },
                { label: 'Leads', href: '/app/leads', action: 'Review captured leads' },
              ]
                .filter((item) => item.href)
                .map((item) => (
                  <Link
                    key={item.label}
                    to={item.href!}
                    className="group flex items-center justify-between gap-2 rounded-xl border border-line bg-white px-4 py-3 text-sm shadow-soft transition hover:border-[#cfc6bb]"
                  >
                    <div>
                      <div className="font-medium text-ink">{item.label}</div>
                      <div className="text-xs text-muted">{item.action}</div>
                    </div>
                    <ArrowUpRight size={15} className="text-muted transition group-hover:text-brand-dark" />
                  </Link>
                ))}
            </div>
          )}
        </section>

        <div className="space-y-5">
          {/* Setup checklist */}
          <Card>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-medium text-ink">Setup checklist</h2>
                <p className="mt-0.5 text-xs text-muted">
                  {doneCount} of {data.setup.checklist.length} complete
                </p>
              </div>
              {progress === 100 ? (
                <Badge tone="green">All done</Badge>
              ) : (
                <span className="font-display text-2xl text-ink">{progress}%</span>
              )}
            </div>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-paper">
              <div
                className="h-full rounded-full bg-brand-dark transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
            <ul className="mt-4 space-y-2.5">
              {data.setup.checklist.map((item) => (
                <li key={item.key} className="flex items-center gap-2.5 text-sm">
                  {item.done ? (
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-dark text-white">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  ) : (
                    <Circle size={20} className="shrink-0 text-[#cfc6bb]" />
                  )}
                  <span className={item.done ? 'text-muted line-through decoration-line' : 'font-medium text-ink'}>
                    {item.label}
                  </span>
                </li>
              ))}
            </ul>
            {!data.setup.complete && (
              <Link
                to="/onboarding"
                className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-paper px-4 py-2.5 text-sm font-medium text-ink transition hover:border-[#cfc6bb] hover:bg-card"
              >
                Open setup wizard <ArrowRight size={15} />
              </Link>
            )}
          </Card>

          {/* AI card */}
          <Card>
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-wa text-brand">
                <Bot size={19} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[15px] font-semibold text-ink">AI assistant</h3>
                  <Badge tone={data.ai.enabled && data.ai.hasKey ? 'green' : 'amber'}>
                    {!data.ai.enabled ? 'Paused' : data.ai.hasKey ? 'Active' : 'Needs API key'}
                  </Badge>
                </div>
                <p className="mt-1 break-words text-[13px] leading-relaxed text-muted">
                  Model: <span className="font-medium text-ink-soft">{MODEL_LABELS[data.ai.model] || data.ai.model}</span>
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Link
                    to="/app/settings"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-paper px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-card"
                  >
                    <Settings2 size={13} /> Configure AI
                  </Link>
                  {!data.ai.hasKey && (
                    <button
                      type="button"
                      onClick={() => {
                        toast('Add your NVIDIA API key in Settings → AI assistant', 'info');
                        navigate('/app/settings');
                      }}
                      className="text-xs font-medium text-brand-dark underline decoration-brand/40 underline-offset-4 hover:decoration-brand-dark"
                    >
                      Add a key
                    </button>
                  )}
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Recent conversations */}
      <Card padding="none" className="overflow-hidden">
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-display text-xl font-medium text-ink">Recent conversations</h2>
            <p className="mt-0.5 text-xs text-muted">Latest WhatsApp chats across your business</p>
          </div>
          <Link
            to="/app/inbox"
            className="inline-flex items-center gap-1 text-xs font-medium text-ink-soft hover:text-ink"
          >
            View all <ArrowRight size={13} />
          </Link>
        </div>
        {data.recentConversations.length === 0 ? (
          <div className="p-5 sm:p-6">
            <EmptyState
              icon={<MessageCircle size={20} />}
              title="No conversations yet"
              description={
                connected
                  ? 'Once a customer messages your WhatsApp number, the conversation will appear here and in your inbox.'
                  : 'Connect your WhatsApp number above, then message it from another phone to see the AI in action.'
              }
            />
          </div>
        ) : (
          <ul className="divide-y divide-line-soft">
            {data.recentConversations.map((conversation) => {
              const name = conversation.contactName || conversation.contactNumber || conversation.chatId.split('@')[0];
              return (
                <li key={conversation.id}>
                  <button
                    type="button"
                    onClick={() => navigate(`/app/inbox?c=${conversation.id}`)}
                    className={cx(
                      'flex w-full items-center gap-3.5 px-5 py-3.5 text-left transition hover:bg-paper/60 sm:px-6',
                      conversation.unread > 0 && 'bg-brand-soft/40'
                    )}
                  >
                    <div
                      className={cx(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white',
                        avatarColor(conversation.chatId)
                      )}
                    >
                      {initials(name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-ink">{name}</span>
                        {conversation.handoff && <Badge tone="amber">Needs human</Badge>}
                        {conversation.aiPaused && !conversation.handoff && <Badge tone="neutral">AI paused</Badge>}
                      </div>
                      <p className="mt-0.5 truncate text-[13px] text-muted">
                        {conversation.lastMessagePreview || 'No messages yet'}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="text-[11px] text-muted">{timeAgo(conversation.lastMessageAt)}</span>
                      {conversation.unread > 0 && (
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-[10px] font-bold text-[#062b16]">
                          {conversation.unread}
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
