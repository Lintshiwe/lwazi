import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  Building2,
  Check,
  KeyRound,
  LayoutTemplate,
  LogOut,
  MessageCircle,
  MessageSquareText,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Tags,
  UserRound,
  Users,
} from 'lucide-react';
import { api, errorMessage } from '../api';
import { useAuth } from '../context';
import type {
  AiModelsResponse,
  Button,
  DayHours,
  IndustryTemplate,
  Tenant,
} from '../types';
import {
  Alert,
  Badge,
  Button as UiButton,
  Card,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Textarea,
  Toggle,
  cx,
  useToast,
} from '../components/ui';
import { ConnectPanel } from '../components/ConnectPanel';
import { HoursEditor, IndustrySelect, WelcomeButtonsEditor, hoursForTenant } from '../components/editors';
import { TIMEZONES, daySummary } from '../lib/format';

type Section = 'business' | 'whatsapp' | 'ai' | 'welcome' | 'templates' | 'account';

const SECTIONS: Array<{ key: Section; label: string; icon: typeof Building2 }> = [
  { key: 'business', label: 'Business', icon: Building2 },
  { key: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { key: 'ai', label: 'AI assistant', icon: Bot },
  { key: 'welcome', label: 'Welcome menu', icon: MessageSquareText },
  { key: 'templates', label: 'Templates', icon: LayoutTemplate },
  { key: 'account', label: 'Account', icon: UserRound },
];

export function SettingsPage() {
  const { tenant, setTenant, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [section, setSection] = useState<Section>('business');

  if (!tenant) return null;

  return (
    <div>
      <PageHeader
        title="Settings"
        subtitle="Manage your business profile, WhatsApp connection, AI assistant and welcome menu."
      />

      <div className="mb-6 flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {SECTIONS.map((item) => {
          const Icon = item.icon;
          const active = section === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setSection(item.key)}
              className={cx(
                'inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium transition',
                active
                  ? 'bg-ink text-canvas shadow-soft'
                  : 'border border-line bg-white text-ink-soft hover:border-ink/20 hover:text-ink'
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {section === 'business' && <BusinessSection tenant={tenant} onTenant={setTenant} />}
      {section === 'whatsapp' && <WhatsAppSection tenant={tenant} onTenant={setTenant} />}
      {section === 'ai' && <AiSection tenant={tenant} onTenant={setTenant} />}
      {section === 'welcome' && <WelcomeSection tenant={tenant} onTenant={setTenant} />}
      {section === 'templates' && (
        <TemplatesSection
          tenant={tenant}
          onApplied={(next) => {
            setTenant(next);
            toast('Template applied to your knowledge base and welcome menu', 'success');
          }}
        />
      )}
      {section === 'account' && (
        <Card className="max-w-2xl">
          <h2 className="font-display text-2xl text-ink">Account</h2>
          <p className="mt-1 text-sm text-muted">You are signed in to your own workspace.</p>
          <dl className="mt-5 divide-y divide-line-soft text-sm">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted">Email</dt>
              <dd className="font-medium text-ink">{tenant.email}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted">Workspace</dt>
              <dd className="font-medium text-ink">{tenant.businessName}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted">Plan</dt>
              <dd>
                <Badge tone="green">Self-hosted · Open source</Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted">Member since</dt>
              <dd className="font-medium text-ink">
                {new Date(tenant.createdAt).toLocaleDateString('en-ZA', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </dd>
            </div>
          </dl>
          <div className="mt-6 border-t border-line pt-5">
            <UiButton
              variant="secondary"
              icon={<LogOut className="h-4 w-4" />}
              onClick={async () => {
                await logout();
                navigate('/');
              }}
            >
              Sign out
            </UiButton>
          </div>
        </Card>
      )}
    </div>
  );
}

function BusinessSection({
  tenant,
  onTenant,
}: {
  tenant: Tenant;
  onTenant: (tenant: Tenant) => void;
}) {
  const toast = useToast();
  const [businessName, setBusinessName] = useState(tenant.businessName);
  const [ownerName, setOwnerName] = useState(tenant.ownerName || '');
  const [phone, setPhone] = useState(tenant.phone || '');
  const [website, setWebsite] = useState(tenant.website || '');
  const [timezone, setTimezone] = useState(tenant.timezone || 'Africa/Johannesburg');
  const [industry, setIndustry] = useState(tenant.industry || '');
  const [hours, setHours] = useState<Record<string, DayHours>>(() => hoursForTenant(tenant.operatingHours));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setBusinessName(tenant.businessName);
    setOwnerName(tenant.ownerName || '');
    setPhone(tenant.phone || '');
    setWebsite(tenant.website || '');
    setTimezone(tenant.timezone || 'Africa/Johannesburg');
    setIndustry(tenant.industry || '');
    setHours(hoursForTenant(tenant.operatingHours));
  }, [tenant.id, tenant.businessName, tenant.ownerName, tenant.phone, tenant.website, tenant.timezone, tenant.industry]);

  const timezoneOptions = TIMEZONES.includes(timezone) ? TIMEZONES : [timezone, ...TIMEZONES];

  async function save() {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const res = await api<{ tenant: Tenant }>('/tenant', {
        method: 'PUT',
        json: {
          businessName: businessName.trim() || tenant.businessName,
          ownerName: ownerName.trim() || null,
          phone: phone.trim() || null,
          website: website.trim() || null,
          timezone,
          industry: industry.trim() || null,
          operatingHours: hours,
        },
      });
      onTenant(res.tenant);
      setSaved(true);
      toast('Business profile saved', 'success');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="max-w-3xl">
      <h2 className="font-display text-2xl text-ink">Business profile</h2>
      <p className="mt-1 text-sm text-muted">
        The AI uses these details to answer customers in your local timezone and opening hours.
      </p>

      {error && (
        <Alert tone="error" className="mt-5">
          {error}
        </Alert>
      )}

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label="Business name" hint="Optional. A default is derived from your email until you set one.">
          <Input
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            placeholder="e.g. Sizwe's Barbershop"
            maxLength={120}
          />
        </Field>
        <Field label="Owner name" hint="Optional.">
          <Input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} maxLength={120} />
        </Field>
        <Field label="Business phone" hint="Optional.">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+27 82 123 4567" maxLength={40} />
        </Field>
        <Field label="Website" hint="Optional. Shared with the AI so it can send customers your link.">
          <Input
            type="url"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            placeholder="https://yourbusiness.co.za"
            maxLength={300}
          />
        </Field>
        <Field label="Business type" hint="Choose a preset or type any custom industry.">
          <IndustrySelect value={industry} onChange={setIndustry} />
        </Field>
        <Field label="Timezone" hint="Used for opening hours and handoff messages." className="sm:col-span-2">
          <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
            {timezoneOptions.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="mt-6">
        <h3 className="text-sm font-semibold text-ink">Operating hours</h3>
        <p className="mb-3 mt-0.5 text-xs text-muted">Today: {daySummary(hours)}</p>
        <HoursEditor value={hours} onChange={setHours} />
      </div>

      <div className="mt-6 flex items-center gap-3">
        <UiButton loading={saving} icon={<Save className="h-4 w-4" />} onClick={save}>
          Save profile
        </UiButton>
        {saved && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-dark">
            <Check className="h-3.5 w-3.5" /> Saved
          </span>
        )}
      </div>
    </Card>
  );
}

function WhatsAppSection({
  tenant,
  onTenant,
}: {
  tenant: Tenant;
  onTenant: (tenant: Tenant) => void;
}) {
  const toast = useToast();
  const [savingToggle, setSavingToggle] = useState<string | null>(null);
  const [groups, setGroups] = useState<Array<{ id: string; name: string; participantsCount: number | null }>>([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [groupsError, setGroupsError] = useState('');
  const [groupsLoaded, setGroupsLoaded] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupPhones, setGroupPhones] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [createError, setCreateError] = useState('');

  const groupsEnabled = Boolean(tenant.settings.groupsEnabled);
  const labelsEnabled = tenant.settings.labelsEnabled !== false;
  const [ownerWhatsApp, setOwnerWhatsApp] = useState(tenant.settings.ownerWhatsApp || '');
  const [ownerRelayEnabled, setOwnerRelayEnabled] = useState(Boolean(tenant.settings.ownerRelayEnabled));
  const [savingOwnerRelay, setSavingOwnerRelay] = useState(false);

  useEffect(() => {
    setOwnerWhatsApp(tenant.settings.ownerWhatsApp || '');
    setOwnerRelayEnabled(Boolean(tenant.settings.ownerRelayEnabled));
  }, [tenant.settings.ownerWhatsApp, tenant.settings.ownerRelayEnabled]);

  async function saveOwnerRelay() {
    if (savingOwnerRelay) return;
    setSavingOwnerRelay(true);
    try {
      const res = await api<{ tenant: Tenant }>('/tenant/settings', {
        method: 'PUT',
        json: {
          ownerWhatsApp: ownerWhatsApp.trim() || null,
          ownerRelayEnabled,
        },
      });
      onTenant(res.tenant);
      toast(
        res.tenant.settings.ownerRelayEnabled
          ? 'Customer care WhatsApp requests enabled'
          : res.tenant.settings.ownerWhatsApp
            ? 'Customer care WhatsApp requests paused'
            : 'Customer care WhatsApp number cleared',
        'success'
      );
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSavingOwnerRelay(false);
    }
  }

  async function updateSetting(key: 'groupsEnabled' | 'labelsEnabled', value: boolean) {
    setSavingToggle(key);
    try {
      const res = await api<{ tenant: Tenant }>('/tenant/settings', { method: 'PUT', json: { [key]: value } });
      onTenant(res.tenant);
      toast(
        key === 'groupsEnabled'
          ? value
            ? 'Group support enabled'
            : 'Group support disabled'
          : value
            ? 'Lead labels sync enabled'
            : 'Lead labels sync disabled',
        'success'
      );
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSavingToggle(null);
    }
  }

  const loadGroups = async () => {
    setGroupsLoading(true);
    setGroupsError('');
    try {
      const res = await api<{ groups: Array<{ id: string; name: string; participantsCount: number | null }> }>(
        '/waha/groups'
      );
      setGroups(res.groups);
      setGroupsLoaded(true);
    } catch (err) {
      setGroupsError(errorMessage(err));
      setGroupsLoaded(true);
    } finally {
      setGroupsLoading(false);
    }
  };

  const openCreateGroup = () => {
    setGroupName('');
    setGroupPhones('');
    setCreateError('');
    setCreateOpen(true);
    if (!groupsLoaded && tenant.settings.wahaStatus === 'WORKING') void loadGroups();
  };

  const createGroup = async () => {
    if (creatingGroup) return;
    const phones = groupPhones
      .split(/[\s,;]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (!groupName.trim()) {
      setCreateError('Enter a group name.');
      return;
    }
    if (phones.length === 0) {
      setCreateError('Add at least one participant phone number with country code.');
      return;
    }
    setCreatingGroup(true);
    setCreateError('');
    try {
      const res = await api<{ ok: boolean; group: { id: string; name: string; participantsCount: number | null } | null }>(
        '/waha/groups',
        { method: 'POST', json: { name: groupName.trim(), phones } }
      );
      setCreateOpen(false);
      toast(res.group?.name ? `Group "${res.group.name}" created` : 'WhatsApp group created');
      void loadGroups();
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreatingGroup(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <ConnectPanel
          onStatusChange={(status) => {
            onTenant({
              ...tenant,
              settings: { ...tenant.settings, wahaStatus: status },
            });
          }}
        />
        <Card>
          <h2 className="font-display text-2xl text-ink">Session details</h2>
          <p className="mt-1 text-sm text-muted">
            Each business gets its own isolated WAHA session. Customers only ever talk to your number.
          </p>
          <dl className="mt-5 divide-y divide-line-soft text-sm">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted">Session name</dt>
              <dd className="font-mono text-xs text-ink">{tenant.settings.wahaSession}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted">Connected number</dt>
              <dd className="font-medium text-ink">{tenant.settings.wahaPhone || '—'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted">Profile name</dt>
              <dd className="font-medium text-ink">{tenant.settings.wahaPushName || '—'}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted">Session timeout</dt>
              <dd className="font-medium text-ink">Restored automatically</dd>
            </div>
          </dl>
          <div className="mt-5 rounded-2xl bg-paper p-4 text-xs leading-relaxed text-muted">
            <span className="font-semibold text-ink">Tip:</span> Keep the phone that runs WhatsApp online
            and connected to the internet. If the session drops, press Restart session — your QR code
            resets automatically.
          </div>
        </Card>
      </div>

      <Card>
        <h2 className="font-display text-2xl text-ink">Customer care WhatsApp relay</h2>
        <p className="mt-1 text-sm text-muted">
          When a client asks for the owner or customer care, Lwazi opens a private session request and sends
          it to this WhatsApp number from your connected business number. Reply ACCEPT on WhatsApp to start
          chatting with the client through the bot WhatsApp chat, or DECLINE to skip. Clients never see this
          number and the AI cannot access it.
        </p>
        <div className="mt-5 grid gap-4">
          <div className="rounded-2xl bg-paper p-4">
            <Toggle
              checked={ownerRelayEnabled}
              disabled={savingOwnerRelay}
              onChange={(value) => setOwnerRelayEnabled(value)}
              label="Send owner chat requests to WhatsApp"
              description="Queue customers automatically and request acceptance on WhatsApp. Off means owner chats stay in the dashboard only."
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <Field
              label="Owner / customer care WhatsApp number"
              hint="Private, include country code. Example: 072 123 4567 or +27 82 123 4567."
            >
              <Input
                value={ownerWhatsApp}
                onChange={(event) => {
                  const value = event.target.value;
                  setOwnerWhatsApp(value);
                  if (value.trim() && !tenant.settings.ownerWhatsApp) setOwnerRelayEnabled(true);
                  if (!value.trim()) setOwnerRelayEnabled(false);
                }}
                placeholder="072 123 4567"
                maxLength={40}
                disabled={savingOwnerRelay}
              />
            </Field>
            <UiButton
              variant="primary"
              loading={savingOwnerRelay}
              icon={<Save className="h-4 w-4" />}
              onClick={() => void saveOwnerRelay()}
            >
              Save relay number
            </UiButton>
          </div>
        </div>
        <div className="mt-4 rounded-2xl bg-paper p-4 text-xs leading-relaxed text-muted">
          <span className="font-semibold text-ink">How the WhatsApp session works:</span> 1. A client asks
          for the owner or customer care. 2. The bot sends a "New chat session opened" request to your
          WhatsApp number. 3. Reply ACCEPT to connect. 4. Messages you type in that WhatsApp chat are
          relayed to the client from the business number. 5. Reply END to finish; the next queued client
          is then offered to you. If another client asks while you are busy, they wait in the queue and
          are told their position.
        </div>
      </Card>

      <Card>
        <h2 className="font-display text-2xl text-ink">Groups & lead labels</h2>
        <p className="mt-1 text-sm text-muted">
          Let the AI take part in business WhatsApp groups, and mirror lead statuses onto WhatsApp labels so
          your team can filter chats in the WhatsApp app too.
        </p>
        <div className="mt-5 grid gap-4">
          <div className="rounded-2xl bg-paper p-4">
            <Toggle
              checked={groupsEnabled}
              disabled={savingToggle === 'groupsEnabled'}
              onChange={(value) => void updateSetting('groupsEnabled', value)}
              label="Group support"
              description="Process messages from business WhatsApp groups and reply in the group. Off by default; direct chats always work."
            />
          </div>
          <div className="rounded-2xl bg-paper p-4">
            <div className="flex items-start gap-3">
              <Tags className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" />
              <div className="flex-1">
                <Toggle
                  checked={labelsEnabled}
                  disabled={savingToggle === 'labelsEnabled'}
                  onChange={(value) => void updateSetting('labelsEnabled', value)}
                  label="Sync lead status to WhatsApp labels"
                  description="Adds labels Lwazi: New, Lwazi: Contacted, Lwazi: Won or Lwazi: Lost to the linked chat when a lead changes status. Other labels are left untouched."
                />
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 border-t border-line-soft pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Users className="h-4 w-4" /> Business groups
              </h3>
              <p className="mt-0.5 text-xs text-muted">
                Lists groups on the connected WhatsApp account. Create a new group from phone numbers that are
                checked on WhatsApp first.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <UiButton
                variant="secondary"
                size="sm"
                icon={<RefreshCw className="h-3.5 w-3.5" />}
                loading={groupsLoading}
                onClick={() => void loadGroups()}
              >
                Load groups
              </UiButton>
              <UiButton variant="whatsapp" size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={openCreateGroup}>
                New group
              </UiButton>
            </div>
          </div>

          {groupsError && (
            <Alert tone="error" className="mt-4">
              {groupsError}
            </Alert>
          )}
          {!groupsError && groupsLoaded && groups.length === 0 && (
            <p className="mt-4 rounded-xl border border-dashed border-line bg-paper/60 px-3 py-4 text-xs text-muted">
              No WhatsApp groups found on this account yet. Use New group to create one.
            </p>
          )}
          {groups.length > 0 && (
            <ul className="mt-4 divide-y divide-line-soft rounded-xl border border-line">
              {groups.map((group) => (
                <li key={group.id} className="flex items-center gap-3 px-3.5 py-2.5 text-sm">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-dark">
                    <Users className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink">{group.name}</span>
                    <span className="block truncate font-mono text-[11px] text-muted">{group.id}</span>
                  </span>
                  {group.participantsCount !== null && <Badge tone="neutral">{group.participantsCount} members</Badge>}
                </li>
              ))}
            </ul>
          )}
          {!groupsLoaded && !groupsLoading && !groupsError && (
            <p className="mt-4 text-xs text-muted">
              Press Load groups once your WhatsApp session is connected to see your business groups.
            </p>
          )}
        </div>
      </Card>

      <Modal
        open={createOpen}
        onClose={() => {
          if (!creatingGroup) setCreateOpen(false);
        }}
        title="New WhatsApp group"
        description="Every participant number is checked on WhatsApp before the group is created."
      >
        <div className="space-y-4">
          <Field label="Group name">
            <Input
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="e.g. Weekend specials"
              maxLength={80}
              disabled={creatingGroup}
            />
          </Field>
          <Field label="Participants" hint="One phone number per line with country code, e.g. +27 82 123 4567. Up to 20.">
            <Textarea
              rows={4}
              value={groupPhones}
              onChange={(event) => setGroupPhones(event.target.value)}
              placeholder={'+27 82 123 4567\n+27 83 765 4321'}
              disabled={creatingGroup}
            />
          </Field>
          {createError && <Alert tone="error">{createError}</Alert>}
          <div className="flex justify-end gap-2">
            <UiButton variant="secondary" disabled={creatingGroup} onClick={() => setCreateOpen(false)}>
              Cancel
            </UiButton>
            <UiButton variant="whatsapp" loading={creatingGroup} icon={<Plus className="h-4 w-4" />} onClick={() => void createGroup()}>
              Create group
            </UiButton>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function AiSection({
  tenant,
  onTenant,
}: {
  tenant: Tenant;
  onTenant: (tenant: Tenant) => void;
}) {
  const toast = useToast();
  const [info, setInfo] = useState<AiModelsResponse | null>(null);
  const [aiEnabled, setAiEnabled] = useState(tenant.settings.aiEnabled);
  const [handoffEnabled, setHandoffEnabled] = useState(tenant.settings.handoffEnabled);
  const [model, setModel] = useState(tenant.settings.nvidiaModel);
  const [apiKey, setApiKey] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const hasTenantKey = Boolean(info?.hasTenantKey ?? tenant.settings.hasNvidiaKey);

  useEffect(() => {
    let cancelled = false;
    api<AiModelsResponse>('/ai/models')
      .then((res) => {
        if (cancelled) return;
        setInfo(res);
        setModel(res.selectedModel || res.defaultModel);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function save() {
    setSaving(true);
    setError('');
    try {
      const res = await api<{ tenant: Tenant }>('/tenant/settings', {
        method: 'PUT',
        json: {
          aiEnabled,
          handoffEnabled,
          nvidiaModel: model,
          ...(apiKey.trim() ? { nvidiaApiKey: apiKey.trim() } : {}),
          ...(clearKey ? { clearNvidiaKey: true } : {}),
        },
      });
      onTenant(res.tenant);
      setApiKey('');
      setClearKey(false);
      const nextInfo = await api<AiModelsResponse>('/ai/models').catch(() => null);
      if (nextInfo) {
        setInfo(nextInfo);
        setModel(nextInfo.selectedModel || nextInfo.defaultModel);
      }
      toast('AI settings saved', 'success');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const models = info?.models || [];

  return (
    <Card className="max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl text-ink">AI assistant</h2>
          <p className="mt-1 text-sm text-muted">
            Powered by NVIDIA NIM. Use the platform key or bring your own.
          </p>
        </div>
        {info && (
          info.platformKeyAvailable ? (
            <Badge tone="green"><Sparkles className="mr-1 h-3 w-3" /> Platform key available</Badge>
          ) : (
            <Badge tone="amber">Add your NVIDIA key</Badge>
          )
        )}
      </div>

      {error && (
        <Alert tone="error" className="mt-5">
          {error}
        </Alert>
      )}

      {loading ? (
        <div className="mt-8 flex items-center gap-2 text-sm text-muted">
          <Spinner /> Loading models…
        </div>
      ) : (
        <>
          <div className="mt-6 space-y-4 rounded-2xl bg-paper p-4">
            <Toggle
              checked={aiEnabled}
              onChange={setAiEnabled}
              label="Automatic AI replies"
              description="When off, incoming messages are stored in the inbox but the bot stays silent."
            />
            <div className="h-px bg-line" />
            <Toggle
              checked={handoffEnabled}
              onChange={setHandoffEnabled}
              label="Human handoff"
              description="Escalate frustrated customers or questions outside your knowledge base to a human."
            />
          </div>

          <div className="mt-6 space-y-4">
            <Field
              label="NVIDIA API key"
              hint={
                hasTenantKey
                  ? 'A key is saved for this workspace (encrypted). Leave blank to keep it, or replace it below.'
                  : 'Paste an nvapi-… key from build.nvidia.com. It is stored encrypted for your tenant only.'
              }
            >
              <Input
                type="password"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setClearKey(false);
                }}
                placeholder={hasTenantKey ? '•••••••••••••••• (saved)' : 'nvapi-…'}
                autoComplete="off"
              />
            </Field>

            {(hasTenantKey || clearKey) && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink-soft">
                <input
                  type="checkbox"
                  checked={clearKey}
                  onChange={(e) => {
                    setClearKey(e.target.checked);
                    if (e.target.checked) setApiKey('');
                  }}
                  className="h-4 w-4 rounded border-line accent-[#128c4a]"
                />
                Remove my saved key and use the platform default instead
              </label>
            )}

            <Field label="Model" hint="Fast model is recommended for WhatsApp response times.">
              <Select value={model} onChange={(e) => setModel(e.target.value)}>
                {models.length === 0 && <option value={model}>{model}</option>}
                {models.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label} — {item.note}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="mt-6 flex items-center gap-2 border-t border-line-soft pt-5 text-xs text-muted">
            <KeyRound className="h-4 w-4" />
            Your key is encrypted at rest and never returned to the browser.
          </div>

          <div className="mt-5">
            <UiButton
              variant="whatsapp"
              loading={saving}
              icon={<Save className="h-4 w-4" />}
              onClick={save}
            >
              Save AI settings
            </UiButton>
          </div>
        </>
      )}
    </Card>
  );
}

function WelcomeSection({
  tenant,
  onTenant,
}: {
  tenant: Tenant;
  onTenant: (tenant: Tenant) => void;
}) {
  const toast = useToast();
  const [message, setMessage] = useState(tenant.settings.welcomeMessage || '');
  const [menuHeader, setMenuHeader] = useState(tenant.settings.menuHeader || '');
  const [menuFooter, setMenuFooter] = useState(tenant.settings.menuFooter || '');
  const [buttons, setButtons] = useState<Button[]>(() =>
    (tenant.settings.welcomeButtons || []).map((b, i) => ({ ...b, id: b.id || `btn_${i + 1}`, text: b.text }))
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setMessage(tenant.settings.welcomeMessage || '');
    setMenuHeader(tenant.settings.menuHeader || '');
    setMenuFooter(tenant.settings.menuFooter || '');
    setButtons(
      (tenant.settings.welcomeButtons || []).map((b, i) => ({ ...b, id: b.id || `btn_${i + 1}`, text: b.text }))
    );
  }, [
    tenant.id,
    tenant.settings.welcomeMessage,
    tenant.settings.menuHeader,
    tenant.settings.menuFooter,
    tenant.settings.welcomeButtons,
  ]);

  async function save() {
    setSaving(true);
    setError('');
    try {
      const res = await api<{ tenant: Tenant }>('/tenant/settings', {
        method: 'PUT',
        json: {
          welcomeMessage: message.trim() || null,
          menuHeader: menuHeader.trim() || null,
          menuFooter: menuFooter.trim() || null,
          welcomeButtons: buttons
            .map((b, i) => ({
              id: b.id || `btn_${i + 1}`,
              text: b.text.trim().slice(0, 40),
              ...(b.icon?.trim() ? { icon: b.icon.trim().slice(0, 8) } : {}),
              ...(b.url?.trim() ? { url: b.url.trim() } : {}),
            }))
            .filter((b) => b.text.length > 0),
        },
      });
      onTenant(res.tenant);
      toast('Welcome menu saved', 'success');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="max-w-3xl">
      <h2 className="font-display text-2xl text-ink">Welcome menu</h2>
      <p className="mt-1 text-sm text-muted">
        Shown to first-time customers and available to the AI as menu options. Add up to 12 options and decorate each with an optional icon and website link. Up to 3 plain options become tappable WhatsApp buttons on supported engines; larger menus or options with links fall back to a poll or numbered text menu with clickable links.
      </p>
      {error && (
        <Alert tone="error" className="mt-5">
          {error}
        </Alert>
      )}
      <div className="mt-5 space-y-5">
        <Field
          label="Welcome message"
          hint="Leave blank to let the AI greet customers naturally. Use {business} for your business name."
        >
          <Textarea
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Hi! Welcome to {business}. How can we help you today?"
            maxLength={1000}
          />
        </Field>
        <Field
          label="Menu heading (optional)"
          hint="Used above the numbered menu when buttons or polls are unavailable, or when options include links."
        >
          <Input
            value={menuHeader}
            onChange={(e) => setMenuHeader(e.target.value)}
            maxLength={200}
            placeholder="Choose what you need:"
          />
        </Field>
        <Field label="Menu footer (optional)" hint="Shown below the numbered menu.">
          <Input
            value={menuFooter}
            onChange={(e) => setMenuFooter(e.target.value)}
            maxLength={300}
            placeholder="Reply with a number or tap an option."
          />
        </Field>
        <Field
          label="Menu options"
          hint="Icon and link are optional. Links must be valid http(s) URLs or domains like example.co.za."
        >
          <WelcomeButtonsEditor value={buttons} onChange={setButtons} />
        </Field>
      </div>
      <div className="mt-6">
        <UiButton variant="whatsapp" loading={saving} icon={<Save className="h-4 w-4" />} onClick={save}>
          Save welcome menu
        </UiButton>
      </div>
    </Card>
  );
}

function TemplatesSection({
  tenant,
  onApplied,
}: {
  tenant: Tenant;
  onApplied: (tenant: Tenant) => void;
}) {
  const toast = useToast();
  const [templates, setTemplates] = useState<IndustryTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [applying, setApplying] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ templates: IndustryTemplate[] }>('/templates')
      .then((res) => {
        if (!cancelled) setTemplates(res.templates);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function apply(key: string) {
    setApplying(key);
    setError('');
    try {
      const res = await api<{ tenant: Tenant; added: number; skipped: number }>(
        `/tenant/templates/${key}/apply`,
        { method: 'POST' }
      );
      onApplied(res.tenant);
      toast(
        res.skipped > 0
          ? `Added ${res.added} entries (${res.skipped} already existed)`
          : `Added ${res.added} knowledge entries and a welcome menu`,
        'success'
      );
    } catch (err) {
      setError(errorMessage(err));
      toast(errorMessage(err), 'error');
    } finally {
      setApplying(null);
    }
  }

  return (
    <div className="max-w-4xl">
      <Card className="mb-5">
        <h2 className="font-display text-2xl text-ink">Starter templates</h2>
        <p className="mt-1 text-sm text-muted">
          Apply a South African industry starter pack — sample FAQs, pricing guidance and a welcome
          menu are added to your workspace. You can edit or remove anything afterwards.
        </p>
        {error && (
          <Alert tone="error" className="mt-4">
            {error}
          </Alert>
        )}
      </Card>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner /> Loading templates…
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {templates.map((template) => (
            <Card key={template.key} padding="md" className="flex flex-col overflow-hidden">
              <img
                src={`/demo/${template.key}.jpg`}
                alt={`${template.name} sample`}
                loading="lazy"
                className="-m-6 mb-4 h-36 w-[calc(100%+3rem)] max-w-none object-cover"
              />
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-xl text-ink">{template.name}</h3>
                <Badge>{template.knowledgeCount} entries</Badge>
              </div>
              <p className="mt-2 text-sm text-ink-soft">{template.description}</p>
              <ul className="mt-4 space-y-1.5 text-xs text-muted">
                {template.knowledge.map((entry) => (
                  <li key={entry.title} className="flex items-center gap-1.5">
                    <Check className="h-3.5 w-3.5 text-brand-dark" /> {entry.title}
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex flex-1 items-end justify-end gap-3 border-t border-line-soft pt-4">
                <UiButton
                  size="sm"
                  variant="secondary"
                  loading={applying === template.key}
                  onClick={() => apply(template.key)}
                >
                  Apply template
                </UiButton>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default SettingsPage;
