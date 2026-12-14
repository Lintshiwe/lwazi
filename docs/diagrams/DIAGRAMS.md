# Lwazi — System Diagrams

Drafted with the [Drawer](https://drawer-7be.pages.dev/) automation bridge and exported as
high-resolution PNGs (1.5x–2x). The system architecture diagram is composed from Drawer **library
pack components** (listed below); the use case and activity diagrams use native Drawer shapes.
All diagrams use the Lwazi warm-light palette (`#faf9f5` canvas, `#128c4a` green, `#b25a3d` coral,
`#2f5d8a` blue, `#141413` ink).

| Diagram | Excalidraw-style source | Exported image |
| --- | --- | --- |
| System architecture | [`system-architecture.drawer`](./system-architecture.drawer) | [`system-architecture.png`](./system-architecture.png) |
| Use case diagram | [`usecase-diagram.drawer`](./usecase-diagram.drawer) | [`usecase-diagram.png`](./usecase-diagram.png) |
| Activity diagram | [`activity-diagram.drawer`](./activity-diagram.drawer) | [`activity-diagram.png`](./activity-diagram.png) |

## How to open and edit in Drawer

1. Open <https://drawer-7be.pages.dev/>.
2. Use the menu's **Open** action and pick `system-architecture.drawer`, `usecase-diagram.drawer`
   or `activity-diagram.drawer`. You can also drag the `.drawer` file onto the canvas.
3. All shapes are native editable Drawer elements (rectangles, ellipses, diamonds, lines, text and
   arrows, including the imported library-pack icons) — move, restyle or relabel them freely, then
   export a new PNG.

The `.drawer` files are JSON scenes (`{"type":"drawer","version":2,"elements":[...]}`). The PNGs in
this folder were rendered directly from those scenes.

---

## 1. System Architecture

![Lwazi system architecture](./system-architecture.png)

The system runs as three Docker containers on a single host (for example an Oracle Cloud VM) behind
port 80, with persistent volumes for WhatsApp auth keys, uploaded media and the database.

**Library pack components used** (inserted from Drawer's built-in library catalog and restyled to
the Lwazi palette):

| Pack | Items used in the diagram |
| --- | --- |
| [C4 Architecture](https://drawer-7be.pages.dev/libraries/dmitry-burnyshev/c4-architecture.excalidrawlib) | Web Application card (nginx + WAHA containers), Component (Fastify API container), Database (data volume icon) |
| [Architecture diagram components](https://drawer-7be.pages.dev/libraries/anna-pastushko/architecture-diagram-components.excalidrawlib) | User figure (Business Owner / Agent), Device (customer phone) |
| [System Design Components](https://drawer-7be.pages.dev/libraries/rohanp/system-design.excalidrawlib) | Cloud (WhatsApp and NVIDIA NIM clouds), Object Storage (uploads icon), Auth & IAM (.sessions icon) |
| [IT Logos](https://drawer-7be.pages.dev/libraries/pclainchard/it-logos.excalidrawlib) | React logo (inside nginx container), Docker whale (host header) |
| [Oracle Cloud Infrastructure Icons](https://drawer-7be.pages.dev/libraries/martinberger-ch/oracle-cloud-infrastructure-icons.excalidrawlib) | Virtual Machine (Oracle Cloud host icon) |

| Component | Responsibility | Persistence / protocol |
| --- | --- | --- |
| **Business Owner / Human Agent dashboard** | React 19 SPA (mobile-first) for onboarding, WhatsApp QR connect, knowledge, media, AI settings, live inbox, leads and CSV export. | HTTPS/HTTP :80 via browser |
| **nginx (`whatsapp-web`)** | Serves the built SPA, SPA fallback, gzip + security headers, proxies `/api/*` and `/uploads/*` to the API container. | HTTP :80 → `api:3000` |
| **Fastify API (`whatsapp-api`)** | Multi-tenant backend: JWT auth, tenant onboarding/settings/templates, WAHA session control, knowledge, media uploads, inbox, leads, dashboard, webhook receiver. | Node.js 22, Fastify 5, Prisma 6 |
| **API core services** | Bot Engine (dedupe, routing, handoff), AI Service (RAG prompt + JSON parsing), Delivery Service (humanized sendSeen → startTyping → delay → send → stopTyping), WAHA Client, menu fallback (buttons → poll → numbered text). | Called in-process |
| **Prisma + database** | Stores tenant, settings (encrypted NVIDIA key), knowledge, media metadata, conversations, messages, leads; every query scoped by `tenantId`. | `./data` volume (SQLite, or PostgreSQL via `DATABASE_URL`) |
| **Uploads volume** | Tenant image/video media library served under `/uploads/<tenantId>/<file>`. | `./uploads` volume |
| **WAHA Gateway (`devlikeapro/waha:gows`)** | One WhatsApp session per tenant (`tenant_<id>`), QR login, session status, REST send APIs, webhook emitter. | `./.sessions` volume; REST :3000 (X-Api-Key) |
| **WhatsApp (Meta)** | Customer WhatsApp channel linked by QR; GOWS engine maintains a WebSocket session. | WAHA WebSocket |
| **NVIDIA NIM API** | OpenAI-compatible chat completions for RAG replies, handoff detection, media/button selection and lead capture. | HTTPS `/v1/chat/completions` |
| **Webhook flow** | WAHA posts `message`, `session.status` and `poll.vote` events to `POST /api/webhooks/waha` with the `X-Webhook-Secret` header. | WAHA → API HTTP |

**Request flow**

- Dashboard: browser → nginx → Fastify API (JWT) → Prisma/DB + uploads, plus WAHA session routes for
  connect/status/QR/restart/disconnect.
- Inbound chat: customer → WhatsApp → WAHA → `POST /api/webhooks/waha` → API dedupe/store → Bot
  Engine → AI Service → NVIDIA NIM → Delivery Service → WAHA REST → WhatsApp → customer.
- Outbound manual reply: dashboard inbox → API → Delivery Service → WAHA REST → WhatsApp.

### Mermaid equivalent

Source file: [`system-architecture.mmd`](./system-architecture.mmd).

```mermaid
flowchart LR
  Owner["Business Owner /<br/>Human Agent<br/>React dashboard"]
  Customer["Customers<br/>on WhatsApp"]

  subgraph Host["ORACLE CLOUD VM — Docker Compose host (project: lwazi)"]
    Nginx["nginx — whatsapp-web<br/>React 19 SPA build<br/>Proxy /api/* &amp; /uploads/*"]
    API["Fastify API — whatsapp-api<br/>Node.js 22 · Prisma 6 · JWT"]
    subgraph ApiRoutes["HTTP routes"]
      R1["Auth · Tenant · Templates"]
      R2["WAHA session routes"]
      R3["Knowledge · Media"]
      R4["Inbox · Leads · Dashboard"]
      R5["Webhook receiver<br/>/api/webhooks/waha"]
      R6["Static /uploads (media)"]
    end
    subgraph ApiServices["Core services"]
      Bot["Bot Engine<br/>routing · dedupe · handoff"]
      AiSvc["AI Service<br/>RAG prompt · JSON parse"]
      Delivery["Delivery Service<br/>humanized typing + delay"]
      WahaClient["WAHA Client<br/>send · buttons/poll fallback"]
    end
    Data["Prisma ORM → SQLite / PostgreSQL<br/>AES-256-GCM tenant keys · JWT · rate limits"]
    Isolation["Tenant isolation: every query scoped by tenantId<br/>WAHA session tenant_&lt;id&gt; → tenant"]
    WAHA["WAHA Gateway — devlikeapro/waha:gows"]
    subgraph WahaParts["WAHA internals"]
      W1["REST API :3000 (X-Api-Key)<br/>sessions · sendText / Image / Video<br/>sendButtons · sendPoll · sendSeen / typing"]
      W2["Session manager<br/>one session per tenant: tenant_&lt;id&gt;<br/>QR auth · status · restart"]
      W3["Webhook emitter<br/>message · session.status · poll.vote<br/>X-Webhook-Secret header"]
    end
    VolSessions[("Volume ./.sessions<br/>WhatsApp auth keys per tenant")]
    VolUploads[("Volume ./uploads<br/>JPEG / PNG / WebP / MP4 media")]
    VolData[("Volume ./data<br/>SQLite waha-saas.db or PostgreSQL")]
  end

  WhatsApp["WhatsApp (Meta)<br/>GOWS WebSocket session<br/>QR-linked business number"]
  Nvidia["NVIDIA NIM API<br/>integrate.api.nvidia.com<br/>Nemotron 3.5 Lightning<br/>RAG reply · structured JSON"]

  Owner -- "HTTPS :80" --> Nginx
  Nginx -- "/api + /uploads" --> API
  API --- R1 & R2 & R3 & R4 & R5 & R6
  R1 & R2 & R3 & R4 & R5 --> Bot & AiSvc & Delivery & WahaClient
  API --> Bot
  API --> Data
  Data --> VolData
  API --> Isolation
  API -- "REST + X-Api-Key" --> WAHA
  WAHA -- "webhook /api/webhooks/waha" --> R5
  WAHA --> W1 & W2 & W3
  WAHA --> VolSessions
  API --> VolUploads
  R6 --> VolUploads
  WAHA -- "GOWS WebSocket" --> WhatsApp
  WhatsApp -- "inbound messages / replies" --> Customer
  Customer -- "messages" --> WhatsApp
  AiSvc -- "HTTPS /v1/chat/completions<br/>tenant KB + history" --> Nvidia
```

---

## 2. Use Case Diagram

![Lwazi use case diagram](./usecase-diagram.png)

**Actors**

| Actor | What they do |
| --- | --- |
| Business Owner (Tenant Admin) | Registers, completes the 4-step onboarding, connects WhatsApp via live QR, manages knowledge, media, AI settings, welcome menu and industry templates. |
| Human Agent (Business Owner / Staff) | Works the live inbox, replies manually with text/media/buttons, pauses/resumes AI per chat, manages leads, exports CSV and handles handoffs. |
| Customer (WhatsApp User) | Sends WhatsApp messages, taps quick-reply buttons, votes in polls or replies with a number, receives AI replies and hands off to a human. |
| NVIDIA NIM AI (LLM Provider) | Generates the structured JSON reply from the tenant's knowledge base and provides handoff/lead detection. |
| WAHA Gateway (WhatsApp Engine) | Receives inbound WhatsApp webhooks and sends humanized text, images, videos, buttons, polls and typing/seen events. |

**System boundary use cases (21)**

- **Setup & configuration (Owner):** Register / Log In · Complete 4-Step Onboarding · Configure
  Profile & Operating Hours · Connect WhatsApp via Live QR · Manage Knowledge Base (FAQ, Pricing) ·
  Manage Media Library (Image, Video) · Configure AI & Welcome Menu · Apply Industry Template.
- **Inbox, leads & handoff (Human Agent):** View Live Inbox · Reply Manually (Text, Media, Buttons) ·
  Pause / Resume AI per Chat · Manage Leads & Export CSV · Hand Off to Human Agent · Save Lead
  Manually.
- **AI automation runtime (WAHA + NVIDIA NIM):** Generate AI Reply (Tenant KB + History) ·
  Search Tenant Knowledge Base · Capture Lead Automatically · Send Rich Media (Image / Video) ·
  Send Buttons / Poll / Numbered Text Menu · Humanized Delivery (Typing + Delay) · Receive Inbound
  WhatsApp Webhook. *Generate AI Reply* includes *Search Tenant Knowledge Base*.

### Mermaid equivalent

Mermaid has no dedicated use-case diagram type, so the same model is expressed as a left-to-right
flowchart with actor nodes and the system boundary as a subgraph. Source file:
[`usecase-diagram.mmd`](./usecase-diagram.mmd).

```mermaid
flowchart LR
  %% Actors
  Owner(["Business Owner<br/>(Tenant Admin)"])
  Agent(["Human Agent<br/>(Owner / Staff)"])
  Customer(["Customer<br/>(WhatsApp User)"])
  AI(["NVIDIA NIM AI<br/>(LLM Provider)"])
  WAHA(["WAHA Gateway<br/>(WhatsApp Engine)"])

  subgraph System["SYSTEM BOUNDARY — LWAZI WHATSAPP AI SAAS"]
    direction TB

    subgraph Setup["SETUP & CONFIGURATION"]
      direction TB
      S1(["Register / Log In"])
      S2(["Complete 4-Step Onboarding"])
      S3(["Configure Profile & Operating Hours"])
      S4(["Connect WhatsApp via Live QR"])
      S5(["Manage Knowledge Base (FAQ, Pricing)"])
      S6(["Manage Media Library (Image, Video)"])
      S7(["Configure AI & Welcome Menu"])
      S8(["Apply Industry Template"])
    end

    subgraph Inbox["INBOX, LEADS & HANDOFF"]
      direction TB
      I1(["View Live Inbox"])
      I2(["Reply Manually (Text, Media, Buttons)"])
      I3(["Pause / Resume AI per Chat"])
      I4(["Manage Leads & Export CSV"])
      I5(["Hand Off to Human Agent"])
      I6(["Save Lead Manually"])
    end

    subgraph Runtime["AI AUTOMATION (RUNTIME)"]
      direction TB
      R1(["Generate AI Reply (Tenant KB + History)"])
      R2(["Search Tenant Knowledge Base"])
      R3(["Capture Lead Automatically"])
      R4(["Send Rich Media (Image / Video)"])
      R5(["Send Buttons / Poll / Numbered Text Menu"])
      R6(["Humanized Delivery (Typing + Delay)"])
      R7(["Receive Inbound WhatsApp Webhook"])
    end

    R1 -. "<<include>>" .-> R2
  end

  Owner --> S1 & S2 & S3 & S4 & S5 & S6 & S7 & S8
  Agent --> I1 & I2 & I3 & I4 & I5 & I6
  Customer --> R7
  AI --> R1 & R2
  WAHA --> R4 & R5 & R6 & R7
```

---

## 3. Activity Diagram

![Lwazi activity diagram](./activity-diagram.png)

**Swimlanes and flow**

1. **Customer** sends a WhatsApp message. **WAHA Gateway** receives it and fires the webhook.
2. **Lwazi Bot Engine** verifies the webhook secret, resolves the tenant from the session name and
   rejects invalid tenants/chats.
3. The inbound message is deduplicated by WAHA message id and stored.
4. If AI is disabled, paused or already in handoff, the workflow moves to the **Human Agent**, who
   replies from the Inbox while AI stays paused.
5. Otherwise the engine loads the tenant's knowledge base, recent conversation history and media
   catalog, and calls **NVIDIA NIM** for a structured JSON reply (RAG).
6. If the AI call fails, a fallback reply with a handoff button is sent and the chat is handed to a
   human. If the AI flags frustration or an out-of-knowledge-base question, the bot sends a
   *Talk to a Human* button and pauses auto-replies for the agent.
7. For normal replies, delivery goes back through **WAHA** using the humanized sequence:
   `sendSeen → startTyping → 1.2–2.5 s wait → send → stopTyping`. Media, native buttons, poll
   fallback or a numbered text menu are chosen automatically based on the WAHA engine.
8. Delivery errors are logged as a system message. Successful AI turns check for lead intent and
   create/update a lead, then the activity ends.

### Mermaid equivalent

Source file: [`activity-diagram.mmd`](./activity-diagram.mmd).

```mermaid
flowchart TD
  subgraph Customer["CUSTOMER (WhatsApp)"]
    Start((Start))
    C1[Send WhatsApp message]
    C2[Receive reply on WhatsApp]
    EndNode(((End)))
  end

  subgraph WAHA["WAHA GATEWAY"]
    W1[Receive message + fire webhook]
    W2["Humanized send API<br/>(text / image / video / buttons)"]
  end

  subgraph Bot["LWAZI BOT ENGINE (API + NVIDIA NIM)"]
    B1["Verify webhook secret &amp;<br/>map session → tenant"]
    D1{Valid tenant &amp; chat?}
    X1[Ignore / return 401]
    B2["Deduplicate message ID &amp;<br/>store inbound message"]
    D2{AI active, not<br/>paused or handoff?}
    B3["Load tenant KB + recent<br/>history + media catalog"]
    B4["NVIDIA NIM LLM call<br/>RAG → structured JSON reply"]
    D3{AI call succeeded?}
    F1["Fallback reply +<br/>handoff button"]
    D4["Handoff needed?<br/>(frustration / out of KB)"]
    H1["Send 'Talk to a Human' button"]
    B5["Humanized delivery via WAHA<br/>sendSeen → startTyping → 1.2–2.5s wait<br/>→ send → stopTyping"]
    D5{Delivered?}
    E1["Log delivery error<br/>(system message)"]
    D6{Lead intent detected?}
    L1["Save / update Lead<br/>(name, phone, interest)"]
    EndBot(((End)))
  end

  subgraph Agent["HUMAN AGENT (INBOX)"]
    A1["Human agent replies<br/>in Inbox (AI paused)"]
    A2["Human agent takes over<br/>in Inbox (AI paused)"]
  end

  Start --> C1 --> W1 --> B1 --> D1
  D1 -- No --> X1
  D1 -- Yes --> B2 --> D2
  D2 -- "No — waiting for human" --> A1
  D2 -- Yes --> B3 --> B4 --> D3
  D3 -- No --> F1 --> H1
  D3 -- Yes --> D4
  D4 -- Yes --> H1 --> A2
  D4 -- No --> B5
  B5 --> W2 --> C2 --> EndNode
  B5 --> D5
  D5 -- No --> E1
  D5 -- Yes --> D6
  D6 -- Yes --> L1 --> EndBot
  D6 -- No --> EndBot
```

---

## Render Mermaid locally

```bash
npx -y @mermaid-js/mermaid-cli -i docs/diagrams/system-architecture.mmd -o /tmp/architecture-mermaid.png
npx -y @mermaid-js/mermaid-cli -i docs/diagrams/usecase-diagram.mmd -o /tmp/usecase-mermaid.png
npx -y @mermaid-js/mermaid-cli -i docs/diagrams/activity-diagram.mmd -o /tmp/activity-mermaid.png
```
