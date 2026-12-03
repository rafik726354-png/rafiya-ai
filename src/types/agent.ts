export type Language = 'bn' | 'en';

export type ThemeMode = 'light' | 'dark';

export type AgentId =
  | 'orchestrator'
  | 'research'
  | 'web_search'
  | 'coding'
  | 'code_review'
  | 'android_dev'
  | 'termux'
  | 'file_analysis'
  | 'report_writing'
  | 'security_audit';

export type AiProviderId = 'auto' | 'gemini' | 'groq' | 'openrouter';

export type TaskStepStatus =
  | 'pending'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type ThinkingLevelOption = 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';

export type VoiceEngineOption = 'gemini' | 'device';

export type VoiceNameOption = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface TaskStep {
  id: string;
  title: string;
  agentId: AgentId;
  tool?: string;
  status: TaskStepStatus;
  detail?: string;
  verified?: boolean;
  error?: string;
}

export interface AgentTaskPlan {
  id: string;
  conversationId: string;
  title: string;
  agentId: AgentId;
  status: TaskStepStatus;
  steps: TaskStep[];
  summary: string;
  createdAt: number;
  updatedAt: number;
}

export interface ApprovalRequest {
  approvalId: string;
  taskId: string;
  stepId: string;
  actionType: 'termux_command' | 'url_fetch' | 'report_export' | 'security_scan';
  title: string;
  description: string;
  payload: Record<string, string>;
}

export interface AttachedFile {
  name: string;
  mimeType: string;
  size: number;
  textContent?: string;
  base64Data?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  agentId: AgentId;
  status: 'streaming' | 'completed' | 'error' | 'cancelled';
  sources?: GroundingSource[];
  taskPlan?: AgentTaskPlan;
  attachmentNames?: string[];
  providerUsed?: string;
  errorDetail?: string;
  retryable?: boolean;
  createdAt: number;
}

export interface Conversation {
  id: string;
  title: string;
  agentId: AgentId;
  language: Language;
  messageCount: number;
  lastMessagePreview: string;
  createdAt: number;
  updatedAt: number;
}

export interface UserSettings {
  language: Language;
  theme: ThemeMode;
  provider: AiProviderId;
  autoFallback: boolean;
  model: string;
  thinkingLevel: ThinkingLevelOption;
  voiceEngine: VoiceEngineOption;
  voiceName: VoiceNameOption;
  voiceSpeed: number;
  autoSpeak: boolean;
  requireApprovalForTools: boolean;
  termuxBridgeUrl: string;
}

export interface TermuxAllowlistItem {
  command: string;
  category: 'system' | 'dev' | 'termux';
  descriptionBn: string;
  descriptionEn: string;
}

export interface AgentActivityEvent {
  id: string;
  timestamp: number;
  agentId: AgentId;
  type: 'plan' | 'tool' | 'approval' | 'verify' | 'error' | 'complete' | 'cancelled';
  message: string;
}

export interface ProviderStatusInfo {
  id: 'gemini' | 'groq' | 'openrouter';
  label: string;
  configured: boolean;
  freeTierAvailable: boolean;
  models: Array<{ id: string; label: string; tier: 'free' | 'paid' }>;
  envVarName: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: number;
  category: 'agent' | 'provider' | 'security' | 'termux' | 'approval';
  severity: 'info' | 'warning' | 'error';
  actor: string;
  action: string;
  detail: string;
}

export interface SecurityFinding {
  id: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  title: string;
  description: string;
  remediation: string;
  evidence?: string;
}

export interface SecurityReconResult {
  target: string;
  resolvedIps: string[];
  timestamp: number;
  scopeNote: string;
  dns: {
    a: string[];
    aaaa: string[];
    mx: Array<{ exchange: string; priority: number }>;
    txt: string[];
    ns: string[];
  };
  tls: {
    checked: boolean;
    protocol?: string;
    cipher?: string;
    issuer?: string;
    subject?: string;
    validTo?: string;
    daysRemaining?: number;
    error?: string;
  };
  ports: Array<{
    port: number;
    service: string;
    state: 'open' | 'closed' | 'timeout';
    latencyMs: number;
  }>;
  httpHeaders: {
    checked: boolean;
    finalUrl?: string;
    statusCode?: number;
    redirectedToHttps?: boolean;
    serverHeader?: string;
    presentHeaders: Record<string, string>;
    missingSecurityHeaders: string[];
    securityTxtFound?: boolean;
    error?: string;
  };
  findings: SecurityFinding[];
}

export interface CodeSecurityAuditResult {
  filename: string;
  lineCount: number;
  timestamp: number;
  findings: SecurityFinding[];
  summary: {
    critical: number;
    high: number;
    medium: number;
    low: number;
  };
}

export interface AndroidNativeState {
  isNativeAndroid: boolean;
  serviceState: 'stopped' | 'running' | 'paused' | 'unavailable';
  voiceInteractionSupported: boolean;
  isDefaultAssistant: boolean;
  batteryOptimizationIgnored: boolean;
  micPermissionGranted: boolean;
  notificationPermissionGranted: boolean;
}
