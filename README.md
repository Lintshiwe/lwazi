# Lwazi: Multi-Tenant WhatsApp Bot SaaS

Lwazi is a production-ready, open-source WhatsApp automation platform for South African
businesses. Every customer registers a workspace, scans a WhatsApp QR code, uploads their own
FAQs, prices and media, and gets an AI assistant that answers customers on WhatsApp using
**only their own knowledge base**.

Built with **WAHA** (WhatsApp HTTP API), **NVIDIA NIM** (OpenAI-compatible LLMs), **Fastify +
Prisma** and **React + Vite + Tailwind CSS**. Runs on a single small VPS with Docker Compose.

Licensed under the [MIT License](./LICENSE).

> **Self-host edition: bring your own keys.** This repository is the complete, open-source
> application you run on **your own server**. There is no hosted service or shared WhatsApp
> number: you deploy the stack yourself and supply your own credentials in `.env` or the
> dashboard: your NVIDIA NIM API key (`NVIDIA_API_KEY`, or per workspace in Settings →
> AI assistant), the WAHA API key (`WAHA_API_KEY`), and your own WhatsApp number scanned from
> the dashboard QR code. Everything (knowledge base, media, conversations, leads) stays in your
> database and volumes.

---

## Highlights

- **Self-serve multi-tenant onboarding**: register, 4-step wizard (business profile → WhatsApp
  QR → knowledge & media → AI & welcome menu), all from the dashboard. Every profile field is
  optional, including the business name at registration (a name is derived from the email).
- **Demo media included**: new workspaces receive four sample photos (salon, trades, takeaway,
  retail) in the media library, and the template picker shows matching preview images. The
  samples are ordinary media assets marked with the `demo` tag, so the owner can delete them
  from **Media** at any time and upload their own.
- **Works for any business**: the four industry templates (salon, trades, takeaway, retail) are
  optional starters. Pick **Other / custom business type** to type any industry, or skip
  templates entirely and write your own knowledge, welcome message and menu.
- **Flexible decorated menus**: the welcome and AI menus support up to 12 options, each with an
  optional decorative icon and an optional website or booking link. You can also set a menu
  heading and footer. Up to three options are sent as native WhatsApp quick-reply buttons on
  supported engines, and 4-12 options are sent as a clickable WhatsApp poll (links are resolved
  when the customer picks the option). A numbered text menu with full links is only used if
  polling fails. A website field in the business profile is shared with the AI so it can hand
  out the right link.
- **Connect button starts the session**: clicking **Connect WhatsApp** in the dashboard or
  onboarding wizard creates/starts that tenant's WAHA session (`tenant_<id>`) and renders the
  live QR code with automatic refresh.
- **Rich WhatsApp replies**: text, images (JPEG/PNG/WebP), videos (MP4), voice notes
  (OGG/OPUS/MP3/M4A/WAV, converted by WAHA), documents (PDF, Office, CSV, TXT, ZIP), location
  pins, contact cards, and quick-reply buttons. Engines without native buttons automatically
  fall back to a WAHA poll, then to a numbered text menu. Button taps, poll votes and numeric
  replies are all handled.
- **Conversation extras**: quoted replies, emoji reactions on messages, read receipts
  (`message.ack`), contact/number validation before starting a chat, chat history import from
  WAHA, lead statuses mirrored to WhatsApp labels (`Lwazi: New`, `Lwazi: Contacted`,
  `Lwazi: Won`, `Lwazi: Lost`), and optional support for business WhatsApp groups.
- **Multiple images in one reply**: when a customer asks for all photos, a catalogue or the
  full range, the AI returns a list of matching media ids and Lwazi sends every image or video
  as a separate WhatsApp message (with each asset's caption), followed by the text and
  clickable follow-up options. Logos, founder portraits and brand-story assets are never sent
  for product requests unless the customer explicitly asks for the logo or founder, and a
  specific product request (for example bath bombs) is narrowed to matching product media.
  Single-image requests still attach one media item.
- **Tappable buttons more often**: the AI is prompted to include 2-3 short follow-up buttons on
  almost every reply. Up to three become native WhatsApp quick-reply buttons on supporting
  engines and 4-12 become a clickable poll, with a numbered menu as the final fallback.
- **Humanised delivery (anti-ban)**: inbound-only replies with `sendSeen` → `startTyping` →
  random 1.2-2.5 s delay → send → `stopTyping`.
- **RAG without a vector database**: the tenant's FAQs, pricing, services, hours and policies
  plus the last 16 messages and a media catalog are injected into every NVIDIA prompt. The model
  returns strict JSON with reply, buttons, optional media and handoff/lead-capture signals.
- **Owner relay with live queue**: customers can ask to speak to the owner, seller, manager or
  the person behind the business just by texting naturally (for example "Can I talk to the
  owner?") or by tapping the bot's **Talk to Owner** button. The owner chats with them through
  the dashboard Inbox while the customer stays on the business WhatsApp chat, so the owner's
  personal number is never exposed. Only one customer talks to the owner at a time; extra
  requests wait in a FIFO queue, are told their queue position by the bot, and are activated
  automatically when the owner presses **End owner chat**. Ending a waiting chat removes it
  from the queue and resumes the AI. The AI never answers over an active owner chat.
- **Customer care over WhatsApp**: the owner can save a private customer care WhatsApp
  number in Settings. When a client asks for the owner, the bot opens a session request and
  sends a WhatsApp message to that number ("New chat session opened for you") without revealing
  it to the client. The owner replies `ACCEPT` to start chatting or `DECLINE` to skip. While
  active, client messages are forwarded to the owner on WhatsApp and the owner's WhatsApp
  replies are delivered to the client from the business number. Reply `END` to close the
  session and automatically offer the next queued client to the owner. The dashboard Inbox
  still shows the same conversation and can be used for photos, voice notes and documents.
- **Human handoff**: frustration, complaints, or questions outside the knowledge base trigger
  a "Talk to Owner" button, pause the AI for that chat and flag it in the inbox.
- **Live inbox**: real-time conversations per tenant, manual replies with text, photo, video,
  voice note, document, buttons, location or contact card, quoted replies, message reactions,
  read receipt ticks, number-validated new chats, history import, pause/resume AI per chat,
  group badges and lead capture.
- **Leads pipeline**: AI-captured and manual leads, status tracking (`new → contacted → won /
  lost`), one-click CSV export.
- **Multi-tenant isolation**: every query is scoped by `tenantId`; each workspace has its own
  WAHA session, knowledge base, media library, conversations, leads and optional encrypted
  NVIDIA API key.
- **Lightweight**: SQLite by default (switch to PostgreSQL with one env var), no Redis, no
  queue, no browser needed when using the GOWS engine.

---

## Architecture

```text
                         ┌─────────────────────────────────────────────────┐
  Customers on WhatsApp  │                  Your VPS / Docker              │
  ─────────────────────► │                                                 │
                         │  ┌──────────────┐    webhook     ┌────────────┐  │
                         │  │     WAHA     │ ─────────────► │  Fastify   │  │
                         │  │ session per  │  message       │    API     │  │
                         │  │   tenant     │  session.status│  + Prisma  │  │
                         │  │  (GOWS)      │  poll.vote     │            │  │
                         │  └──────▲───────┘                └─────┬──────┘  │
                         │         │ sendText/Image/Video/        │         │
                         │         │ Buttons/Poll/Seen/Typing     │         │
                         │         │                              │         │
                         │         │        SQLite / PostgreSQL ◄─┘         │
                         │         │        ./uploads, ./.sessions        │
                         │         │                              │         │
                         │         │                        ┌─────▼──────┐  │
                         │         └────────────────────────│ NVIDIA NIM │──┼──► integrate.api.nvidia.com
                         │                                  └─────▲──────┘  │
                         │                                        │         │
                         │  Browser ──► nginx (React SPA) ──► API │         │
                         └─────────────────────────────────────────────────┘
```

**Message flow**

1. A customer messages the business WhatsApp number.
2. WAHA receives the message and POSTs a webhook to `http://api:3000/api/webhooks/waha`
   (authenticated with `X-Webhook-Secret`).
3. The API resolves the tenant from the WAHA session name, stores the conversation/message,
   deduplicates by WAHA message id, and checks whether AI is enabled, paused, or in handoff.
4. If the message is a button reply, poll vote, or numbered menu reply, it is mapped to the
   selected option.
5. The NVIDIA NIM model receives the tenant's business profile, opening hours, knowledge base,
   media catalog, welcome menu and recent history. It returns JSON:
   `{ reply, buttons, mediaId, handoff, handoffReason, captureLead }`.
6. The delivery service marks the message seen, starts typing, waits 1.2-2.5 s, sends the
   reply/media/buttons using the correct engine path, then stops typing.
7. If the model requests a handoff, the chat is flagged and auto-replies pause until an agent
   resumes AI from the inbox. Captured leads are saved automatically.

### System diagrams

The three diagrams below are the visual reference for how Lwazi is put together and how a WhatsApp message moves through it. Each is exported from the editable [Drawer](https://drawer-7be.pages.dev/) source in [`docs/diagrams/`](./docs/diagrams), and has a Mermaid equivalent plus extra notes in [`DIAGRAMS.md`](./docs/diagrams/DIAGRAMS.md).

#### 1. System architecture

![Lwazi system architecture diagram](./docs/diagrams/system-architecture.png)

This diagram shows the production deployment as one Docker Compose stack on a single small cloud VM (for example the Oracle Cloud micro instance used for testing). It covers:

- **Public entry point:** the browser dashboard talks to the `whatsapp-web` nginx container over HTTPS on port 80. nginx serves the React single-page app and proxies `/api/*` and `/uploads/*` to the API.
- **Application tier:** `whatsapp-api` is the Fastify 5 + Prisma service. It owns tenant auth, all `/api` routes, the bot engine, NVIDIA NIM calls, humanized delivery and tenant isolation. Its build is shown as three cards: HTTP routes, core services and data access.
- **WhatsApp gateway:** `whatsapp-waha` runs the WAHA GOWS engine. The API calls it over REST with `X-Api-Key`; WAHA calls back to the API with `message`, `session.status`, `poll.vote`, `message.ack` and `message.reaction` webhooks protected by `X-Webhook-Secret`. WAHA also holds the live WebSocket connection to WhatsApp (Meta) on behalf of each linked phone number.
- **Persistence:** `./data` holds the SQLite database (or PostgreSQL when configured), `./uploads` stores tenant media served under `/uploads/<tenantId>/`, and `./.sessions` keeps WAHA session credentials so linked numbers survive restarts.
- **External services:** customers chat with the business through WhatsApp, and the API sends retrieval-augmented prompts over HTTPS to `integrate.api.nvidia.com/v1` and receives structured JSON replies.

The architecture uses icons and shapes from Drawer library packs: C4 Architecture, Architecture diagram components, System Design Components, IT Logos and Oracle Cloud Infrastructure Icons. The exact items are credited in [`DIAGRAMS.md`](./docs/diagrams/DIAGRAMS.md). Editable source: [`system-architecture.drawer`](./docs/diagrams/system-architecture.drawer); Mermaid source: [`system-architecture.mmd`](./docs/diagrams/system-architecture.mmd).

#### 2. Use case diagram

![Lwazi use case diagram](./docs/diagrams/usecase-diagram.png)

This diagram maps the actors around the Lwazi system boundary and the 21 use cases they can perform, grouped into three coloured columns:

- **Setup and configuration (green):** the Business Owner (tenant admin) registers or logs in, completes the 4-step onboarding wizard, sets the business profile and operating hours, connects WhatsApp via a live QR code, manages the knowledge base and media library, configures the AI and welcome menu, and applies an industry template.
- **Inbox, leads and handoff (coral):** the Human Agent views the live inbox, replies manually with text, media or buttons, pauses and resumes AI per chat, manages leads and exports CSV, takes over handed-off chats and saves leads manually.
- **AI automation runtime (blue):** the runtime receives inbound WhatsApp webhooks, searches the tenant knowledge base, generates an AI reply from that knowledge plus recent history (which includes the knowledge-base search), captures leads automatically, sends rich media, sends buttons, a poll or a numbered text menu, and delivers replies with humanized typing and delays.

Actors outside the boundary show ownership and integration: the Business Owner drives setup use cases, the Human Agent drives inbox and handoff use cases, the Customer triggers the inbound webhook, and the NVIDIA NIM AI and WAHA Gateway provide reasoning and WhatsApp delivery. Editable source: [`usecase-diagram.drawer`](./docs/diagrams/usecase-diagram.drawer); Mermaid source: [`usecase-diagram.mmd`](./docs/diagrams/usecase-diagram.mmd).

#### 3. Activity diagram

![Lwazi activity diagram](./docs/diagrams/activity-diagram.png)

This swimlane diagram traces one complete inbound message through four lanes: **Customer**, **WAHA Gateway**, **Lwazi Bot Engine (API + NVIDIA NIM)** and **Human Agent (Inbox)**.

1. The customer sends a WhatsApp message. WAHA receives it and fires a webhook; the bot engine verifies the shared secret, maps the session name to a tenant and checks that the tenant and chat are valid (otherwise it ignores the request or returns 401).
2. The engine deduplicates the WAHA message ID, stores the inbound message, and checks whether AI is active for that chat. If AI is paused or the chat is already handed off, the Human Agent replies from the inbox instead.
3. For an active AI chat, the engine loads the tenant knowledge base, recent history and media catalog, then calls NVIDIA NIM. A successful call returns structured JSON; a failed call produces a fallback reply and a handoff button.
4. If the model detects frustration or a question outside the knowledge base, Lwazi sends a "Talk to a Human" button and pauses AI until an agent takes over in the inbox.
5. Otherwise the reply is delivered through the humanized WAHA flow: `sendSeen` → `startTyping` → a 1.2-2.5 s wait → send → `stopTyping`. The gateway sends it to the customer. Delivery errors are logged as a system message; successful conversations check for lead intent and save or update a lead when one is detected.

Editable source: [`activity-diagram.drawer`](./docs/diagrams/activity-diagram.drawer); Mermaid source: [`activity-diagram.mmd`](./docs/diagrams/activity-diagram.mmd).

---

## Project structure

```text
.
├── api/                          # Node.js + TypeScript + Fastify backend
│   ├── prisma/schema.prisma      # Tenant, Settings, Knowledge, Media, Conversation, Message, Lead
│   ├── scripts/prepare-db.mjs    # Switches Prisma provider between SQLite & PostgreSQL
│   ├── src/
│   │   ├── config.ts             # Environment configuration
│   │   ├── db.ts                 # Prisma client
│   │   ├── server.ts             # Fastify app, plugins, error handling, health check
│   │   ├── lib/                  # Crypto (AES-256-GCM), auth context, HttpError
│   │   ├── data/templates.ts     # SA industry starter templates (salon, trades, takeaway, retail)
│   │   ├── services/
│   │   │   ├── waha.ts           # Typed WAHA REST client
│   │   │   ├── ai.ts             # NVIDIA NIM prompt, JSON parsing, models list
│   │   │   ├── delivery.ts       # Humanised sending, buttons → poll → numbered menu fallback
│   │   │   ├── menu.ts           # Button normalisation & reply resolution
│   │   │   └── bot.ts            # Webhook orchestration, conversation state, lead capture
│   │   └── routes/               # auth, tenant, waha, knowledge, media, inbox, leads, dashboard, webhooks
│   ├── Dockerfile
│   └── docker-entrypoint.sh
├── web/                          # React 19 + Vite + Tailwind CSS v4 dashboard
│   ├── src/
│   │   ├── pages/                # Landing, Login, Register, Onboarding, AppLayout, Dashboard,
│   │   │                         # Inbox, Knowledge, Media, Leads, Settings
│   │   ├── components/           # UI kit, ConnectPanel (QR), editors, logo
│   │   ├── lib/format.ts         # SAST timezone, hours, phone formatting
│   │   ├── api.ts, context.tsx, types.ts
│   │   └── styles.css
│   ├── nginx.conf                # Serves SPA, proxies /api and /uploads to the API
│   └── Dockerfile
├── docker-compose.yml            # waha + api + web
├── setup.sh                      # One-command bootstrap (secrets, dirs, build, health wait)
├── .env.example
├── LICENSE
└── README.md
```

---

## Quick start

### Prerequisites

- Docker Engine 24+ with the Compose v2 plugin
- ~2 GB RAM free on the host (WAHA GOWS needs ~200 MB per active session; `latest` image
  downloads Chromium)
- A free [NVIDIA API key](https://build.nvidia.com) (or let each tenant paste their own)

### One command

```bash
chmod +x setup.sh
./setup.sh
```

`setup.sh` will:

1. Check Docker and Compose.
2. Create `data/` (SQLite), `uploads/` (media) and `.sessions/` (WAHA sessions).
3. Copy `.env.example` → `.env` and generate random `JWT_SECRET`, `WAHA_API_KEY` and
   `WAHA_WEBHOOK_SECRET` values.
4. Build and start `waha`, `api` and `web` with Docker Compose.
5. Wait for `GET /api/health` and print the dashboard URL.

Then open **http://localhost:8080**, create an account, and complete onboarding.

### Manual start

```bash
cp .env.example .env
# edit .env: set JWT_SECRET, WAHA_API_KEY, WAHA_WEBHOOK_SECRET, NVIDIA_API_KEY (and optionally WAHA_IMAGE)
docker compose up -d --build
curl http://localhost:3000/api/health
```

### First WhatsApp connection

1. Register at `/register`.
2. In onboarding (or the dashboard), press **Connect WhatsApp**.
3. The backend creates the WAHA session `tenant_<id>` and starts it.
4. A QR code appears after a few seconds and refreshes automatically. On your phone open
   **WhatsApp → Settings → Linked Devices → Link a Device** and scan it.
5. When the status changes to **WORKING**, the dashboard shows the connected number and name.
   Incoming messages are now answered by the AI (if enabled and a knowledge base / NVIDIA key
   is configured).

> **Local test without a phone?** You can still register, add knowledge/media, apply a
> template, configure the AI, and simulate the webhook with `curl` (see below); outbound
> WhatsApp sends will only succeed while a WAHA session is `WORKING`.

### Lightweight image for small servers

The default image `devlikeapro/waha:latest` includes Chromium and works with every engine. For
a 1 GB RAM VPS or fast local tests, use the GOWS-only image (no browser, ~200 MB RAM per
session):

```env
WAHA_IMAGE=devlikeapro/waha:gows
WAHA_ENGINE=GOWS
```

The GOWS engine supports text, images, videos, polls, typing/seen and all incoming events.
Native quick-reply buttons (`sendButtons`) are attempted on `WEBJS`/`WPP`; on `GOWS` the
platform automatically uses a poll (or numbered text menu as a final fallback) and still
handles the customer's selection.

---

## Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `WEB_PORT` | `8080` | Host port for the web dashboard (nginx). |
| `API_PORT` | `3000` | Host port for the Fastify API. |
| `WAHA_PORT` | `3001` | Host port for the WAHA API. |
| `JWT_SECRET` | - | Secret used to sign tenant JWTs (also derives the media/key encryption key). **Required.** |
| `CORS_ORIGIN` | `http://localhost:8080` | Comma-separated allowed browser origins for direct API access. |
| `DATABASE_URL` | `file:/app/data/waha-saas.db` | SQLite path or `postgresql://user:pass@host:5432/db`. |
| `WAHA_IMAGE` | `devlikeapro/waha:latest` | WAHA Docker image; use `devlikeapro/waha:gows` for low-memory hosts. |
| `WAHA_ENGINE` | `GOWS` | Default WAHA engine (`GOWS`, `WEBJS`, `WPP`, `NOWEB`). |
| `WAHA_API_KEY` | - | Shared key for WAHA REST calls (`X-Api-Key`). **Required.** |
| `WAHA_WEBHOOK_SECRET` | - | Secret WAHA sends as `X-Webhook-Secret`; webhooks are rejected if it doesn't match. |
| `WAHA_BASE_URL` | `http://waha:3000` | Internal WAHA URL as seen from the API container. |
| `WAHA_MEDIA_BASE_URL` | `http://api:3000` | URL prefix WAHA uses to fetch uploaded media; must be reachable from the WAHA container. |
| `NVIDIA_API_KEY` | empty | Optional platform-wide default NVIDIA key. Tenants can override it in Settings. |
| `NVIDIA_BASE_URL` | `https://integrate.api.nvidia.com/v1` | OpenAI-compatible NVIDIA NIM endpoint. |
| `NVIDIA_MODEL` | `nvidia/nemotron-3.5-lightning-30b-a3b` | Default model for new workspaces / platform fallback. |
| `MAX_UPLOAD_MB` | `25` | Maximum size of an uploaded image/video. |
| `WAHA_MEM_LIMIT` | `1200m` | Docker memory limit for the WAHA container. |

The web container proxies `/api/` and `/uploads/` to the API, so in Docker you only need to
expose `WEB_PORT` (and optionally `API_PORT`/`WAHA_PORT` for local debugging). Put a TLS
reverse proxy (Caddy, Nginx, Traefik) in front of the web port in production.

---

## NVIDIA NIM setup

Lwazi uses the OpenAI-compatible endpoint
`https://integrate.api.nvidia.com/v1/chat/completions`.

- **Platform key**: set `NVIDIA_API_KEY` in `.env`. Every tenant without its own key uses it.
- **Per-tenant key**: a tenant can paste their own `nvapi-…` key in onboarding/Settings. It is
  encrypted with AES-256-GCM (key derived from `JWT_SECRET` and stored per workspace) and is
  never returned to the browser.

### Models

NVIDIA regularly retires models. The following were verified working in December 2026 and are
selectable in the dashboard:

| Model | Best for | Notes |
| --- | --- | --- |
| `nvidia/nemotron-3.5-lightning-30b-a3b` | Default, fast replies | Recommended for WhatsApp latency (~1-2.5s) |
| `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` | Lightweight alternative | Compact and fast (~1.5s) |
| `moonshotai/kimi-k3.1-pro` | Stronger multilingual replies | Slower (15s+ per reply) |

> Reasoning models on NVIDIA NIM can spend the whole token budget on hidden reasoning unless
> thinking is disabled. The API sends `chat_template_kwargs: { "enable_thinking": false }` for
> this reason; do not remove it or replies may come back empty.
>
> **Do not use** `meta/llama-3.1-70b-instruct`, `meta/llama-3.1-8b-instruct`,
> `meta/llama-3.3-70b-instruct`, `nvidia/llama-3.1-nemotron-70b-instruct`,
> `nvidia/llama-3.3-nemotron-super-49b-v1.5`, `nvidia/nemotron-3.5-bolt-e4b` or
> `nvidia/google/gemma-4-31b-it`: these are retired, degraded or unavailable on NVIDIA NIM.
> Check `GET https://integrate.api.nvidia.com/v1/models` with your key if a model starts
> failing, and update `NVIDIA_MODEL` or the model in Settings. The dashboard model list lives in
> `api/src/services/ai.ts` (`AI_MODELS`).

The model is instructed to return strict JSON only:

```json
{
  "reply": "A haircut is R150 and a beard trim is R80. Would you like to book?",
  "buttons": [{ "id": "book", "text": "Book Saturday" }, { "id": "services", "text": "All services" }],
  "mediaId": null,
  "handoff": false,
  "handoffReason": null,
  "captureLead": { "name": null, "phone": null, "interest": "Haircut + beard trim" }
}
```

`mediaId` must be the id of one of the tenant's uploaded media assets; the backend validates
the asset belongs to the same tenant. `captureLead` is stored as a lead (source `ai`). When
`handoff` is true, the reply includes a "Talk to a Human" button and the conversation is
paused for an agent.

---

## Multi-tenant hosting

- **Isolation boundary:** `tenantId` on every table. All API routes load the tenant from the
  JWT (`requireTenant`) and filter by it; there is no cross-tenant lookup by id without the
  tenant filter. Uploaded files live in `uploads/<tenantId>/` and WAHA sessions are named
  `tenant_<tenantId>`.
- **Webhook tenancy:** WAHA webhooks include the session name. The API resolves the owning
  tenant from `TenantSettings.wahaSession` and ignores events for unknown sessions. The shared
  `WAHA_WEBHOOK_SECRET` authenticates WAHA; the webhook route is public only in the sense that
  it doesn't require a JWT.
- **One WAHA instance per host is fine** for dozens of sessions in GOWS; each active session
  costs roughly 100-200 MB RAM. For larger scale, run multiple WAHA containers or
  `docker compose up --scale waha=N` is *not* supported with the bundled session volume. Deploy separate WAHA instances (and point each tenant to one) instead.
- **PostgreSQL:** the entrypoint runs `scripts/prepare-db.mjs` which rewrites
  `prisma/schema.prisma` to `provider = "postgresql"` when `DATABASE_URL` starts with
  `postgres://` or `postgresql://`, then generates the client and runs `prisma db push`. Point
  `DATABASE_URL` at a managed Postgres instance. Back up `data/` (SQLite), `uploads/` and
  `.sessions/` (WAHA credentials) regularly.
- **Reverse proxy & TLS:** expose only the web container behind Caddy/Nginx/Traefik with HTTPS.
  Set `CORS_ORIGIN` to your public origin(s). Consider `MAX_UPLOAD_MB` and WAHA memory limits
  appropriate for the host.
- **Secrets:** keep `.env` out of git (already in `.gitignore`). Rotate `JWT_SECRET`/WAHA keys
  if leaked; rotating `JWT_SECRET` logs users out and invalidates encrypted tenant NVIDIA keys
  (they would need to re-enter them).

### Small VPS example (1 vCPU / 1 GB RAM)

```env
WAHA_IMAGE=devlikeapro/waha:gows
WAHA_ENGINE=GOWS
WAHA_MEM_LIMIT=450m
DATABASE_URL=file:/app/data/waha-saas.db
```

Use a swap file if the host has ≤1 GB RAM, expose ports 80/443 through your cloud firewall,
and run `./setup.sh`. The API + web + WAHA GOWS stack idles at roughly 350-550 MB.

---

## Dashboard guide

- **Landing / Register / Login**: marketing page with sample industry photos and email/password
  accounts (JWT, bcrypt). The business name is optional at sign-up.
- **Onboarding wizard**
  1. Business profile, timezone (SAST by default) and weekly operating hours. All fields are
     optional and can be edited later; choose a preset business type or enter a custom one.
  2. WhatsApp connection: WAHA session is started automatically and the QR code is shown.
  3. Knowledge base + media library: add FAQs, pricing, services, hours, policies; upload
     images, videos, voice notes and documents with trigger tags. Four demo photos are already
     listed and can be deleted.
  4. AI & welcome menu: choose an industry template (with preview photo), select a model, paste
     an NVIDIA key (or use the platform key), customise the welcome message, menu heading and
     footer, and up to 12 menu options with optional icons and links.
- **Dashboard**: stats (conversations, inbound today, leads, handoffs), connection panel with
  live QR, setup checklist, recent conversations and AI status.
- **Inbox**: tenant conversations, live polling, message bubbles with media (photos, videos,
  audio player, document links, location pins, contact cards), manual replies as text, photo,
  video, voice note, document, up to three buttons, location or contact card. Any message can be
  quoted or reacted to. Outbound bubbles show read receipt ticks (pending, sent, delivered, read,
  error). The header offers **Import history** (pulls recent chats and messages from WAHA with
  deduplication) and **New chat** (checks the phone number on WhatsApp first). Each chat has AI
  pause/resume, handoff flags, a group badge for business groups, and a **Save lead** action.
  Manual replies pause the AI for that chat automatically. When a customer is in the owner
  relay queue, the header shows **Owner chat active**, **Session request sent to customer care**
  or **In owner queue** and offers **End owner chat**, **Cancel request** or **Remove from
  queue**. In **Settings -> WhatsApp**, the owner can save the private **Owner / customer care
  WhatsApp number** and toggle WhatsApp session requests. That number is stored separately
  from the public business profile and is never given to the AI or clients.
- **Knowledge**: searchable, editable entries (`faq`, `pricing`, `service`, `hours`, `policy`)
  with tags used by the AI.
- **Media**: upload/copy URL/delete images, videos, voice notes and documents with captions and
  tags. Media can be attached by the AI or sent manually from the inbox. New workspaces start
  with four demo photos; a note explains that they are samples for demonstration and can be
  removed with the trash button.
- **Leads**: filter by status, search, add/edit, change status inline, delete, export CSV.
  Changing a lead status also syncs the matching `Lwazi: <Status>` WhatsApp label onto the
  linked chat when the session is connected and labels are enabled (other labels are kept).
- **Settings**: business profile (optional website, custom business type) and hours, WhatsApp
  session details, group support and lead label sync toggles, business group list/create tool,
  AI toggles/key/model, welcome menu editor (heading, footer, up to 12 options with icons and
  links), industry templates with preview photos, and sign-out.

---

## API reference

All endpoints are prefixed with `/api`. Authenticated endpoints expect
`Authorization: Bearer <jwt>`. Errors are JSON: `{ "error": "message", "details"?: [...] }`.

### Public

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Liveness/DB check, engine and whether a platform NVIDIA key is configured. |
| `POST` | `/auth/register` | `{ email, password, businessName?, ownerName?, phone? }` → `{ token, tenant }`. If `businessName` is omitted a name is derived from the email. Four demo media assets are seeded. |
| `POST` | `/auth/login` | `{ email, password }` → `{ token, tenant }`. |
| `POST` | `/webhooks/waha` | WAHA events (`message`, `session.status`, `poll.vote`, `message.ack`, `message.reaction`). Requires `X-Webhook-Secret`. |

### Auth & tenant

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/auth/me` | Current tenant profile and settings. |
| `POST` | `/auth/logout` | Stateless acknowledgement. |
| `GET` | `/tenant` | Tenant profile. |
| `PUT` | `/tenant` | Update business profile (`businessName`, `ownerName`, `phone`, `website`, `timezone`, free-text `industry`), operating hours, onboarding flags. `website` accepts a full `http(s)://` URL or a bare domain and is normalised to `https://`. |
| `PUT` | `/tenant/settings` | Update `aiEnabled`, `handoffEnabled`, `groupsEnabled`, `labelsEnabled`, `nvidiaApiKey`, `clearNvidiaKey`, `nvidiaModel`, `welcomeMessage`, `welcomeButtons` (up to 12 items: `{ id?, text, icon?, url? }` or plain strings), `menuHeader`, `menuFooter`, `ownerWhatsApp` (private customer care number, local South African `0...` numbers are converted to `27...`), `ownerRelayEnabled`. Menu links must be valid `http(s)` URLs or bare domains. |
| `GET` | `/ai/models` | Available models, default, platform-key availability and selected model. |
| `GET` | `/templates` | Industry starter templates. |
| `POST` | `/tenant/templates/:key/apply` | Apply optional starter knowledge + welcome menu (`salon`, `trades`, `takeaway`, `retail`). Demo media is seeded if the workspace has none yet. |

### WhatsApp session

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/waha/connect` | Create/start the tenant's WAHA session (used by the dashboard Connect button). |
| `GET` | `/waha/status` | Live session status, connected phone/name and QR data URL when scanning. |
| `GET` | `/waha/qr` | QR data URL while status is `SCAN_QR_CODE`. |
| `POST` | `/waha/restart` | Restart the WAHA session (new QR if needed). |
| `POST` | `/waha/disconnect` | Log out and delete the WAHA session. |
| `GET` / `POST` | `/waha/groups` | List WhatsApp groups on the linked account / create a group after validating every participant number. Requires a `WORKING` session. |

### Knowledge, media, inbox, leads

| Method | Path | Description |
| --- | --- | --- |
| `GET` / `POST` | `/knowledge` | List / create knowledge entries. Fields: `type`, `title`, `content`, `tags?`. |
| `PUT` / `DELETE` | `/knowledge/:id` | Update / delete a tenant-scoped entry. |
| `GET` / `POST` | `/media` | List assets / upload multipart (`file`, `caption?`, `tags?`). Images (JPEG/PNG/WebP), video (MP4), audio (OGG/OPUS/MP3/M4A/AAC/WAV/WEBM) and documents (PDF, Office, CSV, TXT, ZIP). |
| `DELETE` | `/media/:id` | Delete asset and file. |
| `GET` | `/inbox/conversations?q=` | List tenant conversations (search) with total unread count, including `isGroup`. |
| `POST` | `/inbox/validate-number` | `{ phone }` checks a number on WhatsApp via WAHA (`numberExists`, `chatId`, `pn`). Requires a `WORKING` session. |
| `POST` | `/inbox/conversations` | `{ phone, name? }` validates the number on WhatsApp then creates/opens the chat. |
| `POST` | `/inbox/import` | `{ limitChats?, limitMessages? }` imports recent WAHA chats and messages (defaults 20 chats x 50 messages, deduplicated). |
| `POST` | `/inbox/conversations/:id/reactions` | `{ messageId, emoji }` sends a reaction (`emoji: ""` removes it). |
| `GET` | `/inbox/conversations/:id` | Conversation + last 200 messages (marks read, returns `{ conversation, messages }`). |
| `POST` | `/inbox/conversations/:id/read` | Mark read. |
| `POST` | `/inbox/conversations/:id/reply` | Manual reply: `{ type: 'text' \| 'image' \| 'video' \| 'audio' \| 'document' \| 'buttons' \| 'location' \| 'contact', text?, mediaId?, buttons?, replyTo?, latitude?, longitude?, title?, address?, contactName?, contactPhone?, contactOrg? }`; pauses AI for the chat. |
| `PATCH` | `/inbox/conversations/:id/ai` | `{ paused: boolean }`; resuming clears handoff (and ends an owner relay chat if active). |
| `POST` | `/inbox/conversations/:id/owner-chat/end` | End an active owner relay chat or remove a waiting customer from the owner queue, then activate and notify the next waiting customer. Returns `{ conversation, nextConversation, queueLength }`. |
| `GET` / `POST` | `/leads` | List (`?status=&q=`) / create lead. |
| `PATCH` / `DELETE` | `/leads/:id` | Update status/details / delete. |
| `GET` | `/leads/export.csv` | CSV download of tenant leads. |
| `GET` | `/dashboard` | Stats, connection, AI, setup checklist and recent conversations. |

### Webhook examples

Simulate an inbound message (secret must match `WAHA_WEBHOOK_SECRET`; replace session name):

```bash
curl -X POST http://localhost:3000/api/webhooks/waha \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Secret: $WAHA_WEBHOOK_SECRET" \
  -d '{
    "event": "message",
    "session": "tenant_<your-tenant-id>",
    "payload": {
      "id": "demo-msg-1",
      "from": "27821234567@c.us",
      "fromMe": false,
      "body": "How much is a haircut?",
      "timestamp": 1730000000
    }
  }'
```

`session.status` payloads look like:

```json
{ "event": "session.status", "session": "tenant_<id>", "payload": { "status": "WORKING" } }
```

`message.ack` payloads include `payload.id`, `payload.ack` and `payload.ackName` (ERROR -1, PENDING 0, SERVER 1, DEVICE 2, READ 3, PLAYED 4). `message.reaction` payloads include `payload.from`, `payload.participant` and `payload.reaction.{ text, messageId }`. In a group chat the chat id ends with `@g.us`, the sender is `payload.participant`, and messages are processed only when group support is enabled in Settings.

`poll.vote` payloads include `payload.vote.from` and `payload.vote.selectedOptions`.

---

## Anti-ban guidelines

WhatsApp aggressively bans numbers that look automated. Lwazi builds in several safeguards,
but you should also follow operational best practices:

**Built in**

- Replies only to inbound messages: never initiates chats or broadcasts.
- Human pacing: `sendSeen` → `startTyping` → random 1.2-2.5 s delay → send → `stopTyping`.
- Typing actions are best-effort and failures never block a reply.
- Per-tenant sessions, no shared session across businesses.
- AI handoff when a human is needed, so frustrated customers don't get loops of bot replies.
- Manual agent takeover pauses the AI for that chat.

**Operational recommendations**

- Use a dedicated SIM/number for the bot, warmed up gradually (start with low volume).
- Ask customers to opt in before messaging them; don't import lists or send cold messages.
- Avoid identical bulk replies; the AI generates contextual answers from your knowledge base.
- Don't send unsolicited media or links; attach media only when relevant.
- Monitor the inbox and take over conversations quickly; respond to handoffs.
- Keep `WAHA_ENGINE=GOWS` unless you specifically need native buttons; it is lighter and
  reliable for text/media/poll flows.
- Never share your WAHA API key or connect more than a few sessions from one residential IP
  at high volume.

---

## Local development (without Docker)

```bash
# API
cd api
npm install
cp ../.env.example .env    # or set DATABASE_URL="file:./dev.db", WAHA_BASE_URL=http://localhost:3001, etc.
npx prisma generate
npx prisma db push
npm run dev                # tsx watch src/server.ts on :3000
npm test                   # vitest

# Web (separate terminal)
cd web
npm install
npm run dev                # Vite on :5173, proxies /api and /uploads → :3000
```

Run WAHA locally with Docker: `docker run -it --rm -p 3001:3000 -e WHATSAPP_DEFAULT_ENGINE=GOWS -e WAHA_API_KEY=dev-key devlikeapro/waha:gows`.
Set `WAHA_WEBHOOK_URL` on WAHA to a reachable URL (e.g. an ngrok/smee tunnel) or configure
webhooks in WAHA. In Docker Compose this is handled automatically.

Build commands:

```bash
cd api && npm run build && npm test
cd web && npm run build
```

---

## Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| `docker compose` cannot connect to daemon | Start Docker (`sudo systemctl start docker`) or add your user to the `docker` group, then re-run `./setup.sh`. |
| API container restarts / healthcheck fails | Check `docker compose logs api`. Usually a missing secret in `.env` (`JWT_SECRET`, `WAHA_API_KEY`) or an empty `/app/data` volume permission. |
| QR code never appears | WAHA may still be starting or pulling its image; check `docker compose logs waha`. Press **Refresh QR** or **Restart session**. Note WAHA's first QR expires after ~60 s and retries a few times before `FAILED`; press **Restart**. |
| Status stays `STOPPED` / Connect does nothing | Confirm WAHA is reachable from the API (`WAHA_BASE_URL=http://waha:3000`) and `WAHA_API_KEY` matches in both services. Check `GET /waha/status`. |
| Webhooks return 401 | `WAHA_WEBHOOK_SECRET` must match on both sides; re-run `./setup.sh` or update `.env` and restart. |
| AI replies with handoff every time | No knowledge entries yet, or no NVIDIA key configured. Add knowledge in the dashboard and set `NVIDIA_API_KEY` or a tenant key in Settings. |
| AI errors mentioning 410/404 model | The model is retired or unavailable for your key. Choose a verified model in Settings (see [Models](#models)). |
| Images/videos not delivered on WhatsApp | Uploaded media must be reachable from WAHA via `WAHA_MEDIA_BASE_URL` (default `http://api:3000`); verify the URL in **Media → Copy URL** inside the Docker network. |
| Native buttons not appearing | GOWS/WPP fallbacks use a poll or numbered text menu automatically, and menus with more than three options or any website link always use a poll or numbered text menu (links stay visible). Use `WAHA_ENGINE=WEBJS` with the full `latest` image for native quick-reply buttons. |
| `504 Gateway Time-out` from nginx | Usually WAHA is still booting or overloaded, so session status calls are slow. Lwazi caches live session status briefly and uses short WAHA status timeouts (`4 s`), and nginx proxy timeouts are `60 s`. If the whole server is swapping (for example a 1 GB VPS pulling a large image), wait for WAHA to finish booting and check `docker compose ps` / `free -m`. The dashboard shows a friendly retry message instead of raw gateway HTML. |
| Menu shows old three buttons after I edited it | The saved `welcomeButtons` JSON may be replaced when a template is applied. Re-apply or edit the menu in **Settings → Welcome menu**; use **Restart session** only after saving settings. |
| Demo photos do not fit my business | They are sample assets tagged `demo`. Delete them in **Media** with the trash button, or upload your own images and use those in the knowledge/prompt flow. |
| `prisma db push` fails on PostgreSQL | Ensure the database is reachable from the API container and `DATABASE_URL` starts with `postgresql://`. Rebuild the API image after changing the URL if the provider schema changed. |
| First `docker compose up` is slow | Pulling the WAHA image (with Chromium) takes a while. Use `WAHA_IMAGE=devlikeapro/waha:gows` for a much smaller download. |

---

## Security notes

- Passwords are hashed with bcrypt; auth uses signed JWTs (30-day expiry).
- Tenant NVIDIA keys are encrypted at rest with AES-256-GCM derived from `JWT_SECRET`.
- WAHA API key and webhook secret protect the WAHA↔API boundary.
- Webhooks are processed asynchronously after the response; failures are logged.
- Uploads are restricted to images (JPEG/PNG/WebP), video (MP4), audio and common document
  types, size-limited, stored per tenant, and served statically from `/uploads`.
- Demo sample photos live in `api/assets/demo` (credited in `api/assets/demo/README.md`) and are
  copied into each new tenant's upload folder. They are regular deletable media rows.
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) are set by
  both nginx and the API. Put TLS in front of the dashboard in production.
- Never commit `.env`, `data/`, `uploads/` or `.sessions/` (they are in `.gitignore`).

---

## Roadmap ideas

- Calendar/booking integrations (Google Calendar, Calendly) and reminders.
- Broadcast campaigns with explicit opt-in lists (respecting WhatsApp policy).
- Additional channels (Instagram DM, Telegram) through the same inbox.
- Per-tenant team members and roles.
- Optional vector search (pgvector/Qdrant) for very large knowledge bases.
- AI-generated voice notes, location replies and automatic message translation.

---

## License

MIT © 2026 Lwazi contributors. See [LICENSE](./LICENSE).
