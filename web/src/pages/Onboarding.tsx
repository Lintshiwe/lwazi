import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  Clock,
  ImagePlus,
  Plus,
  QrCode,
  Rocket,
  Sparkles,
  Trash2,
  Upload,
  KeyRound,
} from 'lucide-react';
import { api, errorMessage } from '../api';
import { useAuth } from '../context';
import { KNOWLEDGE_TYPES, TIMEZONES, fileSize } from '../lib/format';
import type {
  AiModelsResponse,
  Button,
  DayHours,
  IndustryTemplate,
  KnowledgeEntry,
  MediaAsset,
  Tenant,
} from '../types';
import {
  Alert,
  Button as UiButton,
  Card,
  Field,
  Input,
  PageLoader,
  Select,
  Spinner,
  Textarea,
  Toggle,
  useToast,
} from '../components/ui';
import { ConnectPanel } from '../components/ConnectPanel';
import { Logo } from '../components/Logo';
import { HoursEditor, IndustrySelect, WelcomeButtonsEditor, hoursForTenant } from '../components/editors';

const STEPS = [
  { n: 1, label: 'Business', icon: Building2 },
  { n: 2, label: 'WhatsApp', icon: QrCode },
  { n: 3, label: 'Knowledge', icon: BookOpen },
  { n: 4, label: 'AI setup', icon: Sparkles },
];

export function OnboardingPage() {
  const { tenant, refresh, setTenant } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [step, setStep] = useState<number>(() => {
    const current = tenant?.onboardingStep ?? 1;
    return Math.min(4, Math.max(1, current));
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  /* ---------- Step 1: business profile ---------- */
  const [profile, setProfile] = useState({
    businessName: tenant?.businessName || '',
    ownerName: tenant?.ownerName || '',
    phone: tenant?.phone || '',
    website: tenant?.website || '',
    timezone: tenant?.timezone || 'Africa/Johannesburg',
    industry: tenant?.industry || '',
  });
  const [hours, setHours] = useState<Record<string, DayHours>>(() =>
    hoursForTenant(tenant?.operatingHours)
  );

  /* ---------- Step 3: knowledge + media ---------- */
  const [entries, setEntries] = useState<KnowledgeEntry[]>([]);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [kbForm, setKbForm] = useState({ type: 'faq', title: '', content: '', tags: '' });
  const [savingEntry, setSavingEntry] = useState(false);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaCaption, setMediaCaption] = useState('');
  const [mediaTags, setMediaTags] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* ---------- Step 4: AI + templates ---------- */
  const [modelsInfo, setModelsInfo] = useState<AiModelsResponse | null>(null);
  const [templates, setTemplates] = useState<IndustryTemplate[]>([]);
  const [step4Loading, setStep4Loading] = useState(false);
  const [applyingKey, setApplyingKey] = useState('');
  const [aiEnabled, setAiEnabled] = useState(tenant?.settings.aiEnabled ?? true);
  const [handoffEnabled, setHandoffEnabled] = useState(tenant?.settings.handoffEnabled ?? true);
  const [model, setModel] = useState(tenant?.settings.nvidiaModel || '');
  const [apiKey, setApiKey] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [welcomeMessage, setWelcomeMessage] = useState(tenant?.settings.welcomeMessage || '');
  const [welcomeButtons, setWelcomeButtons] = useState<Button[]>(
    (tenant?.settings.welcomeButtons || []).map((b, i) => ({ ...b, id: b.id || `btn_${i + 1}`, text: b.text }))
  );
  const [menuHeader, setMenuHeader] = useState(tenant?.settings.menuHeader || '');
  const [menuFooter, setMenuFooter] = useState(tenant?.settings.menuFooter || '');

  const timezoneOptions = useMemo(() => {
    const all = [...TIMEZONES];
    if (tenant?.timezone && !all.includes(tenant.timezone)) all.unshift(tenant.timezone);
    return all;
  }, [tenant?.timezone]);

  const saveTenant = async (payload: Record<string, unknown>) => {
    const res = await api<{ tenant: Tenant }>('/tenant', { method: 'PUT', json: payload });
    setTenant(res.tenant);
    return res.tenant;
  };

  const goToStep = (next: number) => {
    setError('');
    setStep(Math.min(4, Math.max(1, next)));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /* Load step 3 data when the step opens */
  useEffect(() => {
    if (step !== 3) return;
    let active = true;
    setDataLoading(true);
    Promise.all([
      api<{ entries: KnowledgeEntry[] }>('/knowledge'),
      api<{ assets: MediaAsset[] }>('/media'),
    ])
      .then(([knowledgeRes, mediaRes]) => {
        if (!active) return;
        setEntries(knowledgeRes.entries);
        setAssets(mediaRes.assets);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setDataLoading(false);
      });
    return () => {
      active = false;
    };
  }, [step]);

  /* Load AI models + templates when step 4 opens */
  useEffect(() => {
    if (step !== 4) return;
    let active = true;
    setStep4Loading(true);
    Promise.all([
      api<AiModelsResponse>('/ai/models'),
      api<{ templates: IndustryTemplate[] }>('/templates'),
    ])
      .then(([modelsRes, templatesRes]) => {
        if (!active) return;
        setModelsInfo(modelsRes);
        setTemplates(templatesRes.templates);
        setModel((current) => current || modelsRes.selectedModel || modelsRes.defaultModel);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setStep4Loading(false);
      });
    return () => {
      active = false;
    };
  }, [step]);

  /* Sync step 4 controls from the latest tenant (e.g. after applying a template) */
  useEffect(() => {
    if (step !== 4 || !tenant) return;
    setWelcomeMessage(tenant.settings.welcomeMessage || '');
    setWelcomeButtons(
      (tenant.settings.welcomeButtons || []).map((b, i) => ({
        ...b,
        id: b.id || `btn_${i + 1}`,
        text: b.text,
      }))
    );
    setMenuHeader(tenant.settings.menuHeader || '');
    setMenuFooter(tenant.settings.menuFooter || '');
  }, [step]);

  /* ---------- Actions ---------- */
  const saveStep1 = async () => {
    setBusy(true);
    setError('');
    try {
      await saveTenant({
        businessName: profile.businessName.trim() || tenant?.businessName || 'My business',
        ownerName: profile.ownerName.trim() || null,
        phone: profile.phone.trim() || null,
        website: profile.website.trim() || null,
        timezone: profile.timezone || 'Africa/Johannesburg',
        industry: profile.industry.trim() || null,
        operatingHours: hours,
        onboardingStep: Math.max(tenant?.onboardingStep || 1, 2),
      });
      goToStep(2);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const continueFromStep2 = async () => {
    setBusy(true);
    setError('');
    try {
      await saveTenant({ onboardingStep: Math.max(tenant?.onboardingStep || 1, 3) });
      goToStep(3);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const addEntry = async () => {
    if (!kbForm.title.trim() || !kbForm.content.trim()) {
      setError('Add a title and content for the knowledge entry.');
      return;
    }
    setSavingEntry(true);
    setError('');
    try {
      const res = await api<{ entry: KnowledgeEntry }>('/knowledge', {
        method: 'POST',
        json: {
          type: kbForm.type,
          title: kbForm.title.trim(),
          content: kbForm.content.trim(),
          tags: kbForm.tags.trim() || undefined,
        },
      });
      setEntries((current) => [res.entry, ...current]);
      setKbForm({ type: kbForm.type, title: '', content: '', tags: '' });
      toast('Knowledge entry added');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSavingEntry(false);
    }
  };

  const removeEntry = async (id: string) => {
    try {
      await api(`/knowledge/${id}`, { method: 'DELETE' });
      setEntries((current) => current.filter((entry) => entry.id !== id));
      toast('Entry removed', 'info');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const uploadMedia = async () => {
    if (!mediaFile) {
      setError('Choose a JPEG, PNG, WebP or MP4 file first.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', mediaFile);
      if (mediaCaption.trim()) form.append('caption', mediaCaption.trim());
      if (mediaTags.trim()) form.append('tags', mediaTags.trim());
      const res = await api<{ asset: MediaAsset }>('/media', { method: 'POST', body: form });
      setAssets((current) => [res.asset, ...current]);
      setMediaFile(null);
      setMediaCaption('');
      setMediaTags('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      toast('Media uploaded');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const removeAsset = async (id: string) => {
    try {
      await api(`/media/${id}`, { method: 'DELETE' });
      setAssets((current) => current.filter((asset) => asset.id !== id));
      toast('Media removed', 'info');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const continueFromStep3 = async () => {
    setBusy(true);
    setError('');
    try {
      await saveTenant({ onboardingStep: Math.max(tenant?.onboardingStep || 1, 4) });
      goToStep(4);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const applyTemplate = async (key: string) => {
    setApplyingKey(key);
    setError('');
    try {
      const res = await api<{ tenant: Tenant; added: number; skipped: number }>(
        `/tenant/templates/${key}/apply`,
        { method: 'POST', json: {} }
      );
      setTenant(res.tenant);
      setWelcomeMessage(res.tenant.settings.welcomeMessage || '');
      setWelcomeButtons(
        (res.tenant.settings.welcomeButtons || []).map((b, i) => ({
          ...b,
          id: b.id || `btn_${i + 1}`,
          text: b.text,
        }))
      );
      setMenuHeader(res.tenant.settings.menuHeader || '');
      setMenuFooter(res.tenant.settings.menuFooter || '');
      if (res.tenant.industry) {
        setProfile((current) => ({ ...current, industry: res.tenant.industry || current.industry }));
      }
      toast(`Template applied: ${res.added} entries added${res.skipped ? `, ${res.skipped} already existed` : ''}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setApplyingKey('');
    }
  };

  const finish = async () => {
    setBusy(true);
    setError('');
    try {
      const settingsPayload: Record<string, unknown> = {
        aiEnabled,
        handoffEnabled,
        nvidiaModel: model || modelsInfo?.defaultModel,
        welcomeMessage: welcomeMessage.trim() || null,
        menuHeader: menuHeader.trim() || null,
        menuFooter: menuFooter.trim() || null,
        welcomeButtons: welcomeButtons
          .filter((b) => b.text.trim())
          .map((b, i) => ({
            id: b.id || `btn_${i + 1}`,
            text: b.text.trim().slice(0, 40),
            ...(b.icon?.trim() ? { icon: b.icon.trim().slice(0, 8) } : {}),
            ...(b.url?.trim() ? { url: b.url.trim() } : {}),
          })),
      };
      if (clearKey) settingsPayload.clearNvidiaKey = true;
      if (apiKey.trim()) settingsPayload.nvidiaApiKey = apiKey.trim();
      await api('/tenant/settings', { method: 'PUT', json: settingsPayload });
      const updated = await saveTenant({ onboardingComplete: true, onboardingStep: 4 });
      if (updated) await refresh();
      toast('Your workspace is ready');
      navigate('/app');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const skipForNow = async () => {
    try {
      await saveTenant({ onboardingStep: step });
    } catch {
      /* best effort */
    }
    navigate('/app');
  };

  /* ---------- Render ---------- */
  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Logo compact />
          <button
            type="button"
            onClick={skipForNow}
            className="text-sm font-medium text-muted transition hover:text-ink"
          >
            Skip for now
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pb-24 pt-7 sm:px-6">
        {/* Stepper */}
        <div className="mb-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            {STEPS.map((item) => {
              const Icon = item.icon;
              const active = step === item.n;
              const done = step > item.n;
              return (
                <button
                  key={item.n}
                  type="button"
                  onClick={() => (item.n < step ? goToStep(item.n) : undefined)}
                  disabled={item.n > step}
                  className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1.5 text-left transition sm:px-3 ${
                    active ? 'bg-white shadow-soft' : ''
                  } ${item.n < step ? 'cursor-pointer hover:bg-white/70' : 'cursor-default'}`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
                      done
                        ? 'border-brand-dark bg-brand-dark text-white'
                        : active
                          ? 'border-ink bg-ink text-canvas'
                          : 'border-line bg-white text-muted'
                    }`}
                  >
                    {done ? <Check size={15} /> : <Icon size={15} />}
                  </span>
                  <span
                    className={`hidden truncate text-sm font-medium sm:block ${
                      active ? 'text-ink' : done ? 'text-ink-soft' : 'text-muted'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-line">
            <div
              className="h-full rounded-full bg-brand-dark transition-all duration-500"
              style={{ width: `${(step / 4) * 100}%` }}
            />
          </div>
        </div>

        <div className="mb-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-dark">
            Step {step} of 4
          </p>
          <h1 className="mt-1 font-display text-3xl font-medium tracking-[-0.02em] text-ink sm:text-4xl">
            {step === 1 && 'Tell us about your business'}
            {step === 2 && 'Connect your WhatsApp number'}
            {step === 3 && 'Teach your assistant what you offer'}
            {step === 4 && 'Set up your AI assistant'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            {step === 1 &&
              'Your assistant uses these details to answer customers accurately and only during your hours.'}
            {step === 2 &&
              'Scan the QR code with the WhatsApp number your business uses. This links the number securely to your workspace.'}
            {step === 3 &&
              'Upload FAQs, prices and product photos or videos. Your assistant answers strictly from this material.'}
            {step === 4 &&
              'Pick an industry starter, connect NVIDIA AI, and choose the quick-reply buttons customers see first.'}
          </p>
        </div>

        {error && (
          <Alert tone="error" className="mb-5">
            {error}
          </Alert>
        )}

        {/* ------------ STEP 1 ------------ */}
        {step === 1 && (
          <div className="space-y-5">
            <Card>
              <p className="mb-4 text-xs leading-relaxed text-muted">
                Every profile field is optional. Add what you know now and update the rest anytime in Settings.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Business name" hint="Optional.">
                  <Input
                    value={profile.businessName}
                    onChange={(event) =>
                      setProfile({ ...profile, businessName: event.target.value })
                    }
                    placeholder="e.g. Sizwe's Barbershop"
                    maxLength={120}
                  />
                </Field>
                <Field label="Owner / contact name" hint="Optional.">
                  <Input
                    value={profile.ownerName}
                    onChange={(event) => setProfile({ ...profile, ownerName: event.target.value })}
                    placeholder="e.g. Sizwe Ndlovu"
                    maxLength={120}
                  />
                </Field>
                <Field label="Business WhatsApp / phone" hint="Optional. Used when customers ask for a callback number.">
                  <Input
                    value={profile.phone}
                    onChange={(event) => setProfile({ ...profile, phone: event.target.value })}
                    placeholder="+27 82 123 4567"
                    maxLength={40}
                  />
                </Field>
                <Field label="Website" hint="Optional. Your website or booking page; the AI can share it.">
                  <Input
                    type="url"
                    value={profile.website}
                    onChange={(event) => setProfile({ ...profile, website: event.target.value })}
                    placeholder="https://yourbusiness.co.za"
                    maxLength={300}
                  />
                </Field>
                <Field label="Business type" hint="Pick a preset or type any custom industry.">
                  <IndustrySelect
                    value={profile.industry}
                    onChange={(next) => setProfile({ ...profile, industry: next })}
                  />
                </Field>
                <Field label="Timezone" hint="Used for opening hours and appointment context.">
                  <Select
                    value={profile.timezone}
                    onChange={(event) => setProfile({ ...profile, timezone: event.target.value })}
                  >
                    {timezoneOptions.map((zone) => (
                      <option key={zone} value={zone}>
                        {zone.replace('_', ' ')}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </Card>

            <Card>
              <div className="mb-4 flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-paper text-ink-soft">
                  <Clock size={18} />
                </span>
                <div>
                  <h2 className="font-display text-xl font-medium text-ink">Operating hours</h2>
                  <p className="text-xs text-muted">
                    Toggle a day off if you are closed, or adjust the open and close times.
                  </p>
                </div>
              </div>
              <HoursEditor value={hours} onChange={setHours} />
            </Card>

            <div className="flex justify-end">
              <UiButton
                variant="primary"
                size="lg"
                loading={busy}
                icon={<ArrowRight size={17} />}
                onClick={saveStep1}
              >
                Continue to WhatsApp
              </UiButton>
            </div>
          </div>
        )}

        {/* ------------ STEP 2 ------------ */}
        {step === 2 && (
          <div className="space-y-5">
            <ConnectPanel
              autoConnect
              onStatusChange={(status) => {
                if (tenant && tenant.settings.wahaStatus !== status) {
                  setTenant({
                    ...tenant,
                    settings: { ...tenant.settings, wahaStatus: status },
                  });
                }
              }}
            />
            {tenant?.settings.wahaStatus !== 'WORKING' && (
              <Alert tone="info">
                You can continue without scanning now. Your workspace will be ready, and you can
                connect your number any time from the dashboard by clicking{' '}
                <strong>Connect WhatsApp</strong>. Inbound messages are only answered while the
                session shows <strong>Connected</strong>.
              </Alert>
            )}
            <div className="flex items-center justify-between">
              <UiButton
                variant="ghost"
                icon={<ArrowLeft size={16} />}
                onClick={() => goToStep(1)}
              >
                Back
              </UiButton>
              <UiButton
                variant="primary"
                size="lg"
                loading={busy}
                icon={<ArrowRight size={17} />}
                onClick={continueFromStep2}
              >
                Continue to knowledge
              </UiButton>
            </div>
          </div>
        )}

        {/* ------------ STEP 3 ------------ */}
        {step === 3 && (
          <div className="space-y-5">
            <Card>
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-medium text-ink">Knowledge base</h2>
                  <p className="text-xs text-muted">
                    FAQs, prices, services, hours and policies. Your AI answers only from these.
                  </p>
                </div>
                <span className="rounded-full bg-paper px-2.5 py-1 text-xs font-semibold text-ink-soft">
                  {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
                </span>
              </div>

              <div className="grid gap-3 rounded-xl border border-line bg-paper/50 p-3.5 sm:grid-cols-2">
                <Field label="Type">
                  <Select
                    value={kbForm.type}
                    onChange={(event) => setKbForm({ ...kbForm, type: event.target.value })}
                  >
                    {KNOWLEDGE_TYPES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Title">
                  <Input
                    value={kbForm.title}
                    onChange={(event) => setKbForm({ ...kbForm, title: event.target.value })}
                    placeholder="e.g. Fade haircut price"
                    maxLength={160}
                  />
                </Field>
                <Field label="Content" className="sm:col-span-2">
                  <Textarea
                    value={kbForm.content}
                    onChange={(event) => setKbForm({ ...kbForm, content: event.target.value })}
                    placeholder="Write the answer in plain language the way you would tell a customer."
                    rows={3}
                    maxLength={8000}
                  />
                </Field>
                <Field label="Tags (optional)" hint="Comma separated keywords, e.g. haircut, fade, price.">
                  <Input
                    value={kbForm.tags}
                    onChange={(event) => setKbForm({ ...kbForm, tags: event.target.value })}
                    placeholder="haircut, fade, price"
                    maxLength={400}
                  />
                </Field>
                <div className="flex items-end justify-end">
                  <UiButton
                    variant="primary"
                    loading={savingEntry}
                    icon={<Plus size={16} />}
                    onClick={addEntry}
                  >
                    Add entry
                  </UiButton>
                </div>
              </div>

              <div className="mt-4 space-y-2">
                {dataLoading && entries.length === 0 && (
                  <div className="flex justify-center py-6">
                    <Spinner />
                  </div>
                )}
                {!dataLoading && entries.length === 0 && (
                  <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
                    No knowledge entries yet. Add your first FAQ or price above.
                  </p>
                )}
                {entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-line bg-white px-3.5 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-paper px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-soft">
                          {KNOWLEDGE_TYPES.find((t) => t.value === entry.type)?.label || entry.type}
                        </span>
                        <span className="truncate text-sm font-medium text-ink">{entry.title}</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">
                        {entry.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete ${entry.title}`}
                      onClick={() => removeEntry(entry.id)}
                      className="shrink-0 rounded-lg p-1.5 text-muted transition hover:bg-[#fbeaea] hover:text-danger"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            </Card>

            <Card>
              <div className="mb-4 flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-paper text-ink-soft">
                  <ImagePlus size={18} />
                </span>
                <div>
                  <h2 className="font-display text-xl font-medium text-ink">Photos & videos</h2>
                  <p className="text-xs text-muted">
                    JPEG, PNG, WebP or MP4. Add tags like price list, menu, before-after so the AI
                    knows when to send them.
                  </p>
                </div>
              </div>

              <div className="grid gap-3 rounded-xl border border-line bg-paper/50 p-3.5 sm:grid-cols-2">
                <Field label="File" className="sm:col-span-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,video/mp4"
                    onChange={(event) => setMediaFile(event.target.files?.[0] || null)}
                    className="block w-full cursor-pointer rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink-soft file:mr-3 file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-canvas"
                  />
                </Field>
                <Field label="Caption">
                  <Input
                    value={mediaCaption}
                    onChange={(event) => setMediaCaption(event.target.value)}
                    placeholder="e.g. Summer specials menu"
                    maxLength={400}
                  />
                </Field>
                <Field label="Trigger tags">
                  <Input
                    value={mediaTags}
                    onChange={(event) => setMediaTags(event.target.value)}
                    placeholder="menu, specials, prices"
                    maxLength={400}
                  />
                </Field>
                <div className="sm:col-span-2 flex items-center justify-between gap-3">
                  <span className="truncate text-xs text-muted">
                    {mediaFile ? `${mediaFile.name} · ${fileSize(mediaFile.size)}` : 'No file selected'}
                  </span>
                  <UiButton
                    variant="primary"
                    loading={uploading}
                    icon={<Upload size={16} />}
                    onClick={uploadMedia}
                  >
                    Upload media
                  </UiButton>
                </div>
              </div>

              {assets.length > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {assets.map((asset) => (
                    <div key={asset.id} className="overflow-hidden rounded-xl border border-line bg-white">
                      <div className="aspect-[4/3] bg-wa">
                        {asset.kind === 'image' ? (
                          <img
                            src={asset.url}
                            alt={asset.caption || asset.originalName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <video src={asset.url} className="h-full w-full object-cover" muted />
                        )}
                      </div>
                      <div className="flex items-start justify-between gap-2 px-2.5 py-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-ink">
                            {asset.caption || asset.originalName}
                          </p>
                          <p className="truncate text-[11px] text-muted">
                            {asset.kind} · {asset.tags || 'no tags'}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label="Delete media"
                          onClick={() => removeAsset(asset.id)}
                          className="rounded p-1 text-muted transition hover:bg-[#fbeaea] hover:text-danger"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <div className="flex items-center justify-between">
              <UiButton variant="ghost" icon={<ArrowLeft size={16} />} onClick={() => goToStep(2)}>
                Back
              </UiButton>
              <UiButton
                variant="primary"
                size="lg"
                loading={busy}
                icon={<ArrowRight size={17} />}
                onClick={continueFromStep3}
              >
                Continue to AI setup
              </UiButton>
            </div>
          </div>
        )}

        {/* ------------ STEP 4 ------------ */}
        {step === 4 && (
          <div className="space-y-5">
            {step4Loading && !modelsInfo && <PageLoader label="Loading AI models and templates…" />}

            {templates.length > 0 && (
              <Card>
                <div className="mb-4">
                  <h2 className="font-display text-xl font-medium text-ink">
                    Start from an industry template
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">
                    Applying a template adds ready-made FAQs, a welcome message and quick-reply
                    buttons. You can edit or delete anything afterwards and re-apply others.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {templates.map((template) => {
                    const isApplied = tenant?.industry === template.key && entries.length > 0;
                    return (
                      <div
                        key={template.key}
                        className="flex flex-col rounded-xl border border-line bg-paper/40 p-4"
                      >
                        <img
                          src={`/demo/${template.key}.jpg`}
                          alt={`${template.name} sample`}
                          loading="lazy"
                          className="mb-3 h-32 w-full rounded-lg object-cover"
                        />
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-ink">{template.name}</h3>
                          {isApplied && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-dark">
                              <Check size={11} /> Applied
                            </span>
                          )}
                        </div>
                        <p className="mt-1 flex-1 text-xs leading-relaxed text-muted">
                          {template.description}
                        </p>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-muted">
                            {template.knowledgeCount} entries · {template.welcomeButtons.length} buttons
                          </span>
                          <UiButton
                            variant="secondary"
                            size="sm"
                            loading={applyingKey === template.key}
                            onClick={() => applyTemplate(template.key)}
                          >
                            {isApplied ? 'Apply again' : 'Apply template'}
                          </UiButton>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            {modelsInfo && (
              <Card>
                <div className="mb-4 flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-paper text-ink-soft">
                    <Sparkles size={18} />
                  </span>
                  <div>
                    <h2 className="font-display text-xl font-medium text-ink">NVIDIA AI engine</h2>
                    <p className="text-xs text-muted">
                      Powered by NVIDIA NIM (OpenAI-compatible API). Your key is encrypted at rest.
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Toggle
                      checked={aiEnabled}
                      onChange={setAiEnabled}
                      label="AI auto-replies"
                      description="When off, incoming chats wait for you in the inbox."
                    />
                    <Toggle
                      checked={handoffEnabled}
                      onChange={setHandoffEnabled}
                      label="Human handoff"
                      description="Escalate frustration or unknown questions with a Talk to a Human button."
                    />
                  </div>

                  <Field
                    label="NVIDIA model"
                    hint="Fast models answer in ~1 second. Quality models are better for complex quotes."
                  >
                    <Select value={model} onChange={(event) => setModel(event.target.value)}>
                      {modelsInfo.models.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label} — {item.note}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <Field
                    label="NVIDIA API key"
                    hint={
                      modelsInfo.platformKeyAvailable
                        ? 'A platform key is already configured. Paste your own nvapi-… key to use your NVIDIA account instead.'
                        : 'The platform has no shared key. Paste your own nvapi-… key from build.nvidia.com.'
                    }
                  >
                    <Input
                      type="password"
                      autoComplete="off"
                      value={apiKey}
                      onChange={(event) => {
                        setApiKey(event.target.value);
                        if (event.target.value) setClearKey(false);
                      }}
                      placeholder={modelsInfo.hasTenantKey ? 'Saved key on file — paste to replace' : 'nvapi-…'}
                    />
                  </Field>

                  {(modelsInfo.hasTenantKey || clearKey) && (
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-soft">
                      <input
                        type="checkbox"
                        checked={clearKey}
                        onChange={(event) => setClearKey(event.target.checked)}
                        className="h-4 w-4 rounded border-line accent-ink"
                      />
                      Remove my saved NVIDIA key and fall back to the platform key
                    </label>
                  )}
                </div>
              </Card>
            )}

            <Card>
              <div className="mb-4">
                <h2 className="font-display text-xl font-medium text-ink">
                  Welcome message & quick replies
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">
                  These are the first options your assistant can offer. Use{' '}
                  <code className="rounded bg-paper px-1 py-0.5 text-[11px]">{'{business}'}</code>{' '}
                  to insert your business name automatically.
                </p>
              </div>
              <div className="space-y-4">
                <Field label="Welcome message">
                  <Textarea
                    value={welcomeMessage}
                    onChange={(event) => setWelcomeMessage(event.target.value)}
                    rows={3}
                    maxLength={1000}
                    placeholder="Hi! Welcome to {business}. How can we help you today?"
                  />
                </Field>
                <Field
                  label="Menu heading (optional)"
                  hint="Shown above the numbered menu when WhatsApp buttons are unavailable or links are added."
                >
                  <Input
                    value={menuHeader}
                    onChange={(event) => setMenuHeader(event.target.value)}
                    maxLength={200}
                    placeholder="Choose what you need:"
                  />
                </Field>
                <Field
                  label="Menu footer (optional)"
                  hint="A short closing line below the options."
                >
                  <Input
                    value={menuFooter}
                    onChange={(event) => setMenuFooter(event.target.value)}
                    maxLength={300}
                    placeholder="Reply with a number or tap an option."
                  />
                </Field>
                <Field
                  label="Quick-reply menu options"
                  hint="Up to 12 options. Add an optional decorative icon and website link to each."
                >
                  <WelcomeButtonsEditor value={welcomeButtons} onChange={setWelcomeButtons} />
                </Field>
              </div>
            </Card>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <UiButton variant="ghost" icon={<ArrowLeft size={16} />} onClick={() => goToStep(3)}>
                Back
              </UiButton>
              <UiButton
                variant="whatsapp"
                size="lg"
                loading={busy}
                icon={<Rocket size={17} />}
                onClick={finish}
              >
                Finish setup & open dashboard
              </UiButton>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
