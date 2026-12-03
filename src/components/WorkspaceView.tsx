import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  History,
  Mic,
  MicOff,
  Paperclip,
  PanelRightOpen,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { AGENT_DEFINITIONS, UI_TEXT } from '../lib/i18n.ts';
import type {
  AgentActivityEvent,
  AgentId,
  AgentTaskPlan,
  ApprovalRequest,
  AttachedFile,
  ChatMessage,
  Conversation,
  Language,
  UserSettings,
} from '../types/agent.ts';
import type { MicPermissionState } from '../hooks/useVoiceSystem.ts';
import { MarkdownRenderer } from './MarkdownRenderer.tsx';

interface WorkspaceViewProps {
  language: Language;
  settings: UserSettings;
  isOnline: boolean;
  geminiConfigured: boolean;
  firebaseSignedIn: boolean;
  conversations: Conversation[];
  activeConversationId: string;
  messages: ChatMessage[];
  selectedAgent: AgentId;
  isStreaming: boolean;
  activeTask: AgentTaskPlan | null;
  tasksCount: number;
  activityEvents: AgentActivityEvent[];
  pendingApproval: ApprovalRequest | null;
  micPermission: MicPermissionState;
  isListening: boolean;
  isRecordingAudio: boolean;
  isTranscribing: boolean;
  speakingMessageId: string | null;
  voiceError: string | null;
  onClearVoiceError: () => void;
  onSelectAgent: (agentId: AgentId) => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onSendMessage: (prompt: string, files: AttachedFile[]) => void;
  onCancelStream: () => void;
  onRetryMessage: (msg: ChatMessage) => void;
  onResolveApproval: (approvalId: string, approved: boolean, taskId?: string) => void;
  onToggleVoiceInput: () => void;
  onStartAudioRecord: () => void;
  onStopListening: () => void;
  onSpeakMessage: (id: string, text: string) => void;
}

const TEXT_EXTENSIONS = /\.(txt|md|json|csv|ts|tsx|js|jsx|py|kt|java|xml|yaml|yml|gradle|sh|log|html|css|sql)$/i;

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsText(file);
  });
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? resultSlice(res, idx + 1) : res);
    };
    reader.onerror = () => reject(new Error(`Could not encode ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function resultSlice(str: string, idx: number): string {
  return str.slice(idx);
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  language,
  settings,
  isOnline,
  geminiConfigured,
  firebaseSignedIn,
  conversations,
  activeConversationId,
  messages,
  selectedAgent,
  isStreaming,
  activeTask,
  tasksCount,
  activityEvents,
  pendingApproval,
  micPermission,
  isListening,
  isRecordingAudio,
  isTranscribing,
  speakingMessageId,
  voiceError,
  onClearVoiceError,
  onSelectAgent,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onSendMessage,
  onCancelStream,
  onRetryMessage,
  onResolveApproval,
  onToggleVoiceInput,
  onStartAudioRecord,
  onStopListening,
  onSpeakMessage,
}) => {
  const t = UI_TEXT[language];
  const [prompt, setPrompt] = useState('');
  const [historyQuery, setHistoryQuery] = useState('');
  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [showActivityDrawer, setShowActivityDrawer] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeAgentDef =
    AGENT_DEFINITIONS.find((a) => a.id === selectedAgent) || AGENT_DEFINITIONS[0];

  const filteredConversations = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q) ||
        c.agentId.toLowerCase().includes(q)
    );
  }, [conversations, historyQuery]);

  const starterCards = useMemo(() => {
    const others = AGENT_DEFINITIONS.filter((a) => a.id !== activeAgentDef.id).slice(0, 3);
    return [activeAgentDef, ...others];
  }, [activeAgentDef]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const list = e.target.files;
    if (!list || list.length === 0) return;

    const nextFiles: AttachedFile[] = [...attachedFiles];
    for (let i = 0; i < list.length && nextFiles.length < 4; i += 1) {
      const file = list[i];
      if (file.size > 4 * 1024 * 1024) {
        setFileError(
          language === 'bn'
            ? `${file.name} ফাইলটি ৪ মেগাবাইটের বেশি হওয়ায় বাদ দেওয়া হয়েছে।`
            : `${file.name} exceeds the 4 MB per-file limit.`
        );
        continue;
      }
      try {
        if (file.type.startsWith('text/') || TEXT_EXTENSIONS.test(file.name)) {
          const textContent = await readFileAsText(file);
          nextFiles.push({
            name: file.name,
            mimeType: file.type || 'text/plain',
            size: file.size,
            textContent,
          });
        } else {
          const base64Data = await readFileAsBase64(file);
          nextFiles.push({
            name: file.name,
            mimeType: file.type || 'application/octet-stream',
            size: file.size,
            base64Data,
          });
        }
      } catch (err) {
        setFileError(err instanceof Error ? err.message : 'Failed to attach file.');
      }
    }
    setAttachedFiles(nextFiles);
    e.target.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isStreaming || !isOnline) return;
    onSendMessage(trimmed, attachedFiles);
    setPrompt('');
    setAttachedFiles([]);
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleExportConversation = () => {
    if (messages.length === 0) return;
    const convTitle =
      conversations.find((c) => c.id === activeConversationId)?.title || 'RAFIYA AI Report';
    const lines = [
      `# ${convTitle}`,
      `Generated by RAFIYA AI · ${new Date().toISOString()}`,
      `Model: ${settings.model} · Language: ${language === 'bn' ? 'Bangla' : 'English'}`,
      '',
      ...messages.map((m) => {
        const who = m.role === 'user' ? 'User' : `RAFIYA AI (${m.agentId})`;
        const sources =
          m.sources && m.sources.length > 0
            ? `\n\nSources:\n${m.sources.map((s) => `- [${s.title}](${s.uri})`).join('\n')}`
            : '';
        return `## ${who}\n\n${m.content}${sources}\n`;
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rafiya-report-${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const renderHistoryList = (closeOnSelect: boolean) => (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="p-2.5 border-b border-slate-200 dark:border-slate-800">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={historyQuery}
            onChange={(e) => setHistoryQuery(e.target.value)}
            placeholder={language === 'bn' ? 'ইতিহাস খুঁজুন...' : 'Search history...'}
            className="w-full min-h-[36px] pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-teal-600"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {filteredConversations.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 p-3">{t.noHistory}</p>
        ) : (
          filteredConversations.map((conv) => {
            const active = conv.id === activeConversationId;
            return (
              <div
                key={conv.id}
                className={`group flex items-center justify-between gap-1 rounded-xl px-3 py-2.5 text-sm transition-colors ${
                  active
                    ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectConversation(conv.id);
                    if (closeOnSelect) setShowHistoryDrawer(false);
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="text-[13px] font-medium truncate">{conv.title}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {conv.agentId} · <span className="tabular-nums">{conv.messageCount}</span>
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteConversation(conv.id)}
                  aria-label="Delete conversation"
                  className="opacity-70 hover:opacity-100 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  const renderActivityBody = () => (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t.activityTitle}
        </h3>
        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          {settings.model}
        </span>
      </div>

      {activeTask ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3.5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeTask.agentId} ·{' '}
                <span className="tabular-nums">
                  {activeTask.steps.filter((s) => s.status === 'completed').length}/
                  {activeTask.steps.length}
                </span>
              </p>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                {activeTask.title}
              </p>
            </div>
            <span className="text-xs font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap">
              {activeTask.status}
            </span>
          </div>

          <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-2.5">
            {activeTask.steps.map((step, idx) => (
              <div key={step.id} className="flex items-start gap-2.5 text-xs">
                <span className="mt-0.5 shrink-0">
                  {step.status === 'completed' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : step.status === 'failed' ? (
                    <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  ) : step.status === 'awaiting_approval' ? (
                    <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  ) : step.status === 'running' ? (
                    <RefreshCw className="w-4 h-4 text-teal-600 dark:text-teal-400 animate-spin" />
                  ) : (
                    <span className="inline-block w-4 h-4 rounded-full border border-slate-300 dark:border-slate-700" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-slate-800 dark:text-slate-200 font-medium">
                    {idx + 1}. {step.title}
                  </p>
                  {step.detail && (
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">{step.detail}</p>
                  )}
                  {step.error && (
                    <p className="text-rose-600 dark:text-rose-400 mt-0.5">{step.error}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{t.noActivity}</p>
      )}

      {activityEvents.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {language === 'bn' ? 'সাম্প্রতিক ধাপসমূহ' : 'Execution Log'}
          </p>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {activityEvents.map((ev) => (
              <div
                key={ev.id}
                className="text-xs border-b border-slate-100 dark:border-slate-800/80 pb-2 last:border-b-0"
              >
                <div className="flex items-center gap-1.5 text-slate-400 font-mono tabular-nums">
                  <span>{new Date(ev.timestamp).toLocaleTimeString()}</span>
                  <span>·</span>
                  <span>{ev.agentId}</span>
                </div>
                <p className="text-slate-700 dark:text-slate-300 mt-0.5">{ev.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-2 border-t border-slate-200 dark:border-slate-800">
        {t.foregroundNotice}
      </p>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 bg-slate-50 dark:bg-slate-950">
      {/* Desktop Conversation History Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 shrink-0">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
            {t.historyTitle}
          </span>
          <button
            type="button"
            onClick={onNewChat}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.newChat}</span>
          </button>
        </div>
        {renderHistoryList(false)}
      </aside>

      {/* Main Chat & Command Workspace */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Clean Workspace Toolbar */}
        <div className="px-3 sm:px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setShowHistoryDrawer(true)}
              className="lg:hidden inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              aria-label={t.historyTitle}
            >
              <History className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onNewChat}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl bg-teal-700 text-white text-xs font-medium shrink-0 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.newChat}</span>
            </button>

            {/* Mobile compact Agent Selector dropdown */}
            <select
              aria-label="Select AI Agent"
              value={selectedAgent}
              onChange={(e) => onSelectAgent(e.target.value as AgentId)}
              className="lg:hidden flex-1 min-w-0 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-medium text-slate-900 dark:text-slate-100"
            >
              {AGENT_DEFINITIONS.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {language === 'bn' ? agent.nameBn : agent.nameEn}
                </option>
              ))}
            </select>

            {/* Desktop Segmented Agent Tabs */}
            <div className="hidden lg:flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl overflow-x-auto">
              {AGENT_DEFINITIONS.map((agent) => {
                const isSelected = agent.id === selectedAgent;
                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => onSelectAgent(agent.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      isSelected
                        ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {language === 'bn' ? agent.nameBn.split(' (')[0] : agent.nameEn.split(' (')[0]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleExportConversation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.exportReport}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowActivityDrawer(true)}
              className="xl:hidden inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <PanelRightOpen className="w-4 h-4" />
              <span className="hidden sm:inline">{t.activityTitle}</span>
            </button>
          </div>
        </div>

        {/* Status Alerts */}
        {!geminiConfigured && (
          <div className="mx-3 sm:mx-5 mt-3 px-4 py-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{t.geminiMissingWarning}</span>
          </div>
        )}

        {voiceError && (
          <div className="mx-3 sm:mx-5 mt-3 px-4 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2">
            <span>{voiceError}</span>
            <button
              type="button"
              onClick={onClearVoiceError}
              className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-900"
              aria-label="Dismiss voice error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-5 space-y-6">
          {messages.length === 0 ? (
            <div className="max-w-3xl mx-auto pt-3 sm:pt-6 space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                  {language === 'bn' ? activeAgentDef.nameBn : activeAgentDef.nameEn} ·{' '}
                  {language === 'bn' ? activeAgentDef.roleBn : activeAgentDef.roleEn}
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                  {t.emptyWelcomeTitle}
                </h2>
                <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  {t.emptyWelcomeBody}
                </p>
              </div>

              {/* Clean Enterprise Workspace Overview Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-y border-slate-200 dark:border-slate-800 py-4">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? 'সক্রিয় মডেল' : 'Active Model'}
                  </p>
                  <p className="text-sm font-semibold font-mono text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                    {settings.model}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? 'সংরক্ষিত চ্যাট' : 'Conversations'}
                  </p>
                  <p className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {conversations.length}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? 'টাস্ক প্ল্যান' : 'Task Plans'}
                  </p>
                  <p className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {tasksCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? 'স্টোরেজ ও সিঙ্ক' : 'Persistence'}
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                    {firebaseSignedIn ? t.cloudSynced : t.localMode}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {starterCards.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectAgent(item.id);
                      setPrompt(language === 'bn' ? item.samplePromptBn : item.samplePromptEn);
                    }}
                    className="text-left p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-600 dark:hover:border-teal-500 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {language === 'bn' ? item.nameBn : item.nameEn}
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {language === 'bn' ? item.samplePromptBn : item.samplePromptEn}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-6">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const agentInfo =
                  AGENT_DEFINITIONS.find((a) => a.id === msg.agentId) || AGENT_DEFINITIONS[0];

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    {!isUser && (
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          RAFIYA AI
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{language === 'bn' ? agentInfo.nameBn : agentInfo.nameEn}</span>
                        {msg.providerUsed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{msg.providerUsed}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    )}

                    <div
                      className={`max-w-full sm:max-w-[92%] rounded-2xl px-4 py-3.5 ${
                        isUser
                          ? 'bg-teal-700 text-white'
                          : 'w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                        <div className="flex flex-wrap gap-2 mb-2 text-xs opacity-90">
                          {msg.attachmentNames.map((name) => (
                            <span
                              key={name}
                              className="inline-flex items-center gap-1 underline underline-offset-2"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              {name}
                            </span>
                          ))}
                        </div>
                      )}

                      {isUser ? (
                        <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                      ) : msg.content ? (
                        <MarkdownRenderer content={msg.content} />
                      ) : msg.status === 'streaming' ? (
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          {language === 'bn'
                            ? 'ধাপগুলো যাচাই করে উত্তর প্রস্তুত করা হচ্ছে...'
                            : 'Planning steps and generating verified output...'}
                        </p>
                      ) : null}

                      {msg.status === 'error' && msg.errorDetail && (
                        <div className="mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 space-y-2">
                          <p>{msg.errorDetail}</p>
                          {msg.retryable !== false && (
                            <button
                              type="button"
                              onClick={() => onRetryMessage(msg)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-700 text-white font-medium hover:bg-rose-800 transition-colors"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>{t.retry}</span>
                            </button>
                          )}
                        </div>
                      )}

                      {msg.status === 'cancelled' && (
                        <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                          {language === 'bn'
                            ? 'অনুরোধটি ব্যবহারকারী কর্তৃক বাতিল করা হয়েছে।'
                            : 'Generation cancelled by user.'}
                        </p>
                      )}

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                          <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                            {t.sourcesTitle}
                          </p>
                          <div className="flex flex-col gap-1">
                            {msg.sources.map((src) => (
                              <a
                                key={src.uri}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                referrerPolicy="no-referrer"
                                className="inline-flex items-center gap-1.5 text-xs text-teal-700 dark:text-teal-400 hover:underline truncate"
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                <span className="truncate">{src.title || src.uri}</span>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {!isUser && msg.content && msg.status !== 'streaming' && (
                        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSpeakMessage(msg.id, msg.content)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            {speakingMessageId === msg.id ? (
                              <>
                                <VolumeX className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                                <span>{t.stopSpeaking}</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3.5 h-3.5" />
                                <span>{t.speak}</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg.id, msg.content)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span>{t.copied}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>{t.copy}</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Human-in-the-loop Approval Prompt */}
              {pendingApproval && (
                <div className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                        {t.approvalRequired}
                      </p>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {pendingApproval.title}
                      </h4>
                      <p className="text-xs text-slate-700 dark:text-slate-300">
                        {pendingApproval.description}
                      </p>
                      <pre className="text-[11px] font-mono bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg p-2.5 overflow-x-auto text-slate-800 dark:text-slate-200">
                        {JSON.stringify(pendingApproval.payload, null, 2)}
                      </pre>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        onResolveApproval(
                          pendingApproval.approvalId,
                          true,
                          pendingApproval.taskId
                        )
                      }
                      className="px-4 py-2 min-h-[44px] rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 transition-colors"
                    >
                      {t.approve}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onResolveApproval(
                          pendingApproval.approvalId,
                          false,
                          pendingApproval.taskId
                        )
                      }
                      className="px-4 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      {t.reject}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Composer Area */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 space-y-2.5"
        >
          {(isListening || isRecordingAudio || isTranscribing) && (
            <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-xs text-teal-900 dark:text-teal-200">
              <span>
                {isTranscribing
                  ? language === 'bn'
                    ? 'Gemini ভয়েস ট্রান্সক্রাইব করছে...'
                    : 'Transcribing recorded audio with Gemini...'
                  : isRecordingAudio
                  ? language === 'bn'
                    ? 'অডিও রেকর্ড হচ্ছে — পাঠাতে থামান বাটনে চাপ দিন।'
                    : 'Recording audio — tap Stop to transcribe and send.'
                  : t.listening}
              </span>
              {(isListening || isRecordingAudio) && (
                <button
                  type="button"
                  onClick={onStopListening}
                  className="px-2.5 py-1 rounded-lg bg-teal-700 text-white font-medium hover:bg-teal-800"
                >
                  {t.stop}
                </button>
              )}
            </div>
          )}

          {fileError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{fileError}</p>
          )}

          {attachedFiles.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachedFiles.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200"
                >
                  <FileText className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span className="max-w-[160px] truncate">{f.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachedFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label={`Remove ${f.name}`}
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-end gap-1.5 sm:gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.md,.json,.csv,.ts,.tsx,.js,.py,.kt,.java,.xml,.yaml,.yml,.log,.pdf,image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title={t.attachFile}
              aria-label={t.attachFile}
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleVoiceInput}
              title={
                micPermission === 'denied'
                  ? 'Microphone blocked'
                  : isListening
                  ? t.listening
                  : t.voiceInput
              }
              aria-label={t.voiceInput}
              className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl border transition-colors shrink-0 ${
                isListening
                  ? 'border-teal-600 bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {micPermission === 'denied' ? (
                <MicOff className="w-4 h-4 text-rose-500" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={isRecordingAudio ? onStopListening : onStartAudioRecord}
              title={
                language === 'bn'
                  ? 'Gemini অডিও রেকর্ড ও ট্রান্সক্রাইব'
                  : 'Record audio for Gemini transcription'
              }
              aria-label="Record audio"
              className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl border transition-colors shrink-0 ${
                isRecordingAudio
                  ? 'border-rose-600 bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Radio className="w-4 h-4" />
            </button>

            <textarea
              rows={1}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (prompt.trim() && !isStreaming && isOnline) {
                    onSendMessage(prompt.trim(), attachedFiles);
                    setPrompt('');
                    setAttachedFiles([]);
                  }
                }
              }}
              placeholder={
                isTranscribing
                  ? language === 'bn'
                    ? 'অডিও টেক্সটে রূপান্তর হচ্ছে...'
                    : 'Transcribing audio...'
                  : isListening
                  ? t.listening
                  : isRecordingAudio
                  ? t.recording
                  : t.composerPlaceholder
              }
              className="flex-1 min-h-[44px] max-h-36 resize-y rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={onCancelStream}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 min-h-[44px] rounded-xl bg-rose-600 text-white text-sm font-medium hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5" />
                <span>{t.stop}</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!prompt.trim() || !isOnline}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 min-h-[44px] rounded-xl bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">{t.send}</span>
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Desktop Right Agent Activity Panel */}
      <aside className="hidden xl:flex xl:w-80 xl:flex-col border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-4 overflow-y-auto shrink-0">
        {renderActivityBody()}
      </aside>

      {/* Mobile History Drawer */}
      {showHistoryDrawer && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setShowHistoryDrawer(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.historyTitle}
              </span>
              <button
                type="button"
                onClick={() => setShowHistoryDrawer(false)}
                className="p-2 rounded-lg text-slate-500"
                aria-label="Close history"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderHistoryList(true)}
          </div>
        </div>
      )}

      {/* Mobile/Tablet Activity Sheet */}
      {showActivityDrawer && (
        <div className="fixed inset-0 z-50 xl:hidden flex justify-end">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setShowActivityDrawer(false)}
          />
          <div className="relative w-80 max-w-[90vw] bg-white dark:bg-slate-900 h-full overflow-y-auto p-4 border-l border-slate-200 dark:border-slate-800">
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setShowActivityDrawer(false)}
                className="p-2 rounded-lg text-slate-500"
                aria-label="Close activity panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderActivityBody()}
          </div>
        </div>
      )}
    </div>
  );
};
