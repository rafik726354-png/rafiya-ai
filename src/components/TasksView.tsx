import React, { useState } from 'react';
import {
  BatteryCharging,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Square,
  XCircle,
} from 'lucide-react';
import {
  controlAndroidService,
  getAndroidNativeState,
  openAndroidAssistantSettings,
  requestAndroidRuntimePermissions,
  triggerAndroidBatteryExemption,
} from '../lib/androidBridge.ts';
import { AGENT_DEFINITIONS, UI_TEXT } from '../lib/i18n.ts';
import type { AgentTaskPlan, AndroidNativeState, Language } from '../types/agent.ts';

interface TasksViewProps {
  language: Language;
  tasks: AgentTaskPlan[];
  onOpenConversation: (conversationId: string) => void;
}

export const TasksView: React.FC<TasksViewProps> = ({
  language,
  tasks,
  onOpenConversation,
}) => {
  const t = UI_TEXT[language];
  const [filter, setFilter] = useState<'all' | 'active' | 'completed' | 'failed'>('all');
  const [nativeState, setNativeState] = useState<AndroidNativeState>(() => getAndroidNativeState());

  const refreshNativeState = () => {
    setNativeState(getAndroidNativeState());
  };

  const handleServiceControl = (action: 'start' | 'pause' | 'stop') => {
    const summary =
      language === 'bn'
        ? 'রাফিয়া এআই ব্যাকগ্রাউন্ড অ্যাসিস্ট্যান্ট সক্রিয়'
        : 'RAFIYA AI background assistant active';
    controlAndroidService(action, summary);
    setTimeout(refreshNativeState, 150);
  };

  const filtered = tasks.filter((task) => {
    if (filter === 'active') {
      return task.status === 'running' || task.status === 'pending' || task.status === 'awaiting_approval';
    }
    if (filter === 'completed') return task.status === 'completed';
    if (filter === 'failed') return task.status === 'failed' || task.status === 'cancelled';
    return true;
  });

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Native Android Foreground Service & Background Execution Panel */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-3">
              <Smartphone className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {language === 'bn'
                    ? 'নেটিভ অ্যান্ড্রয়েড ব্যাকগ্রাউন্ড অ্যাসিস্ট্যান্ট ও ফোরগ্রাউন্ড সার্ভিস'
                    : 'Native Android Assistant & Background Execution'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {nativeState.isNativeAndroid
                    ? language === 'bn'
                      ? `সার্ভিস অবস্থা: ${nativeState.serviceState} · অ্যাসিস্ট্যান্ট রোল: ${
                          nativeState.isDefaultAssistant ? 'ডিফল্ট সক্রিয়' : 'নির্ধারিত নয়'
                        }`
                      : `Service State: ${nativeState.serviceState} · Default Assistant: ${
                          nativeState.isDefaultAssistant ? 'Active' : 'Not Set'
                        }`
                    : language === 'bn'
                    ? 'ওয়েব ব্রাউজার / PWA সেশনে চলছে — প্রকৃত OS ফোরগ্রাউন্ড সার্ভিস, কুইক সেটিংস টাইল ও VoiceInteractionService /android/ নেটিভ Kotlin প্রজেক্টের মাধ্যমে পরিচালিত হয় (PWA-তে ভুয়া ব্যাকগ্রাউন্ড রান করা হয় না)।'
                    : 'Running inside Browser / PWA session — persistent Foreground Service, Quick Settings Tile, and VoiceInteractionService execute inside the native Kotlin /android/ app (background execution is never faked inside a PWA).'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={refreshNativeState}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? 'অবস্থা যাচাই' : 'Refresh Status'}</span>
            </button>
          </div>

          {nativeState.isNativeAndroid && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Service</span>
                  <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {nativeState.serviceState}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Microphone</span>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {nativeState.micPermissionGranted ? 'Granted' : 'Needs Permission'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Notifications</span>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {nativeState.notificationPermissionGranted ? 'Granted' : 'Needs Permission'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Battery Optimization</span>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {nativeState.batteryOptimizationIgnored ? 'Exempted' : 'Standard'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleServiceControl('start')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'সার্ভিস চালু / পুনরায় শুরু' : 'Start / Resume'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleServiceControl('pause')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Pause className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'বিরতি (Pause)' : 'Pause'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleServiceControl('stop')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl border border-rose-300 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'বন্ধ করুন (Stop)' : 'Stop'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => triggerAndroidBatteryExemption()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <BatteryCharging className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'ব্যাটারি অপ্টিমাইজেশন' : 'Battery Exemption'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAndroidAssistantSettings()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <span>{language === 'bn' ? 'ডিফল্ট অ্যাসিস্ট্যান্ট সেটিংস' : 'Assistant Settings'}</span>
                </button>
                {(!nativeState.micPermissionGranted || !nativeState.notificationPermissionGranted) && (
                  <button
                    type="button"
                    onClick={() => requestAndroidRuntimePermissions()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl border border-amber-300 dark:border-amber-700 text-xs font-medium text-amber-800 dark:text-amber-300"
                  >
                    <span>{language === 'bn' ? 'পারমিশন অনুরোধ' : 'Request Permissions'}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {language === 'bn' ? 'টাস্ক অগ্রগতি ও যাচাইকরণ' : 'Task Progress & Verification'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              {t.foregroundNotice}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl self-start">
            {(
              [
                { id: 'all', label: t.allFilter },
                { id: 'active', label: t.runningFilter },
                { id: 'completed', label: t.completedFilter },
                { id: 'failed', label: t.failedFilter },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  filter === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300">{t.tasksEmpty}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((task) => {
              const agentMeta =
                AGENT_DEFINITIONS.find((a) => a.id === task.agentId) || AGENT_DEFINITIONS[0];
              const doneCount = task.steps.filter((s) => s.status === 'completed').length;
              return (
                <div
                  key={task.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{language === 'bn' ? agentMeta.nameBn : agentMeta.nameEn}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {doneCount}/{task.steps.length} {language === 'bn' ? 'ধাপ' : 'steps'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {new Date(task.updatedAt).toLocaleString()}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {task.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-3 self-start sm:self-center">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                        {task.status === 'completed' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        ) : task.status === 'failed' || task.status === 'cancelled' ? (
                          <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                        ) : task.status === 'awaiting_approval' ? (
                          <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        ) : (
                          <RefreshCw className="w-4 h-4 text-teal-600 dark:text-teal-400 animate-spin" />
                        )}
                        <span>{task.status}</span>
                      </span>

                      <button
                        type="button"
                        onClick={() => onOpenConversation(task.conversationId)}
                        className="px-3 py-1.5 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        {language === 'bn' ? 'চ্যাটে দেখুন' : 'Open Chat'}
                      </button>
                    </div>
                  </div>

                  {task.steps.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {task.steps.map((step, idx) => (
                        <div
                          key={step.id}
                          className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
                        >
                          {step.status === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          ) : step.status === 'failed' ? (
                            <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          )}
                          <span>
                            {idx + 1}. {step.title}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {task.summary && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">{task.summary}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
