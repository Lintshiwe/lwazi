import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  QrCode,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Unplug,
} from 'lucide-react';
import { api, errorMessage } from '../api';
import type { LiveWahaState } from '../types';
import { Alert, Button, cx, Spinner, StatusPill, useToast } from './ui';

interface ConnectPanelProps {
  onStatusChange?: (status: string) => void;
  /** Start the WAHA session automatically if it is currently stopped (used in onboarding). */
  autoConnect?: boolean;
  className?: string;
}

const QR_MAX_AGE_MS = 14000;

export function ConnectPanel({ onStatusChange, autoConnect = false, className }: ConnectPanelProps) {
  const toast = useToast();
  const [live, setLive] = useState<Pick<LiveWahaState, 'status' | 'phone' | 'pushName' | 'engine'> | null>(
    null
  );
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<'connect' | 'restart' | 'disconnect' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const qrRef = useRef<{ url: string | null; at: number }>({ url: null, at: 0 });
  const lastStatus = useRef<string>('');
  const statusCb = useRef(onStatusChange);
  statusCb.current = onStatusChange;
  const autoDone = useRef(false);

  const setQrUrl = useCallback((url: string | null) => {
    qrRef.current = { url, at: url ? Date.now() : 0 };
    setQr(url);
  }, []);

  const refresh = useCallback(
    async (forceQr = false) => {
      const data = await api<LiveWahaState>('/waha/status');
      const previous = lastStatus.current;
      lastStatus.current = data.status;
      setLive({
        status: data.status,
        phone: data.phone,
        pushName: data.pushName,
        engine: data.engine,
      });

      if (data.status === 'SCAN_QR_CODE') {
        const stale = !qrRef.current.url || Date.now() - qrRef.current.at > QR_MAX_AGE_MS;
        if (forceQr && data.qr) {
          setQrUrl(data.qr);
        } else if (stale) {
          try {
            const fresh = await api<{ status: string; qr: string | null }>('/waha/qr');
            if (fresh.qr) setQrUrl(fresh.qr);
          } catch {
            if (data.qr) setQrUrl(data.qr);
          }
        }
      } else if (qrRef.current.url) {
        setQrUrl(null);
      }

      if (data.status !== previous) statusCb.current?.(data.status);
    },
    [setQrUrl]
  );

  const connect = useCallback(async () => {
    setAction('connect');
    setError(null);
    try {
      await api('/waha/connect', { method: 'POST', json: {} });
      await refresh(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setAction(null);
      setBusy(false);
    }
  }, [refresh]);

  // Initial load + polling every 3 seconds. Poll pauses while the tab is hidden.
  useEffect(() => {
    let cancelled = false;
    let inFlight = false;

    const tick = async () => {
      if (inFlight || document.hidden) return;
      inFlight = true;
      try {
        if (!cancelled) {
          await refresh();
          if (!cancelled) setError(null);
        }
      } catch (err) {
        if (!cancelled) setError((prev) => prev ?? errorMessage(err));
      } finally {
        inFlight = false;
      }
    };

    void tick();
    const timer = window.setInterval(tick, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [refresh]);

  // Auto-start the session once if asked (onboarding step 2).
  useEffect(() => {
    if (!autoConnect || autoDone.current || !live) return;
    if (live.status === 'STOPPED' || live.status === 'FAILED') {
      autoDone.current = true;
      void connect();
    }
  }, [autoConnect, live, connect]);

  async function restart() {
    setAction('restart');
    setError(null);
    try {
      await api('/waha/restart', { method: 'POST', json: {} });
      setQrUrl(null);
      await refresh(true);
      toast('A fresh QR code is on its way', 'info');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setAction(null);
    }
  }

  async function disconnect() {
    if (!window.confirm('Disconnect this WhatsApp number? The AI will stop replying until you connect again.')) {
      return;
    }
    setAction('disconnect');
    setError(null);
    try {
      await api('/waha/disconnect', { method: 'POST', json: {} });
      setQrUrl(null);
      await refresh();
      toast('WhatsApp disconnected', 'info');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setAction(null);
    }
  }

  if (!live) {
    return (
      <div className={cx('flex items-center gap-3 rounded-2xl border border-line bg-white p-5', className)}>
        <Spinner />
        <div>
          <div className="text-sm font-medium text-ink">Checking WhatsApp status…</div>
          <div className="text-xs text-muted">Talking to the WAHA gateway</div>
        </div>
      </div>
    );
  }

  if (live.status === 'WORKING') {
    return (
      <div
        className={cx(
          'overflow-hidden rounded-2xl border border-[#cfe8d6] bg-gradient-to-br from-[#f3fbf5] to-white shadow-soft',
          className
        )}
      >
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-dark text-white shadow-[0_8px_18px_-8px_rgba(18,140,74,0.8)]">
              <CheckCircle2 size={22} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-ink">WhatsApp is connected</h3>
                <StatusPill status="WORKING" />
              </div>
              <p className="mt-1 text-sm text-ink-soft">
                {live.pushName ? <span className="font-medium">{live.pushName}</span> : 'Your business number'}
                {live.phone ? (
                  <>
                    {' · '}
                    <span className="font-mono text-[13px]">+{live.phone.replace(/^\+/, '')}</span>
                  </>
                ) : (
                  ' · Ready to receive messages'
                )}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                <ShieldCheck size={13} className="text-brand-dark" />
                Incoming messages are forwarded to your AI assistant automatically.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={restart}
              loading={action === 'restart'}
              disabled={action !== null}
              icon={<RotateCw size={14} />}
            >
              Restart
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={disconnect}
              loading={action === 'disconnect'}
              disabled={action !== null}
              icon={<Unplug size={14} />}
            >
              Disconnect
            </Button>
          </div>
        </div>
        {error && (
          <div className="px-5 pb-5 sm:px-6">
            <Alert>{error}</Alert>
          </div>
        )}
      </div>
    );
  }

  const waitingQr = live.status === 'SCAN_QR_CODE';
  const starting = live.status === 'STARTING' || busy || action === 'connect';

  return (
    <div
      className={cx(
        'overflow-hidden rounded-2xl border border-line bg-white shadow-soft',
        className
      )}
    >
      <div className="flex flex-col items-center gap-5 p-5 sm:flex-row sm:items-start sm:gap-7 sm:p-6">
        <div className="relative flex h-[212px] w-[212px] shrink-0 items-center justify-center rounded-2xl border border-line bg-paper p-2.5">
          {waitingQr && qr ? (
            <>
              <img
                src={qr}
                alt="WhatsApp QR code — scan with your phone to connect"
                className="h-full w-full rounded-xl bg-white object-contain p-2"
              />
              <span className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full border border-line bg-white text-brand-dark shadow-soft">
                <Smartphone size={14} />
              </span>
            </>
          ) : starting ? (
            <div className="flex flex-col items-center gap-2.5 text-center text-sm text-muted">
              <Loader2 size={28} className="animate-spin text-brand-dark" />
              <span>Starting your WhatsApp session…</span>
              <span className="text-xs">Generating a secure QR code</span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2.5 px-4 text-center text-sm text-muted">
              <QrCode size={34} className="text-ink-soft" />
              <span className="font-medium text-ink-soft">QR code not active</span>
              <span className="text-xs leading-relaxed">
                Click <span className="font-medium">Connect WhatsApp</span> to start the session and generate a QR
                code.
              </span>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-xl font-medium text-ink">
              {waitingQr ? 'Scan to link your WhatsApp' : 'Connect your WhatsApp number'}
            </h3>
            <StatusPill status={live.status} />
          </div>

          {waitingQr ? (
            <ol className="mt-3 space-y-2 text-sm text-ink-soft">
              {[
                'Open WhatsApp on your phone (WhatsApp or WhatsApp Business).',
                'Go to Settings → Linked Devices → Link a Device.',
                'Point your camera at this QR code. This page updates automatically.',
              ].map((step, index) => (
                <li key={step} className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-paper text-[11px] font-semibold text-ink-soft">
                    {index + 1}
                  </span>
                  <span className="leading-snug">{step}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
              When you click connect, the server starts a dedicated WhatsApp session for your business and shows a
              QR code here. Scan it once from your phone and the AI assistant goes live.
            </p>
          )}

          {live.status === 'FAILED' && (
            <Alert tone="warning" className="mt-4">
              The last QR code expired before it was scanned. Connect again to create a fresh session.
            </Alert>
          )}

          {error && (
            <div className="mt-4">
              <Alert>
                <span className="flex items-start gap-1.5">
                  <AlertCircle size={14} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </span>
              </Alert>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {waitingQr ? (
              <>
                <Button
                  variant="whatsapp"
                  size="sm"
                  onClick={() => {
                    void refresh(true);
                  }}
                  icon={<RefreshCw size={14} />}
                >
                  Refresh QR
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={restart}
                  loading={action === 'restart'}
                  disabled={action !== null}
                  icon={<RotateCw size={14} />}
                >
                  Restart session
                </Button>
              </>
            ) : (
              <Button
                variant="whatsapp"
                onClick={connect}
                loading={starting}
                disabled={action !== null || busy}
                icon={<QrCode size={16} />}
              >
                {starting ? 'Starting session…' : 'Connect WhatsApp'}
              </Button>
            )}
          </div>

          {waitingQr && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
              <Check size={13} className="text-brand-dark" />
              The QR code refreshes automatically. It expires after a few minutes for security.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
