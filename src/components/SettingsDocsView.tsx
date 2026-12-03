import React, { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Cpu,
  Lock,
  LogIn,
  LogOut,
  Mic,
  Moon,
  Shield,
  Smartphone,
  Sun,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { AVAILABLE_MODELS, PAID_ONLY_MODELS, getModelsForProvider } from '../lib/models.ts';
import { getAndroidNativeState } from '../lib/androidBridge.ts';
import { UI_TEXT } from '../lib/i18n.ts';
import type { MicPermissionState } from '../hooks/useVoiceSystem.ts';
import type {
  AiProviderId,
  Language,
  ProviderStatusInfo,
  ThinkingLevelOption,
  UserSettings,
  VoiceEngineOption,
  VoiceNameOption,
} from '../types/agent.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface SettingsDocsViewProps {
  settings: UserSettings;
  user: User | null;
  authLoading: boolean;
  authError: string | null;
  appCheckActive: boolean;
  providers: ProviderStatusInfo[];
  micPermission: MicPermissionState;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onClearLocalCache: () => void;
}

export const SettingsDocsView: React.FC<SettingsDocsViewProps> = ({
  settings,
  user,
  authLoading,
  authError,
  appCheckActive,
  providers,
  micPermission,
  onUpdateSettings,
  onSignIn,
  onSignOut,
  onClearLocalCache,
}) => {
  const language: Language = settings.language;
  const t = UI_TEXT[language];
  const [activeDocTab, setActiveDocTab] = useState<'arch' | 'apk' | 'limits'>('arch');
  const [customModelInput, setCustomModelInput] = useState(
    AVAILABLE_MODELS.some((m) => m.id === settings.model) ? '' : settings.model
  );
  const [confirmClear, setConfirmClear] = useState(false);
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const nativeState = getAndroidNativeState();
  const providerModels = getModelsForProvider(settings.provider);
  const isPaidSelected = PAID_ONLY_MODELS.has(settings.model);

  const handleRequestNotificationPermission = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
    } catch {
      // Ignore permission rejection
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {language === 'bn'
              ? 'সেটিংস, AI প্রোভাইডার ও প্রাইভেসি সেন্টার'
              : 'Settings, AI Providers & Privacy Center'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? 'ফ্রি-ফার্স্ট নীতিমালা অনুযায়ী সকল API কী সার্ভার-সাইডে নিরাপদ রাখা হয়েছে।'
              : 'Free-First Policy: All API keys stay strictly server-side; free-tier compatible models are enabled by default.'}
          </p>
        </div>

        {/* Account, Cloud Sync & PWA Install */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {language === 'bn' ? 'অ্যাকাউন্ট ও ক্লাউড সিঙ্ক' : 'Account & Cloud Sync'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {user
                  ? `${user.displayName || user.email} · ${t.cloudSynced}`
                  : language === 'bn'
                  ? 'লোকাল ডিভাইস স্টোরেজে সংরক্ষিত হচ্ছে। ক্রস-ডিভাইস সিঙ্কের জন্য Google সাইন-ইন করুন।'
                  : 'Saving locally on this device. Sign in with Google to sync history and settings to Firestore.'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>
                  Firebase App Check:{' '}
                  {appCheckActive
                    ? language === 'bn'
                      ? 'সক্রিয় (reCAPTCHA v3)'
                      : 'Active (reCAPTCHA v3)'
                    : language === 'bn'
                    ? 'ঐচ্ছিক সাইট-কী যুক্ত করলে সক্রিয় হবে'
                    : 'Optional (set VITE_FIREBASE_APP_CHECK_SITE_KEY to enforce)'}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <PWAInstallButton language={language} />
              {user ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  disabled={authLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{t.signOut}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={authLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{t.signInGoogle}</span>
                </button>
              )}
            </div>
          </div>

          {authError && (
            <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
              {authError}
            </div>
          )}
        </div>

        {/* Multi-Provider AI Manager & Quota Fallback */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div className="flex items-start gap-2.5">
            <Cpu className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {language === 'bn'
                  ? 'মাল্টি-প্রোভাইডার AI ব্রেইন ও কোটা ফলব্যাক'
                  : 'Multi-Provider AI Manager & Quota-Aware Fallback'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? 'সার্ভারে কনফিগার করা প্রোভাইডার অবস্থা নিচে দেখানো হয়েছে (কোনো API কী ক্লায়েন্টে সংরক্ষিত হয় না)।'
                  : 'Live server-side provider availability (secrets stay strictly in server environment variables).'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {providers.map((prov) => (
              <div
                key={prov.id}
                className="px-4 py-3 flex items-center justify-between gap-4 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {prov.label}
                  </span>
                  <span className="ml-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {prov.envVarName}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
                  {prov.configured ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-emerald-700 dark:text-emerald-400">{t.connected}</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 text-slate-400" />
                      <span className="text-slate-500 dark:text-slate-400">{t.notConfigured}</span>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'পছন্দের AI প্রোভাইডার' : 'Preferred AI Provider'}
              </span>
              <select
                value={settings.provider}
                onChange={(e) => {
                  const nextProvider = e.target.value as AiProviderId;
                  const nextCatalog = getModelsForProvider(nextProvider);
                  const currentStillValid = nextCatalog.some((m) => m.id === settings.model);
                  onUpdateSettings({
                    provider: nextProvider,
                    model: currentStillValid ? settings.model : nextCatalog[0]?.id || 'gemini-4-hydrogen',
                  });
                }}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="auto">
                  {language === 'bn'
                    ? 'স্বয়ংক্রিয় (Gemini প্রাথমিক + ফ্রি ফলব্যাক)'
                    : 'Auto (Gemini Primary + Free Fallback)'}
                </option>
                <option value="gemini">Google Gemini (Official SDK)</option>
                <option value="groq">Groq (Optional Free Tier · Llama 3.3)</option>
                <option value="openrouter">OpenRouter (Optional :free Models)</option>
              </select>
            </label>

            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer min-h-[40px]">
                <input
                  type="checkbox"
                  checked={settings.autoFallback}
                  onChange={(e) => onUpdateSettings({ autoFallback: e.target.checked })}
                  className="w-4 h-4 rounded accent-teal-700"
                />
                <span>
                  {language === 'bn'
                    ? 'কোটা শেষ হলে (429) স্বয়ংক্রিয়ভাবে অন্য ফ্রি প্রোভাইডারে ফলব্যাক করুন'
                    : 'Auto-fallback to configured free providers on quota limit (429)'}
                </span>
              </label>
            </div>
          </div>

          {/* Language, Theme & Model Settings */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'প্রাথমিক ভাষা' : 'Primary Language'}
              </span>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ language: 'bn' })}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                    settings.language === 'bn'
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  বাংলা (BD)
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ language: 'en' })}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                    settings.language === 'en'
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  English
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'অ্যাপ থিম' : 'Interface Theme'}
              </span>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ theme: 'light' })}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                    settings.theme === 'light'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-400'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'লাইট' : 'Light'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ theme: 'dark' })}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                    settings.theme === 'dark'
                      ? 'bg-slate-900 text-teal-300 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'ডার্ক' : 'Dark'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'AI মডেল (প্রতিস্থাপনযোগ্য)' : 'AI Model (Replaceable)'}
              </span>
              <select
                value={
                  providerModels.some((m) => m.id === settings.model) ? settings.model : 'custom'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val !== 'custom') {
                    setCustomModelInput('');
                    onUpdateSettings({ model: val });
                  }
                }}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
              >
                {providerModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.id})
                  </option>
                ))}
                <option value="custom">
                  {language === 'bn' ? 'কাস্টম মডেল আইডি...' : 'Custom Model ID...'}
                </option>
              </select>

              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={customModelInput}
                  onChange={(e) => setCustomModelInput(e.target.value)}
                  placeholder="Optional custom model ID (e.g. gemini-4-hydrogen)"
                  className="flex-1 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={!customModelInput.trim()}
                  onClick={() => onUpdateSettings({ model: customModelInput.trim() })}
                  className="px-3 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
                >
                  {language === 'bn' ? 'সেট' : 'Apply'}
                </button>
              </div>

              {isPaidSelected && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400">
                  {language === 'bn'
                    ? 'সতর্কতা: এই মডেলটির জন্য পেইড বিলিং-সক্রিয় API কী প্রয়োজন হতে পারে।'
                    : 'Notice: This model may require a billing-enabled API key.'}
                </p>
              )}
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'রিজনিং গভীরতা (Thinking Level)' : 'Reasoning Depth'}
              </span>
              <select
                value={settings.thinkingLevel}
                onChange={(e) =>
                  onUpdateSettings({ thinkingLevel: e.target.value as ThinkingLevelOption })
                }
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="LOW">LOW — Fast & Low Latency</option>
                <option value="MEDIUM">MEDIUM — Balanced</option>
                <option value="HIGH">HIGH — Deep Reasoning</option>
                <option value="XHIGH">XHIGH — Maximum Agentic Depth</option>
              </select>
            </label>
          </div>

          {/* Voice Settings */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {language === 'bn' ? 'ভয়েস ও টেক্সট-টু-স্পিচ নিয়ন্ত্রণ' : 'Voice & Text-to-Speech Controls'}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'ভয়েস ইঞ্জিন' : 'TTS Engine'}
                </span>
                <select
                  value={settings.voiceEngine}
                  onChange={(e) =>
                    onUpdateSettings({ voiceEngine: e.target.value as VoiceEngineOption })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="gemini">Gemini Natural TTS (bn-BD / EN)</option>
                  <option value="device">Device Offline SpeechSynthesis</option>
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'ভয়েস পারসোনা' : 'Voice Persona'}
                </span>
                <select
                  value={settings.voiceName}
                  onChange={(e) =>
                    onUpdateSettings({ voiceName: e.target.value as VoiceNameOption })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="Kore">Kore (Clear & Balanced)</option>
                  <option value="Zephyr">Zephyr (Warm Conversational)</option>
                  <option value="Puck">Puck (Bright & Crisp)</option>
                  <option value="Charon">Charon (Deep & Calm)</option>
                  <option value="Fenrir">Fenrir (Strong & Direct)</option>
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {language === 'bn' ? 'কথার গতি' : 'Speech Speed'}:{' '}
                  <span className="font-mono tabular-nums">{settings.voiceSpeed.toFixed(2)}x</span>
                </span>
                <input
                  type="range"
                  min={0.75}
                  max={1.5}
                  step={0.05}
                  value={settings.voiceSpeed}
                  onChange={(e) => onUpdateSettings({ voiceSpeed: Number(e.target.value) })}
                  className="w-full h-11 accent-teal-700"
                />
              </label>
            </div>

            <div className="flex flex-col sm:flex-row gap-4">
              <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer min-h-[40px]">
                <input
                  type="checkbox"
                  checked={settings.autoSpeak}
                  onChange={(e) => onUpdateSettings({ autoSpeak: e.target.checked })}
                  className="w-4 h-4 rounded accent-teal-700"
                />
                <span>
                  {language === 'bn'
                    ? 'উত্তর সম্পন্ন হলে স্বয়ংক্রিয়ভাবে পড়ে শোনান'
                    : 'Auto-speak completed responses'}
                </span>
              </label>

              <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer min-h-[40px]">
                <input
                  type="checkbox"
                  checked={settings.requireApprovalForTools}
                  onChange={(e) =>
                    onUpdateSettings({ requireApprovalForTools: e.target.checked })
                  }
                  className="w-4 h-4 rounded accent-teal-700"
                />
                <span>
                  {language === 'bn'
                    ? 'ওয়েব সার্চ / URL টুলের আগেও অনুমতি নিন'
                    : 'Require approval before Web Search / URL tools'}
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* Privacy & Permission Center */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-start gap-2.5">
            <Lock className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {language === 'bn'
                  ? 'প্রাইভেসি ও পারমিশন সেন্টার'
                  : 'Privacy & Permission Center'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {language === 'bn'
                  ? 'কোনো গোপন অডিও রেকর্ডিং বা পারমিশন বাইপাস করা হয় না; প্রতিটি ডিভাইস পারমিশন ব্যবহারকারীর নিয়ন্ত্রণে থাকে।'
                  : 'Zero covert recording or permission bypass. All microphone, notification, and Android system roles require explicit user consent.'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                <Mic className="w-4 h-4 text-slate-500" />
                <span>{language === 'bn' ? 'মাইক্রোফোন পারমিশন' : 'Microphone Permission'}</span>
              </span>
              <span className="font-mono text-slate-700 dark:text-slate-300">{micPermission}</span>
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                <Bell className="w-4 h-4 text-slate-500" />
                <span>{language === 'bn' ? 'নোটিফিকেশন পারমিশন' : 'Notification Permission'}</span>
              </span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-slate-700 dark:text-slate-300">{notifPermission}</span>
                {notifPermission === 'default' && (
                  <button
                    type="button"
                    onClick={handleRequestNotificationPermission}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {language === 'bn' ? 'অনুমতি দিন' : 'Enable'}
                  </button>
                )}
              </div>
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                <Smartphone className="w-4 h-4 text-slate-500" />
                <span>
                  {language === 'bn' ? 'নেটিভ অ্যান্ড্রয়েড ব্রিজ / রোল' : 'Native Android Bridge & Assistant Role'}
                </span>
              </span>
              <span className="font-mono text-slate-700 dark:text-slate-300">
                {nativeState.isNativeAndroid
                  ? `service:${nativeState.serviceState} · default:${nativeState.isDefaultAssistant}`
                  : 'Browser / PWA Session'}
              </span>
            </div>
          </div>

          {/* Local Device Data Management */}
          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {language === 'bn'
                ? 'এই ব্রাউজারে সংরক্ষিত লোকাল কথোপকথন ও টাস্ক ক্যাশ পরিষ্কার করুন।'
                : 'Clear locally cached conversations and task history on this device.'}
            </span>
            {confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearLocalCache();
                    setConfirmClear(false);
                  }}
                  className="px-3 py-2 min-h-[38px] rounded-xl bg-rose-600 text-white text-xs font-semibold"
                >
                  {language === 'bn' ? 'নিশ্চিত মুছুন' : 'Confirm Clear'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-2 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium"
                >
                  {language === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'লোকাল ক্যাশ মুছুন' : 'Clear Local Cache'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Architecture, Android APK & Limitations Documentation */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit">
            {(
              [
                { id: 'arch', label: language === 'bn' ? 'আর্কিটেকচার ও API' : 'Architecture & API' },
                { id: 'apk', label: language === 'bn' ? 'Android APK নির্দেশিকা' : 'Android Native & APK' },
                { id: 'limits', label: language === 'bn' ? 'সীমাবদ্ধতা ও নীতি' : 'Limits & Policy' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveDocTab(tab.id)}
                className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  activeDocTab === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeDocTab === 'arch' && (
            <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
              <p>
                <strong>Server-First Multi-Provider AI:</strong> Primary Gemini SDK calls run in{' '}
                <code className="font-mono">server/agentEngine.ts</code> with optional free-tier fallback
                across <code className="font-mono">GROQ_API_KEY</code> and{' '}
                <code className="font-mono">OPENROUTER_API_KEY</code> (<code className="font-mono">server/aiProviders.ts</code>).
                Zero API keys are ever shipped to client code or APK bundles.
              </p>
              <p>
                <strong>10 Specialized Agents + Defensive Cybersecurity Engine:</strong> Authorized
                target validation (<code className="font-mono">server/securityScanner.ts</code>), DNS/TLS/port/header
                auditing, static code vulnerability scanning, Termux allowlist execution, and session audit logs.
              </p>
            </div>
          )}

          {activeDocTab === 'apk' && (
            <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
              <p>
                <strong>Native Kotlin Android Project (/android/):</strong> Includes{' '}
                <code className="font-mono">AssistantForegroundService</code> (persistent notification with
                Start/Pause/Stop + <code className="font-mono">START_STICKY</code> state persistence),{' '}
                <code className="font-mono">RafiyaVoiceInteractionService</code> (Android{' '}
                <code className="font-mono">ASSIST</code> role), <code className="font-mono">RafiyaQuickSettingsTileService</code>,
                battery optimization handling, and runtime microphone/notification checks.
              </p>
              <p>
                <strong>Build Release APK:</strong> Set <code className="font-mono">RAFIYA_BACKEND_URL</code> in{' '}
                <code className="font-mono">android/gradle.properties</code> to your deployed HTTPS backend
                and run <code className="font-mono">./gradlew assembleRelease</code> in Android Studio or CLI
                with JDK 17 + Android SDK 35. Full checklist in <code className="font-mono">ANDROID_APK_GUIDE.md</code>.
              </p>
            </div>
          )}

          {activeDocTab === 'limits' && (
            <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
              <p>
                <strong>Free-Tier Quotas:</strong> Free-tier AI providers enforce per-minute and daily token
                limits. RAFIYA AI detects HTTP 429 quota errors and falls back only across actually configured
                server providers without hiding errors.
              </p>
              <p>
                <strong>Execution & Authorization Policy:</strong> Persistent background service capabilities
                apply strictly inside the native Android project (<code className="font-mono">/android/</code>);
                browser/PWA sessions run in the active foreground only. Cybersecurity recon requires explicit
                target authorization and blocks private/loopback/metadata IPs.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
