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
  Save,
  Sparkles,
  UserRound,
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
  PageHeader,
  Select,
  Spinner,
  Textarea,
  Toggle,
  cx,
  useToast,
} from '../components/ui';
import { ConnectPanel } from '../components/ConnectPanel';
import { HoursEditor, WelcomeButtonsEditor, hoursForTenant } from '../components/editors';
import { INDUSTRIES, TIMEZONES, daySummary } from '../lib/format';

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
      {section === 'whatsapp' && <WhatsAppSection tenant={tenant} onStatus={(status) => {
        setTenant({
          ...tenant,
          settings: { ...tenant.settings, wahaStatus: status },
        });
      }} />}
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
    setTimezone(tenant.timezone || 'Africa/Johannesburg');
    setIndustry(tenant.industry || '');
    setHours(hoursForTenant(tenant.operatingHours));
  }, [tenant.id, tenant.businessName, tenant.ownerName, tenant.phone, tenant.timezone, tenant.industry]);

  const timezoneOptions = TIMEZONES.includes(timezone) ? TIMEZONES : [timezone, ...TIMEZONES];

  async function save() {
    if (!businessName.trim()) {
      setError('Business name is required.');
      return;
    }
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const res = await api<{ tenant: Tenant }>('/tenant', {
        method: 'PUT',
        json: {
          businessName: businessName.trim(),
          ownerName: ownerName.trim() || null,
          phone: phone.trim() || null,
          timezone,
          industry: industry || null,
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
        <Field label="Business name">
          <Input value={businessName} onChange={(e) => setBusinessName(e.target.value)} maxLength={120} />
        </Field>
        <Field label="Owner name">
          <Input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} maxLength={120} />
        </Field>
        <Field label="Business phone">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+27 82 123 4567" maxLength={40} />
        </Field>
        <Field label="Industry">
          <Select value={industry} onChange={(e) => setIndustry(e.target.value)}>
            <option value="">Not set</option>
            {INDUSTRIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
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
  onStatus,
}: {
  tenant: Tenant;
  onStatus: (status: string) => void;
}) {
  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <ConnectPanel onStatusChange={onStatus} />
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
  const [buttons, setButtons] = useState<Button[]>(() =>
    (tenant.settings.welcomeButtons || []).map((b, i) => ({ id: b.id || `btn_${i + 1}`, text: b.text }))
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setMessage(tenant.settings.welcomeMessage || '');
    setButtons(
      (tenant.settings.welcomeButtons || []).map((b, i) => ({ id: b.id || `btn_${i + 1}`, text: b.text }))
    );
  }, [tenant.id, tenant.settings.welcomeMessage, tenant.settings.welcomeButtons]);

  async function save() {
    setSaving(true);
    setError('');
    try {
      const res = await api<{ tenant: Tenant }>('/tenant/settings', {
        method: 'PUT',
        json: {
          welcomeMessage: message.trim() || null,
          welcomeButtons: buttons
            .map((b) => ({ id: b.id, text: b.text.trim() }))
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
        Shown to first-time customers and available to the AI as quick reply options. Up to 3 buttons.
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
        <WelcomeButtonsEditor value={buttons} onChange={setButtons} />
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
            <Card key={template.key} padding="md" className="flex flex-col">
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
