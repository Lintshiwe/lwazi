import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  BrainCircuit,
  Building2,
  Check,
  ClipboardList,
  Clock,
  ImagePlay,
  Menu,
  MessageCircle,
  QrCode,
  Scissors,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UploadCloud,
  UserRoundCheck,
  UtensilsCrossed,
  Workflow,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { Logo } from '../components/Logo';

const FEATURES = [
  {
    icon: BrainCircuit,
    title: 'Answers from your knowledge base',
    body: 'Upload your FAQs, price list, services, policies and trading hours. The assistant answers strictly from your content — never from guesswork.',
  },
  {
    icon: ImagePlay,
    title: 'Rich WhatsApp replies',
    body: 'Send product photos, promo videos and quick-reply buttons. If the WhatsApp engine cannot render buttons, Lwazi falls back to a poll or numbered menu automatically.',
  },
  {
    icon: UserRoundCheck,
    title: 'Human handoff that knows when',
    body: 'Frustrated customer or a question outside your knowledge base? The bot offers a “Talk to a Human” button and pauses until your team takes over.',
  },
  {
    icon: ClipboardList,
    title: 'Leads captured while you work',
    body: 'Every booking or buying intent becomes a lead with name, number and interest. Export the whole pipeline to CSV in one click.',
  },
  {
    icon: ShieldCheck,
    title: 'Humanised, anti-ban delivery',
    body: 'Seen receipts, typing indicators and a natural 1.2–2.5 second pause before each reply. Only replies to inbound messages — never cold outreach.',
  },
  {
    icon: Building2,
    title: 'Built for many businesses',
    body: 'Every account gets its own WhatsApp session, knowledge base, media library, chat history and encrypted AI key. One deployment, many tenants.',
  },
];

const STEPS = [
  {
    icon: Building2,
    title: 'Create your business profile',
    body: 'Sign up, set your trading hours and pick your local timezone. South African businesses start on Africa/Johannesburg.',
  },
  {
    icon: QrCode,
    title: 'Scan your WhatsApp QR',
    body: 'Click Connect and scan the live QR code with WhatsApp on your phone. Your dedicated session starts instantly.',
  },
  {
    icon: UploadCloud,
    title: 'Teach it your business',
    body: 'Add FAQs and prices, upload photos and videos, and start from a salon, trades, takeaway or retail template.',
  },
  {
    icon: Sparkles,
    title: 'Let the assistant work',
    body: 'Choose an NVIDIA model, customise your welcome buttons and watch conversations, leads and handoffs roll into one inbox.',
  },
];

const INDUSTRIES = [
  {
    key: 'salon',
    icon: Scissors,
    name: 'Salon & Barbershop',
    tagline: 'Price lists, style photos and Saturday bookings.',
    prompts: ['How much for a fade and beard trim?', 'Show me your braid styles', 'Book me for Saturday'],
  },
  {
    key: 'trades',
    icon: Wrench,
    name: 'Trades & Plumber',
    tagline: 'Service areas, call-out fees and emergency triage.',
    prompts: ['Do you cover Sandton?', 'What is your call-out fee?', 'I have a burst geyser'],
  },
  {
    key: 'takeaway',
    icon: UtensilsCrossed,
    name: 'Takeaway & Restaurant',
    tagline: 'Menus, specials, delivery zones and collection times.',
    prompts: ['Send me tonight’s specials', 'Do you deliver to Randburg?', 'How long for a large order?'],
  },
  {
    key: 'retail',
    icon: ShoppingBag,
    name: 'Retail & E-Commerce',
    tagline: 'Product info, stock checks and order updates.',
    prompts: ['Is this available in size M?', 'Send a photo of the brown bag', 'How much is delivery?'],
  },
];

const FAQS = [
  {
    q: 'Which WhatsApp engines are supported?',
    a: 'Lwazi runs on WAHA. The default GOWS engine is lightweight and ideal for small servers. Switch to WEBJS or WPP through environment settings if you want native WhatsApp button messages — otherwise the bot smartly falls back to polls or numbered menus.',
  },
  {
    q: 'Do I need my own NVIDIA API key?',
    a: 'No. The operator can set a platform-wide NVIDIA_API_KEY in the server .env, or each business can paste its own key in the dashboard. Tenant keys are encrypted at rest with AES-256-GCM.',
  },
  {
    q: 'Can I still reply manually?',
    a: 'Always. Open the Inbox to read a conversation and reply with text, photos, videos or quick-reply buttons. Pause the AI for a chat with one click, then resume whenever you are ready.',
  },
  {
    q: 'How is each business kept separate?',
    a: 'Every tenant has its own WAHA session, scoped API queries, isolated knowledge base, media library, conversations, leads and encrypted AI key. Access tokens are verified on every request.',
  },
];

export function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-ink">
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-line/70 bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link to="/" aria-label="Lwazi home">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-ink-soft md:flex">
            <a href="#features" className="transition hover:text-ink">
              Features
            </a>
            <a href="#how-it-works" className="transition hover:text-ink">
              How it works
            </a>
            <a href="#industries" className="transition hover:text-ink">
              Industries
            </a>
            <a href="#faq" className="transition hover:text-ink">
              FAQ
            </a>
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            <Link
              to="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-ink-soft transition hover:bg-paper hover:text-ink"
            >
              Sign in
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-canvas transition hover:bg-[#2b2b28]"
            >
              Start free
              <ArrowRight size={15} />
            </Link>
          </div>
          <button
            type="button"
            className="rounded-lg p-2 text-ink md:hidden"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {menuOpen && (
          <div className="border-t border-line bg-canvas px-5 pb-5 pt-3 md:hidden">
            <div className="flex flex-col gap-1 text-sm font-medium">
              {[
                ['Features', '#features'],
                ['How it works', '#how-it-works'],
                ['Industries', '#industries'],
                ['FAQ', '#faq'],
              ].map(([label, href]) => (
                <a
                  key={href}
                  href={href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-ink-soft hover:bg-paper"
                >
                  {label}
                </a>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link
                to="/login"
                className="rounded-lg border border-line bg-white px-4 py-2.5 text-center text-sm font-medium"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-ink px-4 py-2.5 text-center text-sm font-medium text-canvas"
              >
                Start free
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="hairline-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
        <div className="pointer-events-none absolute -right-32 top-10 h-[420px] w-[420px] rounded-full bg-brand/15 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 top-72 h-[320px] w-[320px] rounded-full bg-coral/10 blur-3xl" />

        <div className="relative mx-auto grid max-w-6xl gap-14 px-5 pb-20 pt-14 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:pb-28 lg:pt-20">
          <div className="animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-white/80 px-3 py-1.5 text-xs font-medium text-ink-soft shadow-soft">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand opacity-70" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-dark" />
              </span>
              Open-source WhatsApp AI for growing businesses
            </div>
            <h1 className="mt-6 font-display text-[42px] font-medium leading-[1.06] tracking-[-0.03em] text-ink sm:text-[56px] lg:text-[64px]">
              Your next employee answers WhatsApp in{' '}
              <em className="italic text-brand-dark">seconds.</em>
            </h1>
            <p className="mt-5 max-w-xl text-[16.5px] leading-relaxed text-ink-soft">
              Lwazi turns your business WhatsApp into a 24/7 assistant that knows your prices, sends your photos and
              videos, books customers and hands over to you the moment a human is needed.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                to="/register"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3.5 text-[15px] font-semibold text-[#062b16] shadow-[0_16px_36px_-16px_rgba(18,140,74,0.95)] transition hover:bg-[#4ade80] active:scale-[0.99]"
              >
                Start free — connect WhatsApp
                <ArrowRight size={17} />
              </Link>
              <a
                href="#how-it-works"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-white px-6 py-3.5 text-[15px] font-medium text-ink transition hover:border-[#cfc6bb] hover:bg-paper"
              >
                See how it works
              </a>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-muted">
              {['Live QR connect', 'NVIDIA NIM powered', 'MIT licensed'].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <Check size={14} className="text-brand-dark" strokeWidth={2.6} />
                  {item}
                </span>
              ))}
            </div>
          </div>

          {/* Chat mockup */}
          <div className="relative mx-auto w-full max-w-[420px] animate-fade-up [animation-delay:120ms]">
            <div className="absolute -right-3 -top-5 z-20 hidden rounded-xl border border-line bg-white px-3.5 py-2.5 shadow-lift sm:block">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-soft text-brand-dark">
                  <ClipboardList size={14} />
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">Lead captured</div>
                  <div className="text-xs font-medium text-ink">Thabo M. · Saturday 10:00</div>
                </div>
              </div>
            </div>
            <div className="absolute -bottom-5 -left-4 z-20 hidden rounded-xl border border-line bg-white px-3.5 py-2.5 shadow-lift sm:block">
              <div className="flex items-center gap-2 text-xs">
                <Zap size={14} className="text-warning" />
                <span className="font-medium text-ink">Replied from your price list</span>
              </div>
              <div className="mt-0.5 text-[10.5px] text-muted">2.1s humanised pause · no hallucinated prices</div>
            </div>
            <div className="overflow-hidden rounded-[34px] border border-[#24333b] bg-[#0e171d] p-2.5 shadow-[0_40px_80px_-30px_rgba(11,20,26,0.55)]">
              <div className="overflow-hidden rounded-[26px] bg-wa">
                <div className="flex items-center gap-3 border-b border-white/5 bg-wa-panel px-4 py-3.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-soft text-brand-dark">
                    <Scissors size={17} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-semibold text-white">Sizwe’s Barbershop</div>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#25d366]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#25d366]" />
                      AI assistant · online
                    </div>
                  </div>
                  <Bot size={18} className="text-[#8696a0]" />
                </div>
                <div className="chat-wallpaper space-y-2.5 px-3.5 py-5">
                  <div className="max-w-[84%] rounded-xl rounded-tl-sm bg-wa-inbound px-3 py-2 text-[12.5px] leading-relaxed text-[#e9edef] shadow-sm">
                    Hi, how much for a haircut and beard trim? Do you have space on Saturday?
                    <div className="mt-1 text-right text-[9.5px] text-[#8696a0]">09:12</div>
                  </div>
                  <div className="ml-auto max-w-[88%] rounded-xl rounded-tr-sm bg-wa-bubble px-3 py-2 text-[12.5px] leading-relaxed text-[#e9edef] shadow-sm">
                    Hi! A haircut is <strong>R250</strong> and a beard trim &amp; shape-up is <strong>R120</strong>.
                    We’re open Saturdays 09:00–13:00 — I have 10:00 or 11:30 available. Which works for you?
                    <div className="mt-1 flex items-center justify-end gap-1 text-[9.5px] text-[#a9d8c8]">
                      09:12
                      <Check size={11} />
                      <Check size={11} className="-ml-2" />
                    </div>
                  </div>
                  <div className="ml-auto grid w-[88%] grid-cols-1 gap-1.5">
                    {['Book Saturday 10:00', 'See styles & prices', 'Talk to a human'].map((label) => (
                      <div
                        key={label}
                        className="rounded-lg bg-[#1f2c34] px-3 py-2 text-center text-[11.5px] font-medium text-[#7dd3a8]"
                      >
                        {label}
                      </div>
                    ))}
                    <div className="mt-0.5 text-right text-[9px] text-[#8696a0]">
                      Fallback to numbered menu on GOWS
                    </div>
                  </div>
                  <div className="ml-auto flex w-fit items-center gap-1 rounded-full bg-wa-inbound px-3 py-1.5">
                    <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[#8696a0]" />
                    <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[#8696a0] [animation-delay:150ms]" />
                    <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[#8696a0] [animation-delay:300ms]" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Stats strip */}
        <div className="relative border-y border-line bg-white/60">
          <div className="mx-auto grid max-w-6xl grid-cols-2 divide-x divide-line px-5 sm:grid-cols-4 sm:px-8">
            {[
              ['24/7', 'Always-on replies'],
              ['4', 'Industry starter kits'],
              ['< 3s', 'Typical AI answer time'],
              ['100%', 'Open source (MIT)'],
            ].map(([value, label], index) => (
              <div
                key={label}
                className={`px-4 py-6 text-center sm:py-7 ${index >= 2 ? 'border-t border-line sm:border-t-0' : ''}`}
              >
                <div className="font-display text-3xl font-medium text-ink">{value}</div>
                <div className="mt-1 text-xs font-medium uppercase tracking-[0.12em] text-muted">{label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="max-w-2xl">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-dark">Everything in one inbox</div>
          <h2 className="mt-3 font-display text-4xl font-medium leading-[1.1] tracking-[-0.025em] sm:text-[46px]">
            A serious assistant, not a <em className="italic text-coral">canned auto-reply.</em>
          </h2>
          <p className="mt-4 text-[16px] leading-relaxed text-muted">
            Built on WAHA for WhatsApp, NVIDIA NIM for intelligence and Fastify for speed — packaged so a small team
            can run it in a single Docker Compose stack.
          </p>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="group rounded-2xl border border-line bg-white p-6 shadow-soft transition duration-200 hover:-translate-y-0.5 hover:border-[#d3c9bd] hover:shadow-lift"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-paper text-ink transition group-hover:border-brand/40 group-hover:bg-brand-soft group-hover:text-brand-dark">
                <feature.icon size={19} />
              </div>
              <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.01em] text-ink">{feature.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{feature.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="border-y border-line bg-paper/70">
        <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-dark">Live in minutes</div>
              <h2 className="mt-3 font-display text-4xl font-medium leading-[1.1] tracking-[-0.025em] sm:text-[46px]">
                From sign-up to first answered chat in four steps.
              </h2>
            </div>
            <Link
              to="/register"
              className="inline-flex w-fit items-center gap-2 rounded-xl border border-line bg-white px-5 py-3 text-sm font-medium text-ink shadow-soft transition hover:border-[#cfc6bb]"
            >
              Try the wizard <ArrowRight size={15} />
            </Link>
          </div>
          <div className="mt-12 grid gap-4 md:grid-cols-4">
            {STEPS.map((step, index) => (
              <div key={step.title} className="relative rounded-2xl border border-line bg-white p-6 shadow-soft">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-ink text-canvas">
                    <step.icon size={18} />
                  </div>
                  <span className="font-display text-3xl text-[#d8cfc3]">0{index + 1}</span>
                </div>
                <h3 className="mt-4 text-[16px] font-semibold text-ink">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Industries */}
      <section id="industries" className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="max-w-2xl">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-dark">Starter templates</div>
          <h2 className="mt-3 font-display text-4xl font-medium leading-[1.1] tracking-[-0.025em] sm:text-[46px]">
            Pre-loaded for the way your customers actually talk.
          </h2>
          <p className="mt-4 text-[16px] leading-relaxed text-muted">
            Apply a template during onboarding to seed your knowledge base, welcome message and quick-reply buttons —
            then edit everything to match your business.
          </p>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          {INDUSTRIES.map((industry) => (
            <div
              key={industry.name}
              className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-soft transition hover:border-[#d3c9bd] hover:shadow-lift"
            >
              <img
                src={`/demo/${industry.key}.jpg`}
                alt={`${industry.name} example`}
                loading="lazy"
                className="h-40 w-full object-cover"
              />
              <div className="flex flex-1 flex-col p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand-dark">
                    <industry.icon size={20} />
                  </div>
                  <div>
                    <h3 className="text-[17px] font-semibold text-ink">{industry.name}</h3>
                    <p className="text-[13px] text-muted">{industry.tagline}</p>
                  </div>
                </div>
                <span className="rounded-full border border-line px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted">
                  Template
                </span>
              </div>
              <div className="mt-5 space-y-2">
                {industry.prompts.map((prompt) => (
                  <div
                    key={prompt}
                    className="flex items-center gap-2.5 rounded-xl rounded-tl-sm bg-paper px-3.5 py-2.5 text-[13px] text-ink-soft"
                  >
                    <MessageCircle size={14} className="shrink-0 text-muted" />
                    “{prompt}”
                  </div>
                ))}
              </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Architecture band */}
      <section className="bg-wa px-5 py-20 text-canvas sm:px-8 sm:py-24">
        <div className="dot-grid relative overflow-hidden rounded-[28px] border border-white/10 bg-wa-panel p-7 sm:p-12">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-brand/20 blur-3xl" />
          <div className="relative grid gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[#7dd3a8]">
                Self-hosted · multi-tenant
              </div>
              <h2 className="mt-3 font-display text-4xl font-medium leading-[1.1] tracking-[-0.02em] sm:text-[44px]">
                One deploy. Every customer gets their own lane.
              </h2>
              <p className="mt-4 max-w-lg text-[15.5px] leading-relaxed text-[#a9b4ba]">
                Run Lwazi for one shop or host it as a service for many. Each business gets an isolated WhatsApp
                session, knowledge base, media library, conversation history and lead table.
              </p>
              <div className="mt-7 flex flex-wrap gap-2">
                {['WAHA', 'NVIDIA NIM', 'Fastify + TypeScript', 'Prisma', 'SQLite / PostgreSQL', 'React + Tailwind', 'Docker Compose'].map(
                  (tech) => (
                    <span
                      key={tech}
                      className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#d5dde1]"
                    >
                      {tech}
                    </span>
                  )
                )}
              </div>
            </div>
            <div className="space-y-3">
              {[
                {
                  icon: MessageCircle,
                  title: 'Customer sends a WhatsApp message',
                  sub: 'WAHA forwards message, session status and poll vote events to the API.',
                },
                {
                  icon: Workflow,
                  title: 'Backend finds the tenant by session',
                  sub: 'Loads only that business’s knowledge base, media and the last 16 messages.',
                },
                {
                  icon: BrainCircuit,
                  title: 'NVIDIA NIM writes a structured reply',
                  sub: 'Returns text, buttons, media choice, handoff flag and lead details as JSON.',
                },
                {
                  icon: UserRoundCheck,
                  title: 'Humanised delivery + handoff',
                  sub: 'Seen → typing → natural pause → send. Frustration or unknowns pause the bot for a human.',
                },
              ].map((row, index) => (
                <div
                  key={row.title}
                  className="flex items-start gap-3.5 rounded-2xl border border-white/10 bg-[#0e171d]/80 p-4"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-[#7dd3a8]">
                    <row.icon size={17} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-white">
                      <span className="font-mono text-[11px] text-[#7dd3a8]">0{index + 1}</span>
                      {row.title}
                    </div>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-[#9aa7ae]">{row.sub}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-3xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="text-center">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-dark">Good to know</div>
          <h2 className="mt-3 font-display text-4xl font-medium tracking-[-0.025em] sm:text-[44px]">
            Questions, answered.
          </h2>
        </div>
        <div className="mt-10 divide-y divide-line rounded-2xl border border-line bg-white shadow-soft">
          {FAQS.map((faq, index) => {
            const open = openFaq === index;
            return (
              <div key={faq.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(open ? null : index)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4.5 text-left sm:px-6"
                  aria-expanded={open}
                >
                  <span className="text-[15px] font-medium text-ink">{faq.q}</span>
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line text-muted transition ${
                      open ? 'rotate-45 border-brand-dark/30 bg-brand-soft text-brand-dark' : ''
                    }`}
                  >
                    <span className="relative block h-3 w-3">
                      <span className="absolute left-0 top-1/2 h-[1.5px] w-3 -translate-y-1/2 rounded bg-current" />
                      <span className="absolute left-1/2 top-0 h-3 w-[1.5px] -translate-x-1/2 rounded bg-current" />
                    </span>
                  </span>
                </button>
                {open && (
                  <p className="px-5 pb-5 text-sm leading-relaxed text-muted sm:px-6">{faq.a}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* CTA */}
      <section className="px-5 pb-20 sm:px-8 sm:pb-28">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[28px] border border-[#24333b] bg-wa px-7 py-14 text-center text-canvas sm:px-12">
          <div className="dot-grid pointer-events-none absolute inset-0" />
          <div className="pointer-events-none absolute -bottom-28 left-1/2 h-64 w-[480px] -translate-x-1/2 rounded-full bg-brand/25 blur-3xl" />
          <div className="relative mx-auto max-w-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-[#062b16] shadow-[0_12px_30px_-10px_rgba(37,211,102,0.8)]">
              <Clock size={22} />
            </div>
            <h2 className="mt-6 font-display text-4xl font-medium leading-[1.08] tracking-[-0.02em] sm:text-[50px]">
              Put your WhatsApp on autopilot tonight.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-[15.5px] leading-relaxed text-[#a9b4ba]">
              Create your account, connect your number with a QR scan and upload what your customers ask about most.
              Your first AI reply can go out in under ten minutes.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                to="/register"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3.5 text-[15px] font-semibold text-[#062b16] transition hover:bg-[#4ade80]"
              >
                Create your free account <ArrowRight size={17} />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 px-6 py-3.5 text-[15px] font-medium text-canvas transition hover:bg-white/10"
              >
                Sign in to your dashboard
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 sm:flex-row sm:px-8">
          <Logo compact />
          <p className="text-center text-xs leading-relaxed text-muted sm:text-left">
            Open-source under the MIT License. Built with WAHA, NVIDIA NIM, Fastify and React.
          </p>
          <div className="flex items-center gap-4 text-xs font-medium text-muted">
            <Link to="/login" className="hover:text-ink">
              Sign in
            </Link>
            <Link to="/register" className="hover:text-ink">
              Get started
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
