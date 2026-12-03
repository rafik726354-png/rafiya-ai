import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  CheckSquare,
  MessageSquare,
  Moon,
  Plus,
  Settings,
  Shield,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  deleteCloudConversation,
  isAppCheckActive,
  listCloudConversations,
  listCloudMessages,
  listCloudTasks,
  loadCloudSettings,
  saveCloudMessage,
  saveCloudSettings,
  saveCloudTask,
  signInWithGooglePopup,
  signOutFirebase,
  testFirestoreConnection,
  upsertCloudConversation,
} from './lib/firebase.ts';
import { AGENT_DEFINITIONS, UI_TEXT } from './lib/i18n.ts';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';
import { useVoiceSystem } from './hooks/useVoiceSystem.ts';
import { WorkspaceView } from './components/WorkspaceView.tsx';
import { TasksView } from './components/TasksView.tsx';
import { AgentsView } from './components/AgentsView.tsx';
import { SecurityTerminalView } from './components/SecurityTerminalView.tsx';
import { SettingsDocsView } from './components/SettingsDocsView.tsx';
import type {
  AgentActivityEvent,
  AgentId,
  AgentTaskPlan,
  ApprovalRequest,
  AttachedFile,
  ChatMessage,
  Conversation,
  ProviderStatusInfo,
  UserSettings,
} from './types/agent.ts';

type NavTab = 'workspace' | 'tasks' | 'agents' | 'tools' | 'settings';

const SETTINGS_STORAGE_KEY = 'rafiya_settings_v1';
const CONVS_STORAGE_KEY = 'rafiya_conversations_v1';
const MESSAGES_STORAGE_KEY = 'rafiya_messages_v1';
const TASKS_STORAGE_KEY = 'rafiya_tasks_v1';

const DEFAULT_SETTINGS: UserSettings = {
  language: 'bn',
  theme: 'light',
  provider: 'auto',
  autoFallback: true,
  model: 'gemini-4-hydrogen',
  thinkingLevel: 'MEDIUM',
  voiceEngine: 'gemini',
  voiceName: 'Kore',
  voiceSpeed: 1.0,
  autoSpeak: false,
  requireApprovalForTools: false,
  termuxBridgeUrl: '',
};

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<NavTab>('workspace');
  const [settings, setSettings] = useState<UserSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadJson<Partial<UserSettings>>(SETTINGS_STORAGE_KEY, {}),
  }));
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    loadJson<Conversation[]>(CONVS_STORAGE_KEY, [])
  );
  const [messagesByConv, setMessagesByConv] = useState<Record<string, ChatMessage[]>>(() =>
    loadJson<Record<string, ChatMessage[]>>(MESSAGES_STORAGE_KEY, {})
  );
  const [tasks, setTasks] = useState<AgentTaskPlan[]>(() =>
    loadJson<AgentTaskPlan[]>(TASKS_STORAGE_KEY, [])
  );
  const [activeConversationId, setActiveConversationId] = useState<string>(() => {
    const existing = loadJson<Conversation[]>(CONVS_STORAGE_KEY, []);
    return existing[0]?.id || createId('conv');
  });

  const [selectedAgent, setSelectedAgent] = useState<AgentId>('orchestrator');
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeTask, setActiveTask] = useState<AgentTaskPlan | null>(null);
  const [activityEvents, setActivityEvents] = useState<AgentActivityEvent[]>([]);
  const [pendingApproval, setPendingApproval] = useState<ApprovalRequest | null>(null);

  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [providers, setProviders] = useState<ProviderStatusInfo[]>([]);
  const [reconnectedBanner, setReconnectedBanner] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [termuxToken, setTermuxToken] = useState('');

  const abortControllerRef = useRef<AbortController | null>(null);
  const activeTaskIdRef = useRef<string | null>(null);
  const wasOfflineRef = useRef(false);

  const t = UI_TEXT[settings.language];
  const currentMessages = messagesByConv[activeConversationId] || [];

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
    document.documentElement.lang = settings.language;
  }, [settings.theme, settings.language]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(CONVS_STORAGE_KEY, JSON.stringify(conversations.slice(0, 40)));
    } catch {
      // Ignore
    }
  }, [conversations]);

  useEffect(() => {
    try {
      localStorage.setItem(MESSAGES_STORAGE_KEY, JSON.stringify(messagesByConv));
    } catch {
      // Ignore
    }
  }, [messagesByConv]);

  useEffect(() => {
    try {
      localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks.slice(0, 30)));
    } catch {
      // Ignore
    }
  }, [tasks]);

  const checkServerHealth = useCallback(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((data: { geminiConfigured?: boolean; providers?: ProviderStatusInfo[] }) => {
        if (typeof data.geminiConfigured === 'boolean') {
          setGeminiConfigured(data.geminiConfigured);
        }
        if (Array.isArray(data.providers)) {
          setProviders(data.providers);
        }
      })
      .catch(() => {
        // Offline or server unreachable
      });
  }, []);

  useEffect(() => {
    testFirestoreConnection();
    checkServerHealth();
  }, [checkServerHealth]);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      setReconnectedBanner(false);
    } else if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      setReconnectedBanner(true);
      checkServerHealth();
      const timer = setTimeout(() => setReconnectedBanner(false), 3500);
      return () => clearTimeout(timer);
    }
  }, [isOnline, checkServerHealth]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) return;
      setAuthError(null);
      try {
        const [cloudSettings, cloudConvs, cloudTasks] = await Promise.all([
          loadCloudSettings(nextUser.uid),
          listCloudConversations(nextUser.uid),
          listCloudTasks(nextUser.uid),
        ]);
        if (cloudSettings) {
          setSettings((prev) => ({ ...prev, ...cloudSettings }));
        }
        if (cloudConvs.length > 0) {
          setConversations(cloudConvs);
          setActiveConversationId(cloudConvs[0].id);
          const msgs = await listCloudMessages(nextUser.uid, cloudConvs[0].id);
          setMessagesByConv((prev) => ({ ...prev, [cloudConvs[0].id]: msgs }));
        }
        if (cloudTasks.length > 0) {
          setTasks(cloudTasks);
        }
      } catch (err) {
        console.warn('Cloud sync load warning:', err);
      }
    });
    return () => unsub();
  }, []);

  const handleUpdateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        if (user) {
          saveCloudSettings(user.uid, next).catch((err) =>
            console.warn('Cloud settings save failed:', err)
          );
        }
        return next;
      });
    },
    [user]
  );

  const handleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : settings.language === 'bn'
          ? 'Google সাইন-ইন সম্পন্ন করা যায়নি।'
          : 'Google sign-in failed.';
      setAuthError(message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signOutFirebase();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-out failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleClearLocalCache = useCallback(() => {
    localStorage.removeItem(CONVS_STORAGE_KEY);
    localStorage.removeItem(MESSAGES_STORAGE_KEY);
    localStorage.removeItem(TASKS_STORAGE_KEY);
    setConversations([]);
    setMessagesByConv({});
    setTasks([]);
    setActiveTask(null);
    setActivityEvents([]);
    setActiveConversationId(createId('conv'));
  }, []);

  const handleNewChat = useCallback(() => {
    const nextId = createId('conv');
    setActiveConversationId(nextId);
    setActiveTask(null);
    setPendingApproval(null);
    setActivityEvents([]);
    setActiveTab('workspace');
  }, []);

  const handleSelectConversation = useCallback(
    async (convId: string) => {
      setActiveConversationId(convId);
      setActiveTab('workspace');
      const conv = conversations.find((c) => c.id === convId);
      if (conv) setSelectedAgent(conv.agentId);
      if (user && !messagesByConv[convId]?.length) {
        try {
          const cloudMsgs = await listCloudMessages(user.uid, convId);
          setMessagesByConv((prev) => ({ ...prev, [convId]: cloudMsgs }));
        } catch (err) {
          console.warn('Failed to fetch cloud messages:', err);
        }
      }
    },
    [conversations, messagesByConv, user]
  );

  const handleDeleteConversation = useCallback(
    (convId: string) => {
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      setMessagesByConv((prev) => {
        const next = { ...prev };
        delete next[convId];
        return next;
      });
      if (activeConversationId === convId) {
        setActiveConversationId(createId('conv'));
      }
      if (user) {
        deleteCloudConversation(user.uid, convId).catch((err) =>
          console.warn('Cloud delete failed:', err)
        );
      }
    },
    [activeConversationId, user]
  );

  const voiceSendRef = useRef<(promptText: string, files: AttachedFile[]) => void>(() => {});

  const voice = useVoiceSystem({
    language: settings.language,
    voiceEngine: settings.voiceEngine,
    voiceName: settings.voiceName,
    voiceSpeed: settings.voiceSpeed,
    isOnline,
    onTranscript: (transcript) => {
      voiceSendRef.current(transcript, []);
    },
  });

  const handleSendMessage = useCallback(
    async (promptText: string, files: AttachedFile[]) => {
      if (!promptText.trim() || isStreaming) return;
      const convId = activeConversationId;
      const existingConv = conversations.find((c) => c.id === convId);
      const isNewConv = !existingConv;

      const userMsg: ChatMessage = {
        id: createId('msg'),
        conversationId: convId,
        role: 'user',
        content: promptText,
        agentId: selectedAgent,
        status: 'completed',
        attachmentNames: files.map((f) => f.name),
        createdAt: Date.now(),
      };

      const assistantMsgId = createId('msg');
      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        conversationId: convId,
        role: 'assistant',
        content: '',
        agentId: selectedAgent,
        status: 'streaming',
        createdAt: Date.now() + 1,
      };

      const prevHistory = messagesByConv[convId] || [];
      setMessagesByConv((prev) => ({
        ...prev,
        [convId]: [...(prev[convId] || []), userMsg, assistantPlaceholder],
      }));

      const nextConv: Conversation = existingConv
        ? {
            ...existingConv,
            messageCount: existingConv.messageCount + 2,
            lastMessagePreview: promptText.slice(0, 120),
            updatedAt: Date.now(),
          }
        : {
            id: convId,
            title: promptText.slice(0, 64),
            agentId: selectedAgent,
            language: settings.language,
            messageCount: 2,
            lastMessagePreview: promptText.slice(0, 120),
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };

      setConversations((prev) => [nextConv, ...prev.filter((c) => c.id !== convId)]);
      setIsStreaming(true);
      setPendingApproval(null);
      setActivityEvents([]);

      // Chain Firestore parent conversation upsert before subcollection writes (messages/tasks)
      const convReadyPromise: Promise<void> = user
        ? upsertCloudConversation(user.uid, nextConv, isNewConv)
            .then(() => saveCloudMessage(user.uid, userMsg))
            .catch((err) => console.warn('Cloud conversation sync warning:', err))
        : Promise.resolve();

      const controller = new AbortController();
      abortControllerRef.current = controller;
      let streamedText = '';
      let finalAgentId: AgentId = selectedAgent;
      let finalSources: ChatMessage['sources'] = [];
      let cloudTaskCreated = false;
      let cloudTaskTerminal = false;
      let cloudTaskChain = convReadyPromise;

      try {
        const res = await fetch('/api/agent/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            conversationId: convId,
            prompt: promptText,
            history: prevHistory.map((m) => ({ role: m.role, content: m.content })),
            selectedAgent,
            language: settings.language,
            provider: settings.provider,
            autoFallback: settings.autoFallback,
            model: settings.model,
            thinkingLevel: settings.thinkingLevel,
            requireApprovalForTools: settings.requireApprovalForTools,
            files,
            termuxBridgeUrl: settings.termuxBridgeUrl,
            termuxToken,
          }),
        });

        if (!res.ok || !res.body) {
          const errPayload = (await res.json().catch(() => ({}))) as {
            error?: string;
            errorBn?: string;
          };
          throw new Error(
            (settings.language === 'bn' ? errPayload.errorBn || errPayload.error : errPayload.error) ||
              `HTTP ${res.status}`
          );
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        const processBlock = (block: string) => {
          const lines = block.split('\n');
          let evtName = 'message';
          const dataLines: string[] = [];
          for (const line of lines) {
            if (line.startsWith('event:')) {
              evtName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }
          if (dataLines.length === 0) return;
          const payload = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;

          if (evtName === 'task_init') {
            activeTaskIdRef.current = String(payload.taskId || '');
          } else if (evtName === 'activity') {
            setActivityEvents((prev) => [...prev, payload as unknown as AgentActivityEvent]);
          } else if (evtName === 'task_update') {
            const plan = payload as unknown as AgentTaskPlan;
            setActiveTask(plan);
            setTasks((prev) => [plan, ...prev.filter((item) => item.id !== plan.id)]);
            if (user && plan.steps.length > 0 && !cloudTaskTerminal) {
              const isNewTask = !cloudTaskCreated;
              cloudTaskCreated = true;
              if (plan.status === 'completed' || plan.status === 'cancelled') {
                cloudTaskTerminal = true;
              }
              cloudTaskChain = cloudTaskChain
                .then(() => saveCloudTask(user.uid, plan, isNewTask))
                .catch((err) => console.warn('Cloud task sync warning:', err));
            }
          } else if (evtName === 'approval_required') {
            setPendingApproval(payload as unknown as ApprovalRequest);
          } else if (evtName === 'chunk') {
            const delta = String(payload.text || '');
            streamedText += delta;
            setMessagesByConv((prev) => ({
              ...prev,
              [convId]: (prev[convId] || []).map((m) =>
                m.id === assistantMsgId ? { ...m, content: streamedText } : m
              ),
            }));
          } else if (evtName === 'sources') {
            finalSources = (payload.sources as ChatMessage['sources']) || [];
          } else if (evtName === 'done') {
            finalAgentId = (payload.agentId as AgentId) || selectedAgent;
            const providerUsed =
              typeof payload.providerUsed === 'string' ? payload.providerUsed : undefined;
            setPendingApproval(null);
            setMessagesByConv((prev) => ({
              ...prev,
              [convId]: (prev[convId] || []).map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      content: streamedText,
                      agentId: finalAgentId,
                      providerUsed,
                      sources: finalSources,
                      status: 'completed',
                    }
                  : m
              ),
            }));
            if (user && streamedText.trim()) {
              convReadyPromise
                .then(() =>
                  saveCloudMessage(user.uid, {
                    id: assistantMsgId,
                    conversationId: convId,
                    role: 'assistant',
                    content: streamedText,
                    agentId: finalAgentId,
                    status: 'completed',
                    createdAt: Date.now(),
                  })
                )
                .catch(() => {});
            }
            if (settings.autoSpeak && streamedText.trim()) {
              voice.speakText(assistantMsgId, streamedText);
            }
          } else if (evtName === 'cancelled') {
            setPendingApproval(null);
            setMessagesByConv((prev) => ({
              ...prev,
              [convId]: (prev[convId] || []).map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: streamedText, status: 'cancelled' }
                  : m
              ),
            }));
          } else if (evtName === 'error') {
            setPendingApproval(null);
            const errText =
              settings.language === 'bn'
                ? String(payload.messageBn || payload.messageEn || 'Error')
                : String(payload.messageEn || payload.messageBn || 'Error');
            setMessagesByConv((prev) => ({
              ...prev,
              [convId]: (prev[convId] || []).map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      content: streamedText,
                      status: 'error',
                      errorDetail: errText,
                      retryable: payload.retryable !== false,
                    }
                  : m
              ),
            }));
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';
          for (const block of blocks) {
            if (block.trim()) {
              processBlock(block);
            }
          }
        }
        if (buffer.trim()) {
          processBlock(buffer);
        }
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        setPendingApproval(null);
        setMessagesByConv((prev) => ({
          ...prev,
          [convId]: (prev[convId] || []).map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: streamedText,
                  status: isAbort ? 'cancelled' : 'error',
                  errorDetail: isAbort
                    ? undefined
                    : err instanceof Error
                    ? err.message
                    : 'Request failed',
                  retryable: true,
                }
              : m
          ),
        }));
      } finally {
        setIsStreaming(false);
        abortControllerRef.current = null;
        activeTaskIdRef.current = null;
      }
    },
    [
      activeConversationId,
      conversations,
      isStreaming,
      messagesByConv,
      selectedAgent,
      settings,
      termuxToken,
      user,
      voice,
    ]
  );

  voiceSendRef.current = handleSendMessage;

  const handleCancelStream = useCallback(() => {
    if (activeTaskIdRef.current) {
      fetch('/api/agent/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId: activeTaskIdRef.current }),
      }).catch(() => {});
    }
    abortControllerRef.current?.abort();
  }, []);

  const handleResolveApproval = useCallback(
    async (approvalId: string, approved: boolean, taskId?: string) => {
      setPendingApproval(null);
      try {
        await fetch('/api/agent/approve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ approvalId, approved, taskId }),
        });
      } catch {
        // Stream error handler will surface if connection dropped
      }
    },
    []
  );

  const handleRetryMessage = useCallback(
    (failedMsg: ChatMessage) => {
      const msgs = messagesByConv[failedMsg.conversationId] || [];
      const idx = msgs.findIndex((m) => m.id === failedMsg.id);
      if (idx <= 0) return;
      for (let i = idx - 1; i >= 0; i -= 1) {
        if (msgs[i].role === 'user') {
          handleSendMessage(msgs[i].content, []);
          return;
        }
      }
    },
    [handleSendMessage, messagesByConv]
  );

  const handleLaunchAgent = useCallback(
    (agentId: AgentId, starterPrompt: string) => {
      const nextConvId = createId('conv');
      setActiveConversationId(nextConvId);
      setSelectedAgent(agentId);
      setActiveTask(null);
      setActivityEvents([]);
      setActiveTab('workspace');
      setTimeout(() => {
        if (!isStreaming && isOnline) {
          handleSendMessage(starterPrompt, []);
        }
      }, 40);
    },
    [handleSendMessage, isOnline, isStreaming]
  );

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'workspace', label: t.navChat, icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'tasks', label: t.navTasks, icon: <CheckSquare className="w-4 h-4" /> },
    { id: 'agents', label: t.navAgents, icon: <Bot className="w-4 h-4" /> },
    { id: 'tools', label: t.navTools, icon: <Shield className="w-4 h-4" /> },
    { id: 'settings', label: t.navSettings, icon: <Settings className="w-4 h-4" /> },
  ];

  const activeAgentObj =
    AGENT_DEFINITIONS.find((a) => a.id === selectedAgent) || AGENT_DEFINITIONS[0];

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: Brand wordmark — Concise nav links — 1 primary action */}
      <header className="h-[52px] shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 flex items-center justify-between gap-8 z-30">
        <a
          href="#workspace"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('workspace');
          }}
          className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
        >
          RAFIYA AI
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                activeTab === item.id
                  ? 'border-teal-700 dark:border-teal-400 text-slate-900 dark:text-slate-100'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              handleUpdateSettings({ language: settings.language === 'bn' ? 'en' : 'bn' })
            }
            className="px-2.5 py-1.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {settings.language === 'bn' ? 'EN' : 'বাংলা'}
          </button>

          <button
            type="button"
            onClick={() =>
              handleUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
            }
            aria-label="Toggle theme"
            className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            {settings.theme === 'dark' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[36px] rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.newChat}</span>
          </button>
        </div>
      </header>

      {/* Offline / Reconnected Notice */}
      {!isOnline && (
        <div className="bg-amber-600 text-white px-4 py-1.5 text-xs font-medium flex items-center justify-center gap-2 shrink-0">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>{t.offlineBanner}</span>
        </div>
      )}
      {isOnline && reconnectedBanner && (
        <div className="bg-emerald-700 text-white px-4 py-1.5 text-xs font-medium flex items-center justify-center gap-2 shrink-0">
          <Wifi className="w-3.5 h-3.5 shrink-0" />
          <span>{t.backOnline}</span>
        </div>
      )}

      {/* Main Content Viewport */}
      <main className="flex-1 min-h-0 overflow-hidden pb-14 md:pb-0">
        {activeTab === 'workspace' && (
          <WorkspaceView
            language={settings.language}
            settings={settings}
            isOnline={isOnline}
            geminiConfigured={geminiConfigured}
            firebaseSignedIn={Boolean(user)}
            conversations={conversations}
            activeConversationId={activeConversationId}
            messages={currentMessages}
            selectedAgent={selectedAgent}
            isStreaming={isStreaming}
            activeTask={activeTask}
            tasksCount={tasks.length}
            activityEvents={activityEvents}
            pendingApproval={pendingApproval}
            micPermission={voice.micPermission}
            isListening={voice.isListening}
            isRecordingAudio={voice.isRecordingAudio}
            isTranscribing={voice.isTranscribing}
            speakingMessageId={voice.speakingMessageId}
            voiceError={voice.voiceError}
            onClearVoiceError={voice.clearVoiceError}
            onSelectAgent={setSelectedAgent}
            onNewChat={handleNewChat}
            onSelectConversation={handleSelectConversation}
            onDeleteConversation={handleDeleteConversation}
            onSendMessage={handleSendMessage}
            onCancelStream={handleCancelStream}
            onRetryMessage={handleRetryMessage}
            onResolveApproval={handleResolveApproval}
            onToggleVoiceInput={voice.toggleVoiceInput}
            onStartAudioRecord={voice.startRecordingFallback}
            onStopListening={voice.stopListening}
            onSpeakMessage={voice.speakText}
          />
        )}

        {activeTab === 'tasks' && (
          <TasksView
            language={settings.language}
            tasks={tasks}
            onOpenConversation={handleSelectConversation}
          />
        )}

        {activeTab === 'agents' && (
          <AgentsView
            language={settings.language}
            activeAgent={activeAgentObj.id}
            onLaunchAgent={handleLaunchAgent}
          />
        )}

        {activeTab === 'tools' && (
          <SecurityTerminalView
            language={settings.language}
            isOnline={isOnline}
            geminiConfigured={geminiConfigured}
            firebaseSignedIn={Boolean(user)}
            appCheckActive={isAppCheckActive()}
            micPermission={voice.micPermission}
            termuxBridgeUrl={settings.termuxBridgeUrl}
            termuxToken={termuxToken}
            onUpdateBridgeUrl={(url) => handleUpdateSettings({ termuxBridgeUrl: url })}
            onUpdateToken={setTermuxToken}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsDocsView
            settings={settings}
            user={user}
            authLoading={authLoading}
            authError={authError}
            appCheckActive={isAppCheckActive()}
            providers={providers}
            micPermission={voice.micPermission}
            onUpdateSettings={handleUpdateSettings}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onClearLocalCache={handleClearLocalCache}
          />
        )}
      </main>

      {/* Mobile Android-First Bottom Thumb Navigation (<= 56px) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 pb-safe bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center min-h-[44px] gap-0.5 text-[10px] font-medium transition-colors ${
                active
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-[64px]">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
