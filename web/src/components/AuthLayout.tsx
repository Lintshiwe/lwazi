import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BrainCircuit, Check, QrCode, ShieldCheck, Sparkles } from 'lucide-react';
import { Logo } from './Logo';

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Brand panel */}
      <aside className="relative hidden w-[46%] max-w-[620px] shrink-0 overflow-hidden border-r border-line bg-paper p-10 text-ink lg:flex lg:flex-col xl:p-14">
        <div className="dot-grid pointer-events-none absolute inset-0 opacity-50" />
        <div className="pointer-events-none absolute -bottom-24 -left-20 h-80 w-80 rounded-full bg-brand/15 blur-3xl" />
        <div className="pointer-events-none absolute -right-20 top-10 h-64 w-64 rounded-full bg-coral/10 blur-3xl" />

        <div className="relative">
          <Link to="/" className="inline-flex" aria-label="Lwazi home">
            <Logo />
          </Link>
        </div>

        <div className="relative mt-auto">
          <div className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-[11.5px] font-medium text-brand-dark">
            <Sparkles size={13} />
            Your WhatsApp, on autopilot
          </div>
          <h2 className="mt-5 font-display text-[40px] font-medium leading-[1.08] tracking-[-0.025em] text-ink xl:text-[48px]">
            Every customer gets an answer. Even at <em className="italic text-brand-dark">22:00.</em>
          </h2>
          <div className="mt-8 space-y-4">
            {[
              {
                icon: QrCode,
                title: 'Connect in one scan',
                body: 'Scan a live QR code and your dedicated WhatsApp session starts immediately.',
              },
              {
                icon: BrainCircuit,
                title: 'Trained on your business',
                body: 'FAQs, prices, photos and videos stay isolated to your account.',
              },
              {
                icon: ShieldCheck,
                title: 'Human when it matters',
                body: 'The assistant hands over tricky chats and captures leads for you.',
              },
            ].map((item) => (
              <div key={item.title} className="flex items-start gap-3.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-white text-brand-dark shadow-soft">
                  <item.icon size={17} />
                </div>
                <div>
                  <div className="text-sm font-medium text-ink">{item.title}</div>
                  <div className="mt-0.5 text-[13px] leading-relaxed text-muted">{item.body}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-6 text-xs text-muted">
            {['Self-hosted', 'MIT licensed', 'Encrypted AI keys'].map((item) => (
              <span key={item} className="inline-flex items-center gap-1.5">
                <Check size={13} className="text-brand-dark" />
                {item}
              </span>
            ))}
          </div>
        </div>
      </aside>

      {/* Form panel */}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between px-5 py-5 sm:px-8 lg:hidden">
          <Link to="/" aria-label="Lwazi home">
            <Logo compact />
          </Link>
          <Link to="/" className="text-sm font-medium text-muted hover:text-ink">
            Back to site
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 py-6 sm:px-8 sm:py-12">
          <div className="w-full max-w-[420px] animate-fade-up">
            <h1 className="font-display text-[34px] font-medium leading-[1.1] tracking-[-0.025em] text-ink sm:text-[38px]">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">{subtitle}</p>
            <div className="mt-7">{children}</div>
            <div className="mt-6 text-sm text-muted">{footer}</div>
          </div>
        </div>
        <div className="hidden px-8 pb-6 text-center text-xs text-muted lg:block">
          Need help? Check the project README for setup and troubleshooting.
        </div>
      </main>
    </div>
  );
}
