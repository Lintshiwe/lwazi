export interface Button {
  id: string;
  text: string;
  icon?: string;
  url?: string;
}

export interface DayHours {
  open: string;
  close: string;
  closed: boolean;
}

export interface TenantSettings {
  wahaSession: string;
  wahaStatus: string;
  wahaPhone: string | null;
  wahaPushName: string | null;
  aiEnabled: boolean;
  nvidiaModel: string;
  hasNvidiaKey: boolean;
  welcomeMessage: string | null;
  welcomeButtons: Button[];
  menuHeader: string | null;
  menuFooter: string | null;
  handoffEnabled: boolean;
  groupsEnabled: boolean;
  labelsEnabled: boolean;
  ownerWhatsApp: string | null;
  ownerRelayEnabled: boolean;
}

export interface Tenant {
  id: string;
  email: string;
  businessName: string;
  ownerName: string | null;
  phone: string | null;
  website: string | null;
  timezone: string;
  industry: string | null;
  operatingHours: Record<string, DayHours>;
  onboardingStep: number;
  onboardingComplete: boolean;
  createdAt: string;
  settings: TenantSettings;
}

export interface KnowledgeEntry {
  id: string;
  tenantId: string;
  type: string;
  title: string;
  content: string;
  tags: string;
  createdAt: string;
  updatedAt: string;
}

export interface MediaAsset {
  id: string;
  tenantId: string;
  url: string;
  filename: string;
  originalName: string;
  mimetype: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  size: number;
  caption: string | null;
  tags: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  tenantId: string;
  chatId: string;
  contactName: string | null;
  contactNumber: string | null;
  lastMessageAt: string;
  lastMessagePreview: string | null;
  aiPaused: boolean;
  handoff: boolean;
  handoffReason: string | null;
  unread: number;
  pendingMenu: string | null;
  isGroup: boolean;
  createdAt: string;
  updatedAt: string;
  leads?: Lead[];
}

export interface Message {
  id: string;
  tenantId: string;
  conversationId: string;
  direction: 'in' | 'out';
  type: string;
  body: string | null;
  mediaUrl: string | null;
  mediaId: string | null;
  wahaMessageId: string | null;
  meta: string | null;
  ack: string | null;
  ackUpdatedAt?: string | null;
  reactions: string | null;
  createdAt: string;
}

export interface Lead {
  id: string;
  tenantId: string;
  conversationId: string | null;
  name: string | null;
  phone: string | null;
  email: string | null;
  interest: string | null;
  notes: string | null;
  source: string;
  status: 'new' | 'contacted' | 'won' | 'lost';
  createdAt: string;
  updatedAt: string;
  conversation?: { chatId: string; contactName: string | null } | null;
}

export interface DashboardData {
  stats: {
    conversations: number;
    newConversations: number;
    inbound24h: number;
    leads: number;
    newLeads: number;
    handoffs: number;
    unread: number;
  };
  connection: {
    status: string;
    phone: string | null;
    pushName: string | null;
    session: string;
  };
  ai: {
    enabled: boolean;
    hasKey: boolean;
    model: string;
  };
  setup: {
    complete: boolean;
    step: number;
    checklist: Array<{ key: string; label: string; done: boolean }>;
  };
  recentConversations: Array<
    Pick<
      Conversation,
      | 'id'
      | 'contactName'
      | 'contactNumber'
      | 'chatId'
      | 'lastMessagePreview'
      | 'lastMessageAt'
      | 'unread'
      | 'handoff'
      | 'aiPaused'
    >
  >;
}

export interface AiModel {
  id: string;
  label: string;
  note: string;
}

export interface AiModelsResponse {
  models: AiModel[];
  defaultModel: string;
  platformKeyAvailable: boolean;
  hasTenantKey: boolean;
  selectedModel: string;
}

export interface TemplateKnowledge {
  type: string;
  title: string;
  content: string;
  tags: string;
}

export interface IndustryTemplate {
  key: string;
  name: string;
  description: string;
  welcomeMessage: string;
  welcomeButtons: Button[];
  knowledgeCount: number;
  knowledge: TemplateKnowledge[];
}

export interface LiveWahaState {
  session?: string;
  status: string;
  phone: string | null;
  pushName: string | null;
  engine?: string | null;
  qr: string | null;
  message?: string;
}
