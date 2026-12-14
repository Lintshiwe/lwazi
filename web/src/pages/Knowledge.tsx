import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../api';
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
  useToast,
} from '../components/ui';
import { KNOWLEDGE_TYPES, timeAgo } from '../lib/format';
import type { KnowledgeEntry } from '../types';

const TYPE_TONES: Record<string, 'neutral' | 'green' | 'blue' | 'amber' | 'red'> = {
  faq: 'neutral',
  pricing: 'green',
  service: 'blue',
  hours: 'amber',
  policy: 'red',
};

interface FormState {
  type: string;
  title: string;
  content: string;
  tags: string;
}

const EMPTY_FORM: FormState = { type: 'faq', title: '', content: '', tags: '' };

export function KnowledgePage() {
  const toast = useToast();
  const [entries, setEntries] = useState<KnowledgeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<KnowledgeEntry | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await api<{ entries: KnowledgeEntry[] }>('/knowledge');
      setEntries(res.entries);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (typeFilter !== 'all' && entry.type !== typeFilter) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.content.toLowerCase().includes(q) ||
        (entry.tags || '').toLowerCase().includes(q)
      );
    });
  }, [entries, search, typeFilter]);

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: entries.length };
    for (const entry of entries) result[entry.type] = (result[entry.type] || 0) + 1;
    return result;
  }, [entries]);

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (entry: KnowledgeEntry) => {
    setEditing(entry);
    setForm({
      type: entry.type,
      title: entry.title,
      content: entry.content,
      tags: entry.tags || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const save = async () => {
    if (!form.title.trim() || !form.content.trim()) {
      setFormError('Title and content are both required.');
      return;
    }
    setSaving(true);
    setFormError('');
    const payload = {
      type: form.type,
      title: form.title.trim(),
      content: form.content.trim(),
      tags: form.tags.trim(),
    };
    try {
      if (editing) {
        const res = await api<{ entry: KnowledgeEntry }>(`/knowledge/${editing.id}`, {
          method: 'PUT',
          json: payload,
        });
        setEntries((current) => current.map((entry) => (entry.id === editing.id ? res.entry : entry)));
        toast('Knowledge entry updated');
      } else {
        const res = await api<{ entry: KnowledgeEntry }>('/knowledge', {
          method: 'POST',
          json: payload,
        });
        setEntries((current) => [res.entry, ...current]);
        toast('Knowledge entry added');
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    setBusyDeleteId(id);
    try {
      await api(`/knowledge/${id}`, { method: 'DELETE' });
      setEntries((current) => current.filter((entry) => entry.id !== id));
      setDeletingId(null);
      toast('Knowledge entry deleted', 'info');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyDeleteId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Knowledge base"
        subtitle="Everything your AI is allowed to use when answering customers. Keep prices, services, hours and policies up to date here."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={openAdd}>
            Add entry
          </Button>
        }
      />

      {error && (
        <Alert tone="error" className="mb-5">
          {error}
        </Alert>
      )}

      <Card padding="sm" className="mb-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search entries by title, content or tag…"
              className="pl-9"
              aria-label="Search knowledge entries"
            />
          </div>
          <Select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            className="sm:w-[190px]"
            aria-label="Filter by type"
          >
            <option value="all">All types ({counts.all || 0})</option>
            {KNOWLEDGE_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label} ({counts[type.value] || 0})
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<BookOpen size={20} />}
          title="Your assistant has nothing to learn from yet"
          description="Add FAQs, a price list, service descriptions and your business hours. Without knowledge entries the AI will hand chats over to you instead of guessing."
          action={
            <Button variant="primary" icon={<Plus size={16} />} onClick={openAdd}>
              Add your first entry
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search size={20} />}
          title="No matching entries"
          description="Try a different search term or switch the type filter back to All types."
        />
      ) : (
        <div className="grid gap-3.5 md:grid-cols-2">
          {filtered.map((entry) => {
            const typeLabel = KNOWLEDGE_TYPES.find((t) => t.value === entry.type)?.label || entry.type;
            const tags = (entry.tags || '')
              .split(',')
              .map((tag) => tag.trim())
              .filter(Boolean);
            return (
              <Card key={entry.id} padding="sm" className="flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Badge tone={TYPE_TONES[entry.type] || 'neutral'}>{typeLabel}</Badge>
                    <h3 className="mt-2 text-[15px] font-semibold leading-snug text-ink">{entry.title}</h3>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(entry)}
                      aria-label={`Edit ${entry.title}`}
                      className="rounded-lg p-2 text-muted transition hover:bg-paper hover:text-ink"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingId(entry.id)}
                      aria-label={`Delete ${entry.title}`}
                      className="rounded-lg p-2 text-muted transition hover:bg-[#fbeaea] hover:text-danger"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
                <p className="mt-2 flex-1 whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-soft line-clamp-5">
                  {entry.content}
                </p>
                {deletingId === entry.id && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#efcfcf] bg-[#fdf5f5] px-3 py-2 text-xs text-[#8c2f2f]">
                    <span>Delete this entry?</span>
                    <span className="flex items-center gap-1.5">
                      <Button
                        variant="danger"
                        size="sm"
                        loading={busyDeleteId === entry.id}
                        onClick={() => void remove(entry.id)}
                      >
                        Delete
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setDeletingId(null)}>
                        Cancel
                      </Button>
                    </span>
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3">
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md bg-paper px-2 py-0.5 text-[10.5px] font-medium text-muted"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                  <span className="text-[10.5px] text-muted">Updated {timeAgo(entry.updatedAt)}</span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit knowledge entry' : 'Add knowledge entry'}
        description="Write in plain language. The AI uses this entry verbatim when relevant to a customer's question."
        wide
      >
        <div className="space-y-4">
          {formError && <Alert tone="error">{formError}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type">
              <Select
                value={form.type}
                onChange={(event) => setForm({ ...form, type: event.target.value })}
              >
                {KNOWLEDGE_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Title">
              <Input
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                placeholder="e.g. Fade haircut price"
                maxLength={160}
              />
            </Field>
          </div>
          <Field label="Content" hint="Include exact prices in rand, service names, durations or policies where relevant.">
            <Textarea
              value={form.content}
              onChange={(event) => setForm({ ...form, content: event.target.value })}
              rows={8}
              maxLength={8000}
              placeholder="e.g. A skin fade costs R180 and takes about 45 minutes. We accept card and cash."
            />
          </Field>
          <Field label="Tags (optional)" hint="Comma separated keywords that help you and the AI recognise the topic.">
            <Input
              value={form.tags}
              onChange={(event) => setForm({ ...form, tags: event.target.value })}
              placeholder="haircut, fade, price"
              maxLength={400}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={saving} onClick={() => void save()}>
              {editing ? 'Save changes' : 'Add entry'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
