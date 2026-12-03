import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import { UI_TEXT } from '../lib/i18n.ts';
import type { Language, TermuxAllowlistItem } from '../types/agent.ts';
import type { MicPermissionState } from '../hooks/useVoiceSystem.ts';

interface ToolsTermuxViewProps {
  language: Language;
  isOnline: boolean;
  geminiConfigured: boolean;
  firebaseSignedIn: boolean;
  appCheckActive: boolean;
  micPermission: MicPermissionState;
  termuxBridgeUrl: string;
  termuxToken: string;
  onUpdateBridgeUrl: (url: string) => void;
  onUpdateToken: (token: string) => void;
}

export const ToolsTermuxView: React.FC<ToolsTermuxViewProps> = ({
  language,
  isOnline,
  geminiConfigured,
  firebaseSignedIn,
  appCheckActive,
  micPermission,
  termuxBridgeUrl,
  termuxToken,
  onUpdateBridgeUrl,
  onUpdateToken,
}) => {
  const t = UI_TEXT[language];
  const [allowlist, setAllowlist] = useState<TermuxAllowlistItem[]>([]);
  const [selectedCommand, setSelectedCommand] = useState('uname -a');
  const [testing, setTesting] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<{
    checked: boolean;
    connected: boolean;
    latencyMs?: number;
    deviceInfo?: string;
    error?: string;
  }>({ checked: false, connected: false });
  const [execOutput, setExecOutput] = useState<{
    ok: boolean;
    command: string;
    stdout?: string;
    stderr?: string;
    error?: string;
  } | null>(null);

  useEffect(() => {
    fetch('/api/termux/allowlist')
      .then((r) => r.json())
      .then((data: { allowlist?: TermuxAllowlistItem[] }) => {
        if (Array.isArray(data.allowlist)) {
          setAllowlist(data.allowlist);
        }
      })
      .catch(() => {
        // Offline or unreachable
      });
  }, []);

  const handleTestConnection = async () => {
    setTesting(true);
    setExecOutput(null);
    try {
      const res = await fetch('/api/termux/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bridgeUrl: termuxBridgeUrl, token: termuxToken }),
      });
      const data = (await res.json()) as {
        connected: boolean;
        latencyMs?: number;
        deviceInfo?: string;
        error?: string;
      };
      setBridgeStatus({ checked: true, ...data });
    } catch (err) {
      setBridgeStatus({
        checked: true,
        connected: false,
        error: err instanceof Error ? err.message : 'Network error',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleRunAllowlisted = async () => {
    setExecuting(true);
    setExecOutput(null);
    try {
      const res = await fetch('/api/termux/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bridgeUrl: termuxBridgeUrl,
          token: termuxToken,
          command: selectedCommand,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        command: string;
        stdout?: string;
        stderr?: string;
        error?: string;
      };
      setExecOutput(data);
    } catch (err) {
      setExecOutput({
        ok: false,
        command: selectedCommand,
        error: err instanceof Error ? err.message : 'Execution request failed',
      });
    } finally {
      setExecuting(false);
    }
  };

  const connectionRows = [
    {
      name: language === 'bn' ? 'Gemini AI মূল ব্রেইন (Server SDK)' : 'Gemini AI Brain (Server SDK)',
      status: !isOnline
        ? t.disconnected
        : geminiConfigured
        ? t.connected
        : t.notConfigured,
      ok: isOnline && geminiConfigured,
    },
    {
      name: language === 'bn' ? 'Google Search গ্রাউন্ডিং ও URL Context' : 'Google Search Grounding & URL Context',
      status: isOnline && geminiConfigured ? t.connected : t.disconnected,
      ok: isOnline && geminiConfigured,
    },
    {
      name: language === 'bn' ? 'মাইক্রোফোন ও ভয়েস সিস্টেম' : 'Voice Input & Microphone Permission',
      status:
        micPermission === 'granted'
          ? language === 'bn'
            ? 'অনুমতি সক্রিয়'
            : 'Granted'
          : micPermission === 'denied'
          ? language === 'bn'
            ? 'অনুমতি প্রত্যাখ্যাত'
            : 'Denied'
          : micPermission === 'unsupported'
          ? language === 'bn'
            ? 'ব্রাউজারে অসমর্থিত'
            : 'Unsupported'
          : language === 'bn'
          ? 'প্রস্তুত (প্রথম ব্যবহারে অনুমতি চাইবে)'
          : 'Ready (Prompts on use)',
      ok: micPermission !== 'denied' && micPermission !== 'unsupported',
    },
    {
      name: language === 'bn' ? 'Firebase Auth ও Firestore সিঙ্ক' : 'Firebase Auth & Cloud Sync',
      status: firebaseSignedIn
        ? appCheckActive
          ? `${t.cloudSynced} · App Check`
          : t.cloudSynced
        : t.localMode,
      ok: true,
    },
    {
      name: language === 'bn' ? 'ঐচ্ছিক Termux লিনাক্স ব্রিজ' : 'Optional Termux Linux Bridge',
      status: bridgeStatus.checked
        ? bridgeStatus.connected
          ? `${t.connected}${bridgeStatus.latencyMs ? ` (${bridgeStatus.latencyMs}ms)` : ''}`
          : t.disconnected
        : t.notConfigured,
      ok: bridgeStatus.connected,
    },
  ];

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {language === 'bn'
              ? 'টুল সংযোগ ও ঐচ্ছিক Termux ব্রিজ'
              : 'Tool Connections & Optional Termux Bridge'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {language === 'bn'
              ? 'RAFIYA AI-এর সকল মূল এআই ফিচার Termux ছাড়াই কাজ করে। Termux একটি সম্পূর্ণ ঐচ্ছিক ও নিরাপদ অ্যালাউ-লিস্ট ভিত্তিক সংযোগ।'
              : 'All core RAFIYA AI features work completely without Termux. Termux is an optional, authenticated, strict allowlist integration.'}
          </p>
        </div>

        {/* Live Tool Connection Status Table */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {connectionRows.map((row) => (
            <div
              key={row.name}
              className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4"
            >
              <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {row.name}
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                {row.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <XCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                )}
                <span>{row.status}</span>
              </span>
            </div>
          ))}
        </div>

        {/* Optional Termux Bridge Configuration */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Terminal className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {language === 'bn'
                    ? 'Termux সিকিউর ব্রিজ কনফিগারেশন'
                    : 'Termux Secure Bridge Configuration'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn'
                    ? 'টোকেন শুধু বর্তমান সেশন মেমোরিতে থাকে (ডাটাবেসে সংরক্ষণ করা হয় না)।'
                    : 'Bearer token stays strictly in active session memory and is never persisted to Firestore.'}
                </p>
              </div>
            </div>

            <a
              href="/api/termux/companion-script"
              download="rafiya-termux-bridge.mjs"
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap self-start"
            >
              <Download className="w-4 h-4" />
              <span>
                {language === 'bn'
                  ? 'rafiya-termux-bridge.mjs ডাউনলোড'
                  : 'Download Bridge Script'}
              </span>
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'ব্রিজ URL (Localhost / LAN / HTTPS টানেল)' : 'Bridge Endpoint URL'}
              </span>
              <input
                type="url"
                value={termuxBridgeUrl}
                onChange={(e) => onUpdateBridgeUrl(e.target.value)}
                placeholder="http://127.0.0.1:8765"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 font-mono"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {language === 'bn' ? 'অথেনটিকেশন বিয়ারার টোকেন (সেশন মেমোরি)' : 'Bearer Token (Session Memory)'}
              </span>
              <input
                type="password"
                value={termuxToken}
                onChange={(e) => onUpdateToken(e.target.value)}
                placeholder="RAFIYA_BRIDGE_TOKEN"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100 font-mono"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || !termuxBridgeUrl.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${testing ? 'animate-spin' : ''}`} />
              <span>
                {language === 'bn' ? 'সংযোগ পরীক্ষা করুন' : 'Test Bridge Connection'}
              </span>
            </button>

            {bridgeStatus.checked && (
              <span
                className={`text-xs font-medium ${
                  bridgeStatus.connected
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {bridgeStatus.connected
                  ? `${bridgeStatus.deviceInfo} (${bridgeStatus.latencyMs}ms)`
                  : bridgeStatus.error}
              </span>
            )}
          </div>

          {/* Allowlisted Diagnostic Execution */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {language === 'bn'
                  ? 'অনুমোদিত কমান্ড তালিকা (Strict Allowlist)'
                  : 'Strict Read-Only Command Allowlist'}
              </h4>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <select
                value={selectedCommand}
                onChange={(e) => setSelectedCommand(e.target.value)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm font-mono text-slate-900 dark:text-slate-100"
              >
                {allowlist.map((item) => (
                  <option key={item.command} value={item.command}>
                    {item.command} — {language === 'bn' ? item.descriptionBn : item.descriptionEn}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleRunAllowlisted}
                disabled={executing || !termuxBridgeUrl.trim() || !termuxToken.trim()}
                className="px-4 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
              >
                {executing
                  ? language === 'bn'
                    ? 'চালানো হচ্ছে...'
                    : 'Running...'
                  : language === 'bn'
                  ? 'অনুমোদিত কমান্ড চালান'
                  : 'Run Allowlisted Command'}
              </button>
            </div>

            {execOutput && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 p-3.5 text-xs font-mono space-y-1.5">
                <div className="text-slate-400">$ {execOutput.command}</div>
                {execOutput.ok ? (
                  <pre className="whitespace-pre-wrap break-words text-emerald-300">
                    {execOutput.stdout || '(no output)'}
                  </pre>
                ) : (
                  <pre className="whitespace-pre-wrap break-words text-rose-400">
                    {execOutput.error || execOutput.stderr}
                  </pre>
                )}
              </div>
            )}
          </div>

          {/* Setup & Troubleshooting Guide */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">
              {language === 'bn'
                ? 'Termux সংযোগ ও সমস্যা সমাধান নির্দেশিকা'
                : 'Termux Setup & Troubleshooting Guide'}
            </h4>
            <p>
              {language === 'bn'
                ? '১. অ্যান্ড্রয়েডে Termux অ্যাপে Node.js ইনস্টল করুন: pkg update && pkg install nodejs -y'
                : '1. In Termux on Android, install Node.js: pkg update && pkg install nodejs -y'}
            </p>
            <p>
              {language === 'bn'
                ? '২. উপরের ডাউনলোড করা rafiya-termux-bridge.mjs ফাইলটি চালান: export RAFIYA_BRIDGE_TOKEN="your-16-char-secret" && node rafiya-termux-bridge.mjs'
                : '2. Run the downloaded script: export RAFIYA_BRIDGE_TOKEN="your-16-char-secret" && node rafiya-termux-bridge.mjs'}
            </p>
            <p>
              {language === 'bn'
                ? '৩. দূরবর্তী ব্রাউজার বা ক্লাউড প্রিভিউ থেকে সংযোগ করতে হলে ব্রিজটি HTTPS টানেল (যেমন Tailscale Funnel বা Cloudflare Tunnel) দিয়ে এক্সপোজ করুন; 127.0.0.1 শুধু একই অ্যান্ড্রয়েড ডিভাইসের APK/PWA থেকে কাজ করে।'
                : '3. When accessing RAFIYA AI from a cloud browser, expose the bridge over an authenticated HTTPS tunnel (e.g. Tailscale Funnel or Cloudflare Tunnel); 127.0.0.1 only works directly on the same Android device.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
