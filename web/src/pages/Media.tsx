import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, FileVideo, ImagePlus, Images, Trash2, Upload } from 'lucide-react';
import { api, errorMessage } from '../api';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Spinner,
  useToast,
} from '../components/ui';
import { fileSize, timeAgo } from '../lib/format';
import type { MediaAsset } from '../types';
import { cx } from '../components/ui';

export function MediaPage() {
  const toast = useToast();
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'image' | 'video'>('all');

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);

  useEffect(() => {
    api<{ assets: MediaAsset[] }>('/media')
      .then((res) => {
        setAssets(res.assets);
        setError('');
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const filtered = useMemo(() => {
    if (kindFilter === 'all') return assets;
    return assets.filter((asset) => asset.kind === kindFilter);
  }, [assets, kindFilter]);

  const counts = useMemo(
    () => ({
      all: assets.length,
      image: assets.filter((asset) => asset.kind === 'image').length,
      video: assets.filter((asset) => asset.kind === 'video').length,
    }),
    [assets]
  );

  const resetForm = () => {
    setFile(null);
    setCaption('');
    setTags('');
    setUploadError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const upload = async () => {
    if (!file) {
      setUploadError('Choose a JPEG, PNG, WebP image or MP4 video first.');
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      const form = new FormData();
      form.append('file', file);
      if (caption.trim()) form.append('caption', caption.trim());
      if (tags.trim()) form.append('tags', tags.trim());
      const res = await api<{ asset: MediaAsset }>('/media', { method: 'POST', body: form });
      setAssets((current) => [res.asset, ...current]);
      resetForm();
      toast('Media uploaded to your library');
    } catch (err) {
      setUploadError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const remove = async (id: string) => {
    setBusyDeleteId(id);
    try {
      await api(`/media/${id}`, { method: 'DELETE' });
      setAssets((current) => current.filter((asset) => asset.id !== id));
      setDeletingId(null);
      toast('Media deleted', 'info');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyDeleteId(null);
    }
  };

  const copyUrl = async (asset: MediaAsset) => {
    const absolute = `${window.location.origin}${asset.url}`;
    try {
      await navigator.clipboard.writeText(absolute);
      toast('Media URL copied');
    } catch {
      toast(absolute, 'info');
    }
  };

  return (
    <div>
      <PageHeader
        title="Media library"
        subtitle="Upload photos and videos your AI or your team can send in WhatsApp. Tag them (e.g. price list, menu, specials) so the AI picks the right one."
      />

      {error && (
        <Alert tone="error" className="mb-5">
          {error}
        </Alert>
      )}

      <Card className="mb-6">
        <div className="mb-4 flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-paper text-ink-soft">
            <ImagePlus size={18} />
          </span>
          <div>
            <h2 className="font-display text-lg font-medium text-ink">Upload new media</h2>
            <p className="text-xs text-muted">JPEG, PNG, WebP or MP4 · up to 25 MB per file</p>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
          <label
            className={cx(
              'flex min-h-[180px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-line bg-paper/50 text-center transition hover:border-brand-dark hover:bg-brand-soft/40',
              file && 'border-solid border-line bg-wa p-0'
            )}
          >
            {file && previewUrl ? (
              file.type.startsWith('video/') ? (
                <video src={previewUrl} className="h-full max-h-[200px] w-full object-cover" muted controls />
              ) : (
                <img src={previewUrl} alt="Selected upload preview" className="h-full max-h-[200px] w-full object-cover" />
              )
            ) : (
              <span className="flex flex-col items-center gap-2 px-4 py-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-ink-soft shadow-soft">
                  <Upload size={19} />
                </span>
                <span className="text-sm font-medium text-ink">Click to choose a file</span>
                <span className="text-xs text-muted">or drop it here on desktop</span>
              </span>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,video/mp4"
              className="sr-only"
              onChange={(event) => {
                setFile(event.target.files?.[0] || null);
                setUploadError('');
              }}
            />
          </label>

          <div className="flex flex-col gap-3">
            {file && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-paper px-3 py-2 text-xs text-ink-soft">
                <span className="truncate">
                  {file.name} · {fileSize(file.size)}
                </span>
                <button type="button" onClick={resetForm} className="shrink-0 font-medium text-muted hover:text-ink">
                  Remove
                </button>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Caption">
                <Input
                  value={caption}
                  onChange={(event) => setCaption(event.target.value)}
                  placeholder="e.g. Summer specials menu"
                  maxLength={400}
                />
              </Field>
              <Field label="Trigger tags" hint="Comma separated: menu, specials, price list">
                <Input
                  value={tags}
                  onChange={(event) => setTags(event.target.value)}
                  placeholder="menu, specials, prices"
                  maxLength={400}
                />
              </Field>
            </div>
            {uploadError && <Alert tone="error">{uploadError}</Alert>}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted">
                {caption.trim() || 'Images and videos can be sent by AI when customers ask.'}
              </p>
              <Button variant="primary" loading={uploading} icon={<Upload size={15} />} onClick={() => void upload()}>
                Upload media
              </Button>
            </div>
          </div>
        </div>
      </Card>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(
          [
            { key: 'all', label: `All (${counts.all})` },
            { key: 'image', label: `Photos (${counts.image})` },
            { key: 'video', label: `Videos (${counts.video})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setKindFilter(tab.key)}
            className={cx(
              'rounded-full border px-3.5 py-1.5 text-xs font-medium transition',
              kindFilter === tab.key
                ? 'border-ink bg-ink text-canvas'
                : 'border-line bg-white text-ink-soft hover:bg-paper'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : assets.length === 0 ? (
        <EmptyState
          icon={<Images size={20} />}
          title="No media in your library yet"
          description="Upload your price list, menu, portfolio photos or a short promo video. Tagging them helps the AI attach the right picture to the right question."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Images size={20} />}
          title={`No ${kindFilter === 'image' ? 'photos' : 'videos'} yet`}
          description="Switch the filter to All, or upload a new file above."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((asset) => (
            <Card key={asset.id} padding="none" className="overflow-hidden">
              <div className="group relative aspect-[4/3] bg-wa">
                {asset.kind === 'image' ? (
                  <img
                    src={asset.url}
                    alt={asset.caption || asset.originalName}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <video src={asset.url} controls preload="metadata" className="h-full w-full object-cover" />
                )}
                <span className="absolute left-2.5 top-2.5">
                  <Badge tone={asset.kind === 'image' ? 'green' : 'ink'} className="shadow-soft">
                    {asset.kind === 'image' ? 'Photo' : 'Video'}
                  </Badge>
                </span>
              </div>

              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-ink">
                      {asset.caption || asset.originalName}
                    </h3>
                    <p className="mt-0.5 truncate text-[11.5px] text-muted">
                      {asset.originalName} · {fileSize(asset.size)} · {timeAgo(asset.createdAt)}
                    </p>
                  </div>
                  <span className="shrink-0 text-muted">
                    {asset.kind === 'image' ? <ImagePlus size={16} /> : <FileVideo size={16} />}
                  </span>
                </div>

                <div className="mt-2.5 flex min-h-[22px] flex-wrap gap-1.5">
                  {(asset.tags || '')
                    .split(',')
                    .map((tag) => tag.trim())
                    .filter(Boolean)
                    .map((tag) => (
                      <span key={tag} className="rounded-md bg-paper px-2 py-0.5 text-[10.5px] font-medium text-muted">
                        #{tag}
                      </span>
                    ))}
                  {!asset.tags && <span className="text-[11px] text-muted">No tags — AI can still send it by name or caption.</span>}
                </div>

                {deletingId === asset.id ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#efcfcf] bg-[#fdf5f5] px-3 py-2 text-xs text-[#8c2f2f]">
                    <span>Delete this file?</span>
                    <span className="flex items-center gap-1.5">
                      <Button
                        variant="danger"
                        size="sm"
                        loading={busyDeleteId === asset.id}
                        onClick={() => void remove(asset.id)}
                      >
                        Delete
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setDeletingId(null)}>
                        Cancel
                      </Button>
                    </span>
                  </div>
                ) : (
                  <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-line-soft pt-3">
                    <button
                      type="button"
                      onClick={() => void copyUrl(asset)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-soft transition hover:text-ink"
                    >
                      <Copy size={13} />
                      Copy URL
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingId(asset.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted transition hover:bg-[#fbeaea] hover:text-danger"
                    >
                      <Trash2 size={13} />
                      Delete
                    </button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
