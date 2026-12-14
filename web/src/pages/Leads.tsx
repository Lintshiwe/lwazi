import { useEffect, useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2, UserPlus, Users } from 'lucide-react';
import { api, errorMessage, getToken } from '../api';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Textarea,
  cx,
  useToast,
} from '../components/ui';
import { dateTime, timeAgo } from '../lib/format';
import type { Lead } from '../types';

const STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
] as const;

type LeadStatus = (typeof STATUSES)[number]['value'];

const STATUS_TONE: Record<LeadStatus, 'green' | 'amber' | 'red' | 'blue'> = {
  new: 'blue',
  contacted: 'amber',
  won: 'green',
  lost: 'red',
};

const SOURCE_LABEL: Record<string, string> = {
  whatsapp: 'WhatsApp',
  ai: 'AI captured',
  manual: 'Manual',
};

interface LeadForm {
  name: string;
  phone: string;
  email: string;
  interest: string;
  notes: string;
  status: LeadStatus;
}

const EMPTY_FORM: LeadForm = {
  name: '',
  phone: '',
  email: '',
  interest: '',
  notes: '',
  status: 'new',
};

export function LeadsPage() {
  const toast = useToast();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | LeadStatus>('all');
  const [exporting, setExporting] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Lead | null>(null);
  const [form, setForm] = useState<LeadForm>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState<Lead | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    api<{ leads: Lead[] }>('/leads')
      .then((res) => {
        setLeads(res.leads);
        setError('');
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: leads.length };
    for (const lead of leads) result[lead.status] = (result[lead.status] || 0) + 1;
    return result;
  }, [leads]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((lead) => {
      if (statusFilter !== 'all' && lead.status !== statusFilter) return false;
      if (!q) return true;
      return [lead.name, lead.phone, lead.email, lead.interest, lead.notes]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));
    });
  }, [leads, search, statusFilter]);

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (lead: Lead) => {
    setEditing(lead);
    setForm({
      name: lead.name || '',
      phone: lead.phone || '',
      email: lead.email || '',
      interest: lead.interest || '',
      notes: lead.notes || '',
      status: (lead.status as LeadStatus) || 'new',
    });
    setFormError('');
    setModalOpen(true);
  };

  const save = async () => {
    if (!form.name.trim() && !form.phone.trim()) {
      setFormError('Add at least a name or a phone number.');
      return;
    }
    setSaving(true);
    setFormError('');
    const payload = {
      name: form.name.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      interest: form.interest.trim() || null,
      notes: form.notes.trim() || null,
      status: form.status,
    };
    try {
      if (editing) {
        const res = await api<{ lead: Lead }>(`/leads/${editing.id}`, { method: 'PATCH', json: payload });
        setLeads((current) =>
          current.map((lead) => (lead.id === editing.id ? { ...lead, ...res.lead } : lead))
        );
        toast('Lead updated');
      } else {
        const res = await api<{ lead: Lead }>('/leads', {
          method: 'POST',
          json: { ...payload, name: form.name.trim() || undefined, phone: form.phone.trim() || undefined, email: form.email.trim() || undefined, interest: form.interest.trim() || undefined, notes: form.notes.trim() || undefined, source: 'manual' },
        });
        setLeads((current) => [res.lead, ...current]);
        toast('Lead added');
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (lead: Lead, status: LeadStatus) => {
    setUpdatingId(lead.id);
    try {
      const res = await api<{ lead: Lead }>(`/leads/${lead.id}`, { method: 'PATCH', json: { status } });
      setLeads((current) => current.map((item) => (item.id === lead.id ? { ...item, ...res.lead } : item)));
      toast(`Marked as ${STATUSES.find((s) => s.value === status)?.label.toLowerCase()}`);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusyDelete(true);
    try {
      await api(`/leads/${deleting.id}`, { method: 'DELETE' });
      setLeads((current) => current.filter((lead) => lead.id !== deleting.id));
      toast('Lead deleted', 'info');
      setDeleting(null);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyDelete(false);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const token = getToken();
      const res = await fetch('/api/leads/export.csv', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        let message = 'Could not export leads';
        try {
          const body = await res.json();
          if (body?.error) message = body.error;
        } catch {
          /* ignore */
        }
        if (res.status === 401) window.location.href = '/login';
        throw new Error(message);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `leads-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast('Leads exported to CSV');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Leads"
        subtitle="Bookings and enquiries captured by your AI assistant or saved by your team. Export them to CSV for your CRM or spreadsheet."
        actions={
          <>
            <Button
              variant="secondary"
              loading={exporting}
              icon={<Download size={15} />}
              onClick={() => void exportCsv()}
            >
              Export CSV
            </Button>
            <Button variant="primary" icon={<Plus size={16} />} onClick={openAdd}>
              Add lead
            </Button>
          </>
        }
      />

      {error && (
        <Alert tone="error" className="mb-5">
          {error}
        </Alert>
      )}

      <Card padding="sm" className="mb-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(['all', ...STATUSES.map((s) => s.value)] as const).map((key) => {
              const label = key === 'all' ? 'All' : STATUSES.find((s) => s.value === key)?.label;
              const active = statusFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={cx(
                    'rounded-full border px-3 py-1.5 text-xs font-medium transition',
                    active
                      ? 'border-ink bg-ink text-canvas'
                      : 'border-line bg-white text-ink-soft hover:bg-paper'
                  )}
                >
                  {label} ({counts[key] || 0})
                </button>
              );
            })}
          </div>
          <div className="relative w-full lg:w-[300px]">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, phone, interest…"
              className="pl-9"
              aria-label="Search leads"
            />
          </div>
        </div>
      </Card>

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : leads.length === 0 ? (
        <EmptyState
          icon={<Users size={20} />}
          title="No leads yet"
          description="When a customer shares their name, number or what they want, your AI captures it here automatically. You can also save a lead manually from the inbox or with the Add lead button."
          action={
            <Button variant="primary" icon={<UserPlus size={16} />} onClick={openAdd}>
              Add your first lead
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search size={20} />}
          title="No leads match these filters"
          description="Try another search term or clear the status filter."
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <>
          {/* Desktop table */}
          <Card padding="none" className="hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line bg-paper/60 text-[11px] font-semibold uppercase tracking-wide text-muted">
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Interest</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((lead) => (
                    <tr key={lead.id} className="border-b border-line-soft last:border-0 hover:bg-paper/30">
                      <td className="px-4 py-3.5 align-top">
                        <div className="font-medium text-ink">{lead.name || 'Unnamed customer'}</div>
                        {lead.phone && <div className="mt-0.5 text-xs text-muted">{lead.phone}</div>}
                        {lead.email && <div className="mt-0.5 text-xs text-muted">{lead.email}</div>}
                        {lead.notes && (
                          <div className="mt-1 line-clamp-2 max-w-[260px] text-xs text-muted">{lead.notes}</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top text-[13px] text-ink-soft">
                        {lead.interest || <span className="text-muted">—</span>}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <Select
                          value={lead.status}
                          disabled={updatingId === lead.id}
                          onChange={(event) => void changeStatus(lead, event.target.value as LeadStatus)}
                          aria-label={`Status for ${lead.name || lead.phone || 'lead'}`}
                          className="w-[132px] px-2.5 py-1.5 text-xs"
                        >
                          {STATUSES.map((status) => (
                            <option key={status.value} value={status.value}>
                              {status.label}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <Badge tone={lead.source === 'ai' ? 'green' : lead.source === 'whatsapp' ? 'blue' : 'neutral'}>
                          {SOURCE_LABEL[lead.source] || lead.source}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 align-top text-xs text-muted" title={dateTime(lead.createdAt)}>
                        {timeAgo(lead.createdAt)}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${lead.name || 'lead'}`}
                            onClick={() => openEdit(lead)}
                            className="rounded-lg p-2 text-muted transition hover:bg-paper hover:text-ink"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${lead.name || 'lead'}`}
                            onClick={() => setDeleting(lead)}
                            className="rounded-lg p-2 text-muted transition hover:bg-[#fbeaea] hover:text-danger"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {filtered.map((lead) => (
              <Card key={lead.id} padding="sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-ink">{lead.name || 'Unnamed customer'}</h3>
                    {lead.phone && <p className="mt-0.5 text-xs text-muted">{lead.phone}</p>}
                    {lead.email && <p className="text-xs text-muted">{lead.email}</p>}
                  </div>
                  <Badge tone={STATUS_TONE[(lead.status as LeadStatus) || 'new'] || 'neutral'}>
                    {STATUSES.find((s) => s.value === lead.status)?.label || lead.status}
                  </Badge>
                </div>
                {lead.interest && (
                  <p className="mt-2.5 text-[13px] text-ink-soft">
                    <span className="font-medium text-ink">Interested in: </span>
                    {lead.interest}
                  </p>
                )}
                {lead.notes && <p className="mt-1.5 text-xs leading-relaxed text-muted">{lead.notes}</p>}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3">
                  <span className="text-[11px] text-muted">
                    {SOURCE_LABEL[lead.source] || lead.source} · {timeAgo(lead.createdAt)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Select
                      value={lead.status}
                      disabled={updatingId === lead.id}
                      onChange={(event) => void changeStatus(lead, event.target.value as LeadStatus)}
                      aria-label="Lead status"
                      className="w-[118px] px-2 py-1 text-xs"
                    >
                      {STATUSES.map((status) => (
                        <option key={status.value} value={status.value}>
                          {status.label}
                        </option>
                      ))}
                    </Select>
                    <button
                      type="button"
                      aria-label="Edit lead"
                      onClick={() => openEdit(lead)}
                      className="rounded-lg p-2 text-muted hover:bg-paper hover:text-ink"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete lead"
                      onClick={() => setDeleting(lead)}
                      className="rounded-lg p-2 text-muted hover:bg-[#fbeaea] hover:text-danger"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit lead' : 'Add lead'}
        description={editing ? 'Update this customer’s details or pipeline status.' : 'Capture a walk-in, phone or referral lead so nothing slips through.'}
      >
        <div className="space-y-4">
          {formError && <Alert tone="error">{formError}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name">
              <Input
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Customer name"
                maxLength={120}
              />
            </Field>
            <Field label="Phone">
              <Input
                value={form.phone}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
                placeholder="+27 82 123 4567"
                maxLength={40}
              />
            </Field>
            <Field label="Email" className="sm:col-span-2">
              <Input
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                placeholder="customer@example.com"
                maxLength={160}
              />
            </Field>
            <Field label="Interested in" className="sm:col-span-2">
              <Input
                value={form.interest}
                onChange={(event) => setForm({ ...form, interest: event.target.value })}
                placeholder="e.g. Fade + beard trim, kitchen tap repair"
                maxLength={240}
              />
            </Field>
            <Field label="Status">
              <Select
                value={form.status}
                onChange={(event) => setForm({ ...form, status: event.target.value as LeadStatus })}
              >
                {STATUSES.map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Notes" className="sm:col-span-2">
              <Textarea
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
                placeholder="Preferred time, budget, location, follow-up date…"
                maxLength={1000}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void save()}>
              {editing ? 'Save changes' : 'Add lead'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete lead"
        description="This cannot be undone. The WhatsApp conversation itself is not deleted."
      >
        <p className="text-sm leading-relaxed text-ink-soft">
          Delete <strong>{deleting?.name || deleting?.phone || 'this lead'}</strong> from your pipeline?
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleting(null)}>
            Cancel
          </Button>
          <Button variant="danger" loading={busyDelete} onClick={() => void confirmDelete()}>
            Delete lead
          </Button>
        </div>
      </Modal>
    </div>
  );
}
