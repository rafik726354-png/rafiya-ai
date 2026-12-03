import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Download,
  FileWarning,
  Globe,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { MicPermissionState } from '../hooks/useVoiceSystem.ts';
import type {
  AuditLogEntry,
  CodeSecurityAuditResult,
  Language,
  SecurityReconResult,
} from '../types/agent.ts';
import { ToolsTermuxView } from './ToolsTermuxView.tsx';

interface SecurityTerminalViewProps {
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

type SecuritySubTab = 'recon' | 'termux' | 'logs';

const SAMPLE_AUDIT_SNIPPET = `import express from 'express';
const router = express.Router();

router.get('/user', async (req, res) => {
  const userId = String(req.query.id || '');
  const query = "SELECT id, email FROM users WHERE id = " + userId;
  res.send('<div>' + userId + '</div>');
});`;

export const SecurityTerminalView: React.FC<SecurityTerminalViewProps> = ({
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
  const [subTab, setSubTab] = useState<SecuritySubTab>('recon');

  // Authorized Recon State
  const [target, setTarget] = useState('');
  const [scopeNote, setScopeNote] = useState('');
  const [authConfirmed, setAuthConfirmed] = useState(false);
  const [includePorts, setIncludePorts] = useState(true);
  const [reconLoading, setReconLoading] = useState(false);
  const [reconError, setReconError] = useState<string | null>(null);
  const [reconResult, setReconResult] = useState<SecurityReconResult | null>(null);

  // Code Security Auditor State
  const [filename, setFilename] = useState('routes/user.ts');
  const [sourceCode, setSourceCode] = useState('');
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditResult, setAuditResult] = useState<CodeSecurityAuditResult | null>(null);

  // Audit Logs State
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const loadAuditLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const res = await fetch('/api/audit-logs');
      const data = (await res.json()) as { logs?: AuditLogEntry[] };
      if (Array.isArray(data.logs)) {
        setLogs(data.logs);
      }
    } catch {
      // Ignore network errors cleanly
    } finally {
      setLogsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'logs') {
      loadAuditLogs();
    }
  }, [subTab, loadAuditLogs]);

  const handleRunRecon = async (e: React.FormEvent) => {
    e.preventDefault();
    setReconError(null);
    setReconResult(null);
    setReconLoading(true);
    try {
      const res = await fetch('/api/security/recon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target: target.trim(),
          scopeNote: scopeNote.trim(),
          authorizationConfirmed: authConfirmed,
          includePorts,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        result?: SecurityReconResult;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.result) {
        setReconError(data.error || `HTTP ${res.status}`);
      } else {
        setReconResult(data.result);
      }
    } catch (err) {
      setReconError(err instanceof Error ? err.message : 'Reconnaissance request failed.');
    } finally {
      setReconLoading(false);
    }
  };

  const handleRunCodeAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuditError(null);
    setAuditResult(null);
    setAuditLoading(true);
    try {
      const res = await fetch('/api/security/code-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: filename.trim() || 'snippet.ts',
          code: sourceCode,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        result?: CodeSecurityAuditResult;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.result) {
        setAuditError(data.error || `HTTP ${res.status}`);
      } else {
        setAuditResult(data.result);
      }
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Code audit request failed.');
    } finally {
      setAuditLoading(false);
    }
  };

  const handleClearLogs = async () => {
    try {
      await fetch('/api/audit-logs/clear', { method: 'POST' });
      setLogs([]);
    } catch {
      // Ignore
    }
  };

  const handleExportReconMarkdown = () => {
    if (!reconResult) return;
    const openPorts = reconResult.ports.filter((p) => p.state === 'open');
    const lines = [
      `# RAFIYA AI Authorized Security Report — ${reconResult.target}`,
      `Timestamp: ${new Date(reconResult.timestamp).toISOString()}`,
      `Authorization Scope: ${reconResult.scopeNote}`,
      `Resolved IPs: ${reconResult.resolvedIps.join(', ')}`,
      '',
      '## DNS Records',
      `- A: ${reconResult.dns.a.join(', ') || 'None'}`,
      `- AAAA: ${reconResult.dns.aaaa.join(', ') || 'None'}`,
      `- NS: ${reconResult.dns.ns.join(', ') || 'None'}`,
      `- MX: ${reconResult.dns.mx.map((m) => `${m.exchange} (prio ${m.priority})`).join(', ') || 'None'}`,
      '',
      '## TLS Certificate (Port 443)',
      reconResult.tls.error
        ? `- Error: ${reconResult.tls.error}`
        : `- Protocol: ${reconResult.tls.protocol || 'Unknown'} | Cipher: ${reconResult.tls.cipher || 'Unknown'}\n- Issuer: ${reconResult.tls.issuer || 'Unknown'}\n- Expires: ${reconResult.tls.validTo || 'Unknown'} (${reconResult.tls.daysRemaining ?? '?'} days remaining)`,
      '',
      '## Open Allowlisted Ports',
      openPorts.length > 0
        ? openPorts.map((p) => `- ${p.port}/${p.service} (${p.latencyMs}ms)`).join('\n')
        : '- No open ports detected in the allowlisted service catalog.',
      '',
      '## HTTP Security Headers',
      reconResult.httpHeaders.error
        ? `- Error: ${reconResult.httpHeaders.error}`
        : `- Status: ${reconResult.httpHeaders.statusCode ?? '?'} (${reconResult.httpHeaders.finalUrl || ''})\n- Missing headers: ${reconResult.httpHeaders.missingSecurityHeaders.join(', ') || 'None'}\n- security.txt: ${reconResult.httpHeaders.securityTxtFound ? 'Present' : 'Not found'}`,
      '',
      '## Findings & Remediation',
      ...(reconResult.findings.length > 0
        ? reconResult.findings.map(
            (f) =>
              `### [${f.severity.toUpperCase()}] ${f.title}\n- Observation: ${f.description}\n- Remediation: ${f.remediation}\n`
          )
        : ['- No automated findings flagged.']),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rafiya-security-report-${reconResult.target}-${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportLogsJson = () => {
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rafiya-audit-logs-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full flex flex-col min-h-0 bg-slate-50 dark:bg-slate-950">
      {/* Segmented Security & Ops Bar */}
      <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {language === 'bn'
              ? 'সাইবারসিকিউরিটি, Termux ও অ্যাক্টিভিটি লগ'
              : 'Cybersecurity, Linux & Session Logs'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'bn'
              ? 'শুধুমাত্র অনুমোদিত ডোমেইন ও সোর্স কোড অডিটের জন্য; প্রাইভেট/লোকাল IP ও ক্ষতিকর স্ক্যান সার্ভার থেকে ব্লক করা।'
              : 'Defensive authorized diagnostics only. Loopback, RFC1918 private IPs, and unauthorized scanning are blocked server-side.'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl self-start sm:self-center">
          <button
            type="button"
            onClick={() => setSubTab('recon')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              subTab === 'recon'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{language === 'bn' ? 'সিকিউরিটি অডিট' : 'Recon & Audit'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('termux')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              subTab === 'termux'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>{language === 'bn' ? 'Termux ও টুলস' : 'Termux & Tools'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('logs')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              subTab === 'logs'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" />
            <span>{language === 'bn' ? 'অডিট লগ' : 'Audit Logs'}</span>
          </button>
        </div>
      </div>

      {subTab === 'termux' && (
        <div className="flex-1 min-h-0">
          <ToolsTermuxView
            language={language}
            isOnline={isOnline}
            geminiConfigured={geminiConfigured}
            firebaseSignedIn={firebaseSignedIn}
            appCheckActive={appCheckActive}
            micPermission={micPermission}
            termuxBridgeUrl={termuxBridgeUrl}
            termuxToken={termuxToken}
            onUpdateBridgeUrl={onUpdateBridgeUrl}
            onUpdateToken={onUpdateToken}
          />
        </div>
      )}

      {subTab === 'recon' && (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-5xl mx-auto space-y-6">
            {/* Authorized Domain Reconnaissance Card */}
            <form
              onSubmit={handleRunRecon}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Globe className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {language === 'bn'
                        ? 'অনুমোদিত ডোমেইন নিরাপত্তা বিশ্লেষণ (DNS / TLS / পোর্ট / হেডার)'
                        : 'Authorized Domain Recon (DNS, TLS, Safe Ports & Headers)'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {language === 'bn'
                        ? 'সরাসরি সার্ভার থেকে অনুমোদিত পাবলিক হোস্ট যাচাই করে বাস্তব নিরাপত্তা রিপোর্ট তৈরি করে।'
                        : 'Performs real server-side DNS, TLS certificate, allowlisted service port, and HTTP security header checks.'}
                    </p>
                  </div>
                </div>
                {reconResult && (
                  <button
                    type="button"
                    onClick={handleExportReconMarkdown}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{language === 'bn' ? 'রিপোর্ট ডাউনলোড' : 'Export Report (.md)'}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'টার্গেট ডোমেইন বা হোস্টনেম' : 'Target Domain / Hostname'}
                  </span>
                  <input
                    type="text"
                    required
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    placeholder="example.com"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm font-mono text-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {language === 'bn' ? 'অনুমোদনের পরিধি (Scope Note)' : 'Authorization Scope Note'}
                  </span>
                  <input
                    type="text"
                    required
                    value={scopeNote}
                    onChange={(e) => setScopeNote(e.target.value)}
                    placeholder={
                      language === 'bn'
                        ? 'নিজস্ব ডোমেইন / লিখিত অনুমোদিত অডিট'
                        : 'Authorized security audit on owned domain'
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-2">
                  <label className="inline-flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={authConfirmed}
                      onChange={(e) => setAuthConfirmed(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded accent-teal-700 shrink-0"
                    />
                    <span>
                      {language === 'bn'
                        ? 'আমি নিশ্চিত করছি যে এই ডোমেইনটি পরীক্ষা করার বৈধ মালিকানা বা লিখিত অনুমতি আমার রয়েছে।'
                        : 'I confirm I own this target or have explicit written authorization to inspect it.'}
                    </span>
                  </label>
                  <label className="block pl-6 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includePorts}
                      onChange={(e) => setIncludePorts(e.target.checked)}
                      className="w-3.5 h-3.5 mr-2 rounded accent-teal-700 align-middle"
                    />
                    <span>
                      {language === 'bn'
                        ? 'অ্যালাউ-লিস্টেড সাধারণ সার্ভিস পোর্ট (১৭টি) যাচাই অন্তর্ভুক্ত করুন'
                        : 'Include allowlisted common service port probe (17 ports)'}
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={reconLoading || !isOnline || !target.trim() || !scopeNote.trim() || !authConfirmed}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-4 h-4 ${reconLoading ? 'animate-spin' : ''}`} />
                  <span>
                    {reconLoading
                      ? language === 'bn'
                        ? 'বিশ্লেষণ চলছে...'
                        : 'Inspecting Target...'
                      : language === 'bn'
                      ? 'নিরাপত্তা বিশ্লেষণ চালান'
                      : 'Run Authorized Recon'}
                  </span>
                </button>
              </div>

              {reconError && (
                <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{reconError}</span>
                </div>
              )}

              {reconResult && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                    <div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Target</p>
                      <p className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {reconResult.target}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Primary IP</p>
                      <p className="text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 truncate">
                        {reconResult.resolvedIps[0] || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">TLS Validity</p>
                      <p className="text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {typeof reconResult.tls.daysRemaining === 'number'
                          ? `${reconResult.tls.daysRemaining}d (${reconResult.tls.protocol || 'TLS'})`
                          : reconResult.tls.error
                          ? 'Error'
                          : 'Checked'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Findings</p>
                      <p className="text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {reconResult.findings.length}
                      </p>
                    </div>
                  </div>

                  {/* DNS & HTTP Security Headers */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">DNS Records</p>
                      <div className="space-y-1 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        <p>A: {reconResult.dns.a.join(', ') || 'None'}</p>
                        <p>AAAA: {reconResult.dns.aaaa.join(', ') || 'None'}</p>
                        <p>NS: {reconResult.dns.ns.join(', ') || 'None'}</p>
                        <p>
                          MX:{' '}
                          {reconResult.dns.mx.map((m) => `${m.exchange}:${m.priority}`).join(', ') ||
                            'None'}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        HTTP Security Headers & TLS
                      </p>
                      <div className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                        <p className="font-mono">
                          HTTPS Status: {reconResult.httpHeaders.statusCode ?? 'N/A'} · security.txt:{' '}
                          {reconResult.httpHeaders.securityTxtFound ? 'Found' : 'Missing'}
                        </p>
                        <p>
                          Missing Headers:{' '}
                          <span className="font-mono text-amber-700 dark:text-amber-400">
                            {reconResult.httpHeaders.missingSecurityHeaders.join(', ') || 'None'}
                          </span>
                        </p>
                        {reconResult.tls.issuer && (
                          <p>
                            TLS Issuer: {reconResult.tls.issuer} · Cipher: {reconResult.tls.cipher}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Allowlisted Ports */}
                  {reconResult.ports.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Allowlisted Service Ports ({reconResult.ports.filter((p) => p.state === 'open').length} open)
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 text-xs font-mono">
                        {reconResult.ports.map((port) => (
                          <div
                            key={port.port}
                            className={`px-2.5 py-2 rounded-lg border tabular-nums ${
                              port.state === 'open'
                                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                                : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            <div className="font-semibold">
                              {port.port}/{port.service}
                            </div>
                            <div className="text-[10px]">
                              {port.state} · {port.latencyMs}ms
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Recon Findings */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {language === 'bn' ? 'শনাক্তকৃত ঝুঁকি ও প্রতিকার' : 'Security Observations & Remediation'}
                    </p>
                    {reconResult.findings.length === 0 ? (
                      <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>No critical exposure detected across checked rules.</span>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                        {reconResult.findings.map((f) => (
                          <div key={f.id} className="p-3.5 space-y-1 text-xs">
                            <div className="flex items-center gap-2">
                              <span
                                className={`font-mono font-bold uppercase ${
                                  f.severity === 'critical' || f.severity === 'high'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : f.severity === 'medium'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                [{f.severity}]
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {f.title}
                              </span>
                            </div>
                            <p className="text-slate-600 dark:text-slate-300">{f.description}</p>
                            <p className="text-teal-700 dark:text-teal-400">
                              Fix: {f.remediation}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </form>

            {/* Static Source Code Security Auditor */}
            <form
              onSubmit={handleRunCodeAudit}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Code2 className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {language === 'bn'
                        ? 'স্ট্যাটিক সোর্স কোড সিকিউরিটি অডিটর'
                        : 'Static Source Code Security Auditor'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {language === 'bn'
                        ? 'হার্ডকোডেড সিক্রেট, SQL ইনজেকশন, শেল এক্সিকিউশন, XSS সিঙ্ক এবং দুর্বল হ্যাশ লাইন-নম্বরসহ পরীক্ষা করে।'
                        : 'Detects hardcoded secrets, SQL string concatenation, shell injection patterns, DOM XSS sinks, TLS bypass, and weak hashes.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSourceCode(SAMPLE_AUDIT_SNIPPET)}
                  className="px-3 py-1.5 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start"
                >
                  {language === 'bn' ? 'উদাহরণ কোড লোড করুন' : 'Load Sample Snippet'}
                </button>
              </div>

              <div className="space-y-3">
                <input
                  type="text"
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  placeholder="routes/auth.ts"
                  className="w-full sm:w-80 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
                <textarea
                  rows={6}
                  value={sourceCode}
                  onChange={(e) => setSourceCode(e.target.value)}
                  placeholder={
                    language === 'bn'
                      ? 'সিকিউরিটি অডিটের জন্য কোড এখানে পেস্ট করুন...'
                      : 'Paste TypeScript, JavaScript, Python, or Kotlin code to audit...'
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {sourceCode ? `${sourceCode.split('\n').length} lines` : '0 lines'}
                </span>
                <button
                  type="submit"
                  disabled={auditLoading || !sourceCode.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  <FileWarning className="w-4 h-4" />
                  <span>
                    {auditLoading
                      ? language === 'bn'
                        ? 'অডিট চলছে...'
                        : 'Auditing...'
                      : language === 'bn'
                      ? 'কোড সিকিউরিটি অডিট চালান'
                      : 'Run Code Audit'}
                  </span>
                </button>
              </div>

              {auditError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{auditError}</p>
              )}

              {auditResult && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {auditResult.filename} ({auditResult.lineCount} lines)
                    </span>
                    <span className="text-rose-600 dark:text-rose-400">
                      Critical: {auditResult.summary.critical}
                    </span>
                    <span className="text-amber-600 dark:text-amber-400">
                      High: {auditResult.summary.high}
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      Medium: {auditResult.summary.medium}
                    </span>
                  </div>

                  {auditResult.findings.length === 0 ? (
                    <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>No matching security anti-patterns found by static rules.</span>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                      {auditResult.findings.map((f) => (
                        <div key={f.id} className="p-3.5 space-y-1 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold uppercase text-rose-600 dark:text-rose-400">
                              [{f.severity}]
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {f.title}
                            </span>
                          </div>
                          {f.evidence && (
                            <pre className="p-2 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto">
                              {f.evidence}
                            </pre>
                          )}
                          <p className="text-slate-600 dark:text-slate-300">{f.description}</p>
                          <p className="text-teal-700 dark:text-teal-400">Fix: {f.remediation}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {subTab === 'logs' && (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-5xl mx-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {language === 'bn'
                  ? 'এজেন্ট রান, প্রোভাইডার ফলব্যাক, নিরাপত্তা অডিট, অনুমোদন গেট এবং Termux ইভেন্টের প্রকৃত সার্ভার লগ।'
                  : 'Real server-side audit trail for agent runs, provider fallback, security audits, approvals, and Termux commands.'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadAuditLogs}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${logsLoading ? 'animate-spin' : ''}`} />
                  <span>{language === 'bn' ? 'রিফ্রেশ' : 'Refresh'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportLogsJson}
                  disabled={logs.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export JSON</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearLogs}
                  disabled={logs.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-rose-600 dark:text-rose-400 disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'মুছুন' : 'Clear'}</span>
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
              {logs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  {language === 'bn'
                    ? 'এই সেশনে এখনো কোনো অডিট লগ রেকর্ড হয়নি।'
                    : 'No session audit events recorded yet.'}
                </div>
              ) : (
                logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{new Date(entry.timestamp).toLocaleTimeString()}</span>
                        <span>·</span>
                        <span
                          className={
                            entry.severity === 'error'
                              ? 'text-rose-600 dark:text-rose-400 font-semibold'
                              : entry.severity === 'warning'
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : 'text-teal-700 dark:text-teal-400 font-semibold'
                          }
                        >
                          {entry.category}/{entry.action}
                        </span>
                        <span>·</span>
                        <span>{entry.actor}</span>
                      </div>
                      <p className="text-slate-800 dark:text-slate-200 break-words">{entry.detail}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
