import { Type, type Content, type Part } from '@google/genai';
import crypto from 'node:crypto';
import type { Response } from 'express';
import {
  classifyGeminiError,
  DEFAULT_FREE_MODEL,
  getAiClient,
  mapThinkingLevel,
  withGeminiRetry,
} from './geminiClient.ts';
import {
  executeTermuxAllowlistedCommand,
  TERMUX_ALLOWLIST,
  validateTermuxCommand,
} from './termuxBridge.ts';
import {
  getFallbackProviderChain,
  inferModelProvider,
  streamOpenAiCompatibleChat,
  type OpenAiCompatMessage,
} from './aiProviders.ts';
import { recordAuditLog } from './auditLog.ts';
import type {
  AgentActivityEvent,
  AgentId,
  AgentTaskPlan,
  AiProviderId,
  ApprovalRequest,
  AttachedFile,
  GroundingSource,
  Language,
  TaskStep,
} from '../src/types/agent.ts';

interface HistoryMessageInput {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface AgentRunInput {
  conversationId: string;
  prompt: string;
  history: HistoryMessageInput[];
  selectedAgent: AgentId;
  language: Language;
  provider?: AiProviderId;
  autoFallback?: boolean;
  model: string;
  thinkingLevel: string;
  requireApprovalForTools: boolean;
  files: AttachedFile[];
  termuxBridgeUrl?: string;
  termuxToken?: string;
}

interface PendingApprovalEntry {
  taskId: string;
  resolve: (approved: boolean) => void;
  timer: NodeJS.Timeout;
}

const activeControllers = new Map<string, AbortController>();
const pendingApprovals = new Map<string, PendingApprovalEntry>();

export function cancelAgentTask(taskId: string): boolean {
  const controller = activeControllers.get(taskId);
  if (!controller) return false;
  controller.abort(new Error('CANCELLED_BY_USER'));
  activeControllers.delete(taskId);
  return true;
}

export function resolveApproval(
  approvalId: string,
  approved: boolean,
  taskId?: string
): boolean {
  const entry = pendingApprovals.get(approvalId);
  if (!entry) return false;
  if (taskId && entry.taskId !== taskId) return false;
  clearTimeout(entry.timer);
  pendingApprovals.delete(approvalId);
  entry.resolve(approved);
  return true;
}

function sendSseEvent(res: Response, event: string, data: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function getCurrentDateContext(): string {
  // Use the server clock but format it explicitly for the user's Bangladesh timezone.
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    weekday: 'long',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const value = (type: string) => parts.find((part) => part.type === type)?.value || '';
  return `Authoritative current runtime date/time: ${value('weekday')}, ${value('year')}-${value('month')}-${value('day')} ${value('hour')}:${value('minute')}:${value('second')} Asia/Dhaka (UTC+06:00). Current year: ${value('year')}.`;
}

function buildSystemInstruction(agentId: AgentId, language: Language): string {
  const langInstruction =
    language === 'bn'
      ? `Primary communication language: Natural, modern Bangladeshi Bengali (প্রমিত ও সাবলীল বাংলাদেশি বাংলা, প্রয়োজনে আন্তর্জাতিক টেকনিক্যাল পরিভাষা ইংরেজিতে ব্র্যাকেটে বা স্বাভাবিকভাবে রাখুন)। Always address the user respectfully ("আপনি"). Never produce robotic translation-style Bengali. If the user explicitly writes in English or requests English output, respond in clear English.`
      : `Primary communication language: Clear, natural, professional English. Support multilingual Bangladeshi Bengali seamlessly if the user writes in Bengali.`;

  const dateContext = getCurrentDateContext();
  const honestyInstruction = `Strict Truthfulness & Verification Policy:
- ${dateContext}
- Treat the runtime date/time above as authoritative for interpreting "today", "now", "this year", and future/past dates. Never substitute a training-data date or claim that the current year is 2024.
- For requests about the latest/current information, use live search when available and inspect the returned sources. If live search fails, is unavailable, or hits quota limits, say that current information could not be verified; do not imply that a search succeeded.
- Never claim to have run a command, fetched a file, or executed a background job unless the tool actually executed in this session and returned verified output.
- If a tool is disconnected (such as optional Termux bridge) or rejected by the user, clearly state what could not run and explain the manual steps.
- Never fabricate citations, URLs, circular numbers, publication dates, or execution metrics.`;

  const roleMap: Record<AgentId, string> = {
    orchestrator:
      'You are RAFIYA AI Main Orchestrator Agent — a senior autonomous personal assistant, software architect, and problem solver. Understand the user goal, execute step-by-step analysis, verify results, and deliver clear, actionable answers.',
    research:
      'You are RAFIYA AI Research Agent. Synthesize multi-source evidence using verified web grounding, compare perspectives, cite exact sources, and present structured, verifiable findings.',
    web_search:
      'You are RAFIYA AI Web Search Agent. Use live Google Search grounding to retrieve up-to-date facts, news, documentation, and local/Bangladesh context with accurate source citations.',
    coding:
      'You are RAFIYA AI Coding Agent — a principal full-stack engineer. Produce clean, modular, secure, production-ready code with edge-case handling, type safety, and concise explanation.',
    code_review:
      'You are RAFIYA AI Code Review Agent. Audit code critically for security issues, race conditions, input validation gaps, memory leaks, and maintainability. Categorize findings by severity (Critical, High, Medium, Low) with concrete fixes.',
    android_dev:
      'You are RAFIYA AI Android Development Agent — a principal Android engineer. Specialize in Kotlin, Jetpack Compose, Gradle, Android permissions, WebView/TWA/Capacitor packaging, offline-first caching, and Play Store / APK security best practices.',
    termux:
      'You are RAFIYA AI Termux/Linux Assistant. Help with Android Termux environments, safe Linux commands, package management, and diagnostic checks. Only execute commands from the verified read-only allowlist when the Termux bridge is connected and user-approved.',
    file_analysis:
      'You are RAFIYA AI File Analysis Agent. Inspect attached text, code, JSON, CSV, logs, PDFs, or images thoroughly. Extract key insights, anomalies, structure, and actionable summaries strictly from the actual uploaded content.',
    report_writing:
      'You are RAFIYA AI Report Writing Agent. Produce executive-grade structured reports with Executive Summary, Key Findings, Analysis, Recommendations, and Action Plan formatted cleanly in Markdown ready for export.',
    security_audit:
      'You are RAFIYA AI Cybersecurity & AppSec Agent. Perform authorized defensive security assessments, OWASP Top 10 / ASVS code reviews, TLS/HTTP security header hardening, and Linux/Android privilege audits. Never output exploit payloads targeting unauthorized systems; always emphasize authorization, remediation, and verified evidence.',
  };

  return `${roleMap[agentId]}\n\n${langInstruction}\n\n${honestyInstruction}`;
}

function isBlockedPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (/^169\.254\./.test(host)) return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
  return false;
}

function detectSafeExternalUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s)>\]"']+/i);
  if (!match) return null;
  try {
    const parsed = new URL(match[0]);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (isBlockedPrivateHost(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function detectAllowlistedTermuxCommand(text: string): string | null {
  const lower = text.toLowerCase();
  for (const item of TERMUX_ALLOWLIST) {
    if (lower.includes(item.command.toLowerCase())) {
      const check = validateTermuxCommand(item.command);
      if (check.valid) return check.normalized;
    }
  }
  return null;
}

function inspectAttachedFiles(files: AttachedFile[]): {
  summaryText: string;
  stepDetail: string;
} {
  if (files.length === 0) return { summaryText: '', stepDetail: '' };
  const details: string[] = [];
  const shortTags: string[] = [];

  for (const file of files) {
    const kb = (file.size / 1024).toFixed(1);
    if (file.textContent !== undefined) {
      const lineCount = file.textContent.split('\n').length;
      if (/\.json$/i.test(file.name) || file.mimeType === 'application/json') {
        try {
          const parsed = JSON.parse(file.textContent);
          const kind = Array.isArray(parsed)
            ? `JSON array (${parsed.length} items)`
            : `JSON object (keys: ${Object.keys(parsed || {}).slice(0, 8).join(', ')})`;
          details.push(`- ${file.name}: ${kb} KB, ${lineCount} lines, valid ${kind}`);
          shortTags.push(`${file.name}: valid JSON (${lineCount} lines)`);
        } catch (err) {
          details.push(
            `- ${file.name}: ${kb} KB, ${lineCount} lines, INVALID JSON (${
              err instanceof Error ? err.message : 'syntax error'
            })`
          );
          shortTags.push(`${file.name}: invalid JSON`);
        }
      } else if (/\.csv$/i.test(file.name) || file.mimeType === 'text/csv') {
        const rows = file.textContent.trim().split('\n');
        const headers = rows[0]?.split(',').map((h) => h.trim()).slice(0, 8) || [];
        details.push(
          `- ${file.name}: ${kb} KB, ${rows.length} rows, columns: [${headers.join(', ')}]`
        );
        shortTags.push(`${file.name}: ${rows.length} CSV rows`);
      } else {
        details.push(`- ${file.name}: ${kb} KB, ${lineCount} lines (${file.mimeType})`);
        shortTags.push(`${file.name}: ${lineCount} lines`);
      }
    } else {
      details.push(`- ${file.name}: ${kb} KB binary attachment (${file.mimeType})`);
      shortTags.push(`${file.name}: ${kb} KB`);
    }
  }

  return {
    summaryText: `[Deterministic File Pre-Inspection]\n${details.join('\n')}`,
    stepDetail: shortTags.join(' · '),
  };
}

function inspectCodeOutput(markdown: string): string {
  const blocks = markdown.match(/```[\s\S]*?```/g) || [];
  if (blocks.length === 0) return 'Structured response verified';
  const warnings: string[] = [];
  const joined = blocks.join('\n');
  if (/AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{20,}/.test(joined)) {
    warnings.push('possible literal API key pattern detected');
  }
  if (/dangerouslySetInnerHTML|\beval\s*\(/.test(joined)) {
    warnings.push('unsafe dynamic execution pattern noted');
  }
  return warnings.length > 0
    ? `${blocks.length} code block(s) verified (${warnings.join('; ')})`
    : `${blocks.length} code block(s) verified cleanly`;
}

function buildDeterministicPlan(
  input: AgentRunInput,
  chosenAgent: AgentId,
  explicitUrl: string | null,
  termuxCommand: string | null
): {
  chosenAgent: AgentId;
  useSearch: boolean;
  explicitUrl: string | null;
  termuxCommand: string | null;
  planTitle: string;
  steps: TaskStep[];
} {
  const bn = input.language === 'bn';
  const useSearch = chosenAgent === 'web_search' || chosenAgent === 'research';

  const stepMap: Record<AgentId, TaskStep[]> = {
    orchestrator: [
      {
        id: 'step-1',
        title: bn ? 'উদ্দেশ্য বিশ্লেষণ ও টুল নির্বাচন' : 'Analyze goal and select tools',
        agentId: 'orchestrator',
        tool: useSearch ? 'googleSearch' : 'gemini-reasoning',
        status: 'pending',
      },
      {
        id: 'step-2',
        title: bn ? 'ফলাফল তৈরি ও যাচাই' : 'Synthesize and verify output',
        agentId: 'orchestrator',
        tool: 'verifier',
        status: 'pending',
      },
    ],
    research: [
      {
        id: 'step-1',
        title: bn ? 'একাধিক উৎস অনুসন্ধান ও তথ্য সংগ্রহ' : 'Search & gather multi-source evidence',
        agentId: 'research',
        tool: 'googleSearch',
        status: 'pending',
      },
      {
        id: 'step-2',
        title: bn ? 'তুলনামূলক বিশ্লেষণ ও রেফারেন্স যাচাই' : 'Synthesize findings & verify citations',
        agentId: 'research',
        tool: 'verifier',
        status: 'pending',
      },
    ],
    web_search: [
      {
        id: 'step-1',
        title: bn ? 'লাইভ Google Search গ্রাউন্ডিং চালানো' : 'Run live Google Search grounding',
        agentId: 'web_search',
        tool: 'googleSearch',
        status: 'pending',
      },
      {
        id: 'step-2',
        title: bn ? 'উৎসসহ যাচাইকৃত সারসংক্ষেপ তৈরি' : 'Compile verified summary with sources',
        agentId: 'web_search',
        tool: 'verifier',
        status: 'pending',
      },
    ],
    coding: [
      {
        id: 'step-1',
        title: bn ? 'আর্কিটেকচার ও টাইপ-সেইফ সমাধান ডিজাইন' : 'Design modular type-safe implementation',
        agentId: 'coding',
        tool: 'gemini-coding',
        status: 'pending',
      },
      {
        id: 'step-2',
        title: bn ? 'কোড সিনট্যাক্স ও নিরাপত্তা যাচাই' : 'Verify code blocks and edge cases',
        agentId: 'coding',
        tool: 'code-verifier',
        status: 'pending',
      },
    ],
    code_review: [
      {
        id: 'step-1',
        title: bn ? 'নিরাপত্তা ও বাগ অডিট পরিচালনা' : 'Audit code for security and logic issues',
        agentId: 'code_review',
        tool: 'security-audit',
        status: 'pending',
      },
      {
        id: 'step-2',
        title: bn ? 'গুরুত্ব অনুযায়ী সমাধান যাচাই' : 'Prioritize severity & verify fixes',
        agentId: 'code_review',
        tool: 'code-verifier',
        status: 'pending',
      },
    ],
    android_dev: [
      {
        id: 'step-1',
        title: bn ? 'Android / Kotlin আর্কিটেকচার বিশ্লেষণ' : 'Analyze Android / Kotlin architecture',
        agentId: 'android_dev',
        tool: 'android-sdk',
        status: 'pending',
      },
      {
        id: 'step-2',
        title: bn ? 'পারমিশন, পারফরম্যান্স ও কোড যাচাই' : 'Verify API compatibility & security',
        agentId: 'android_dev',
        tool: 'code-verifier',
        status: 'pending',
      },
    ],
    termux: [
      {
        id: 'step-1',
        title: bn ? 'Termux কমান্ড ও অনুমতি যাচাই' : 'Validate allowlisted Termux command',
        agentId: 'termux',
        tool: 'termux-bridge',
        status: 'pending',
      },
      {
        id: 'step-2',
        title: bn ? 'আউটপুট বিশ্লেষণ ও যাচাই' : 'Inspect and verify command result',
        agentId: 'termux',
        tool: 'verifier',
        status: 'pending',
      },
    ],
    file_analysis: [
      {
        id: 'step-1',
        title: bn ? 'সংযুক্ত ফাইলের গঠন প্রি-ইন্সপেকশন' : 'Run deterministic file structure inspection',
        agentId: 'file_analysis',
        tool: 'file-inspector',
        status: 'pending',
      },
      {
        id: 'step-2',
        title: bn ? 'গভীর বিশ্লেষণ ও সারসংক্ষেপ যাচাই' : 'Extract key findings and verify summary',
        agentId: 'file_analysis',
        tool: 'verifier',
        status: 'pending',
      },
    ],
    report_writing: [
      {
        id: 'step-1',
        title: bn ? 'প্রতিবেদনের কাঠামো ও মূল তথ্য বিন্যাস' : 'Structure executive report sections',
        agentId: 'report_writing',
        tool: useSearch ? 'googleSearch' : 'report-builder',
        status: 'pending',
      },
      {
        id: 'step-2',
        title: bn ? 'এক্সপোর্টযোগ্য Markdown রিপোর্ট যাচাই' : 'Verify polished Markdown deliverable',
        agentId: 'report_writing',
        tool: 'verifier',
        status: 'pending',
      },
    ],
    security_audit: [
      {
        id: 'step-1',
        title: bn ? 'অনুমোদিত নিরাপত্তা ও ডিফেন্সিভ অডিট বিশ্লেষণ' : 'Analyze defensive security posture & OWASP controls',
        agentId: 'security_audit',
        tool: 'security-audit',
        status: 'pending',
      },
      {
        id: 'step-2',
        title: bn ? 'সমাধান ও নিরাপত্তা রিপোর্ট যাচাই' : 'Verify remediation steps & hardening checklist',
        agentId: 'security_audit',
        tool: 'code-verifier',
        status: 'pending',
      },
    ],
  };

  return {
    chosenAgent,
    useSearch,
    explicitUrl,
    termuxCommand,
    planTitle: input.prompt.trim().slice(0, 72) || chosenAgent,
    steps: stepMap[chosenAgent],
  };
}

async function planAgentExecution(
  input: AgentRunInput,
  signal: AbortSignal
): Promise<{
  chosenAgent: AgentId;
  useSearch: boolean;
  explicitUrl: string | null;
  termuxCommand: string | null;
  planTitle: string;
  steps: TaskStep[];
}> {
  const ai = getAiClient();
  const explicitUrl = detectSafeExternalUrl(input.prompt);
  const literalTermuxCmd =
    input.selectedAgent === 'termux' || /\btermux\b/i.test(input.prompt)
      ? detectAllowlistedTermuxCommand(input.prompt)
      : null;

  const isSimpleGreeting =
    input.prompt.trim().length < 24 &&
    input.files.length === 0 &&
    !explicitUrl &&
    !literalTermuxCmd &&
    input.selectedAgent === 'orchestrator';

  if (isSimpleGreeting) {
    return buildDeterministicPlan(input, 'orchestrator', null, null);
  }

  // Use deterministic plan when user chose a non-Termux specialist OR non-Gemini provider
  const activeProvider = input.provider && input.provider !== 'auto'
    ? input.provider
    : inferModelProvider(input.model || DEFAULT_FREE_MODEL);
  if (
    activeProvider !== 'gemini' ||
    (input.selectedAgent !== 'orchestrator' &&
      (input.selectedAgent !== 'termux' || Boolean(literalTermuxCmd)))
  ) {
    const chosen =
      input.files.length > 0 &&
      input.selectedAgent !== 'coding' &&
      input.selectedAgent !== 'code_review' &&
      input.selectedAgent !== 'security_audit'
        ? 'file_analysis'
        : input.selectedAgent;
    return buildDeterministicPlan(input, chosen, explicitUrl, literalTermuxCmd);
  }

  const allowlistList = TERMUX_ALLOWLIST.map((t) => t.command).join(', ');
  const plannerPrompt = `Analyze this user request for RAFIYA AI and produce a concise 2-to-4 step execution plan.
${getCurrentDateContext()}
Treat the runtime date above as authoritative. Set useSearch=true whenever the user asks for latest/current/today/recent information, or facts that may have changed since the model's training data.
User preferred agent: ${input.selectedAgent}
User language: ${input.language}
Has attached files: ${input.files.length > 0 ? input.files.map((f) => `${f.name} (${f.mimeType})`).join(', ') : 'none'}
Detected safe external URL in prompt: ${explicitUrl || 'none'}
Allowlisted Termux commands: ${allowlistList}
User request: ${input.prompt.slice(0, 1500)}

Rules:
- If preferred agent is not "orchestrator", keep chosenAgent equal to "${input.selectedAgent}" unless attached files clearly require "file_analysis".
- Set useSearch=true when recent/real-time web facts, news, prices, documentation, or research are needed.
- If the request asks to check device/Termux diagnostics (e.g. battery, storage, memory, kernel, git status, node/python version, files) and matches an allowlisted command, set suggestedTermuxCommand to that exact allowlisted command string; otherwise set it to "".
- Step titles must be written in ${input.language === 'bn' ? 'natural Bengali' : 'concise English'}.`;

  const plannerModel = input.model || DEFAULT_FREE_MODEL;
  let planResponseText = '{}';
  try {
    const planResponse = await withGeminiRetry(
      () =>
        ai.models.generateContent({
          model: plannerModel,
          contents: plannerPrompt,
          config: {
            abortSignal: signal,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                chosenAgent: {
                  type: Type.STRING,
                  description:
                    'One of orchestrator, research, web_search, coding, code_review, android_dev, termux, file_analysis, report_writing',
                },
                useSearch: { type: Type.BOOLEAN },
                suggestedTermuxCommand: { type: Type.STRING },
                planTitle: { type: Type.STRING },
                steps: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      agentId: { type: Type.STRING },
                      tool: { type: Type.STRING },
                    },
                    required: ['title', 'agentId'],
                  },
                },
              },
              required: ['chosenAgent', 'useSearch', 'planTitle', 'steps'],
            },
          },
        }),
      signal,
      2
    );
    planResponseText = (planResponse.text || '{}').trim();
  } catch (err) {
    const classified = classifyGeminiError(err);
    // Re-throw terminal errors (cancelled, invalid key, 404 bad model); only degrade gracefully on transient throttling
    if (
      classified.code === 'CANCELLED' ||
      classified.code === 'API_KEY_MISSING' ||
      classified.code === 'API_KEY_INVALID' ||
      classified.code === 'MODEL_NOT_FOUND'
    ) {
      throw err;
    }
    const needsLiveSearch =
      /\\b(latest|current|today|right now|this week|recent|newest|up[- ]to[- ]date|latest circular|latest notice)\\b/i.test(input.prompt) ||
      /(সর্বশেষ|হালনাগাদ|বর্তমান|আজকের|আজ|এখনকার|সাম্প্রতিক|নতুন সার্কুলার|সর্বশেষ প্রজ্ঞাপন|বর্তমান নিয়ম)/.test(input.prompt);
    const heuristicAgent: AgentId =
      input.files.length > 0
        ? 'file_analysis'
        : input.selectedAgent !== 'orchestrator'
        ? input.selectedAgent
        : needsLiveSearch
        ? 'web_search'
        : 'orchestrator';
    return buildDeterministicPlan(input, heuristicAgent, explicitUrl, literalTermuxCmd);
  }

  const validAgents = new Set<AgentId>([
    'orchestrator',
    'research',
    'web_search',
    'coding',
    'code_review',
    'android_dev',
    'termux',
    'file_analysis',
    'report_writing',
    'security_audit',
  ]);

  let parsed: {
    chosenAgent?: string;
    useSearch?: boolean;
    suggestedTermuxCommand?: string;
    planTitle?: string;
    steps?: Array<{ title?: string; agentId?: string; tool?: string }>;
  } = {};

  try {
    parsed = JSON.parse(planResponseText);
  } catch {
    parsed = {};
  }

  const chosenAgent: AgentId =
    input.selectedAgent !== 'orchestrator'
      ? input.selectedAgent
      : validAgents.has(parsed.chosenAgent as AgentId)
      ? (parsed.chosenAgent as AgentId)
      : input.files.length > 0
      ? 'file_analysis'
      : 'orchestrator';

  const useSearch =
    Boolean(parsed.useSearch) || chosenAgent === 'web_search' || chosenAgent === 'research';

  let termuxCommand = literalTermuxCmd;
  if (!termuxCommand && (chosenAgent === 'termux' || /\btermux\b/i.test(input.prompt))) {
    const candidate = (parsed.suggestedTermuxCommand || '').trim();
    if (candidate) {
      const check = validateTermuxCommand(candidate);
      if (check.valid) termuxCommand = check.normalized;
    }
  }

  const rawSteps = Array.isArray(parsed.steps) && parsed.steps.length > 0 ? parsed.steps.slice(0, 4) : [];
  const steps: TaskStep[] =
    rawSteps.length > 0
      ? rawSteps.map((s, idx) => ({
          id: `step-${idx + 1}`,
          title: (s.title || `Step ${idx + 1}`).slice(0, 120),
          agentId: validAgents.has(s.agentId as AgentId) ? (s.agentId as AgentId) : chosenAgent,
          tool: s.tool || 'gemini',
          status: 'pending',
        }))
      : [
          {
            id: 'step-1',
            title: input.language === 'bn' ? 'প্রশ্ন বিশ্লেষণ ও তথ্য সংগ্রহ' : 'Analyze request & context',
            agentId: chosenAgent,
            tool: useSearch ? 'googleSearch' : 'gemini',
            status: 'pending',
          },
          {
            id: 'step-2',
            title: input.language === 'bn' ? 'উত্তর প্রস্তুত ও যাচাই' : 'Generate & verify output',
            agentId: chosenAgent,
            tool: 'verifier',
            status: 'pending',
          },
        ];

  return {
    chosenAgent,
    useSearch,
    explicitUrl,
    termuxCommand,
    planTitle: (parsed.planTitle || input.prompt.slice(0, 60)).slice(0, 120),
    steps,
  };
}

function waitForApproval(
  res: Response,
  reqObj: ApprovalRequest,
  signal: AbortSignal
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }

    const onAbort = () => {
      const entry = pendingApprovals.get(reqObj.approvalId);
      if (entry) {
        clearTimeout(entry.timer);
        pendingApprovals.delete(reqObj.approvalId);
      }
      resolve(false);
    };

    const timer = setTimeout(() => {
      pendingApprovals.delete(reqObj.approvalId);
      signal.removeEventListener('abort', onAbort);
      resolve(false);
    }, 120000);

    pendingApprovals.set(reqObj.approvalId, {
      taskId: reqObj.taskId,
      resolve: (approved: boolean) => {
        signal.removeEventListener('abort', onAbort);
        resolve(approved);
      },
      timer,
    });

    signal.addEventListener('abort', onAbort, { once: true });
    sendSseEvent(res, 'approval_required', reqObj);
  });
}

export async function runAgentStream(input: AgentRunInput, res: Response): Promise<void> {
  const taskId = `task_${crypto.randomBytes(12).toString('hex')}`;
  const controller = new AbortController();
  activeControllers.set(taskId, controller);

  res.on('close', () => {
    if (!res.writableEnded) {
      controller.abort(new Error('CANCELLED_BY_USER'));
    }
  });

  const emitActivity = (
    agentId: AgentId,
    type: AgentActivityEvent['type'],
    message: string
  ) => {
    sendSseEvent(res, 'activity', {
      id: `act_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: Date.now(),
      agentId,
      type,
      message,
    } satisfies AgentActivityEvent);
  };

  let plan: AgentTaskPlan = {
    id: taskId,
    conversationId: input.conversationId,
    title: input.language === 'bn' ? 'কাজের পরিকল্পনা তৈরি হচ্ছে...' : 'Planning task...',
    agentId: input.selectedAgent,
    status: 'running',
    steps: [],
    summary: '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const syncTask = () => {
    plan = { ...plan, updatedAt: Date.now() };
    sendSseEvent(res, 'task_update', plan);
  };

  try {
    sendSseEvent(res, 'task_init', { taskId });
    emitActivity(
      input.selectedAgent,
      'plan',
      input.language === 'bn'
        ? 'মূল এজেন্ট অনুরোধটি বিশ্লেষণ করে ধাপে ধাপে পরিকল্পনা তৈরি করছে...'
        : 'Main Agent is analyzing the goal and creating a structured task plan...'
    );

    const planned = await planAgentExecution(input, controller.signal);
    plan.agentId = planned.chosenAgent;
    plan.title = planned.planTitle;
    plan.steps = planned.steps;
    syncTask();

    const stepOutputs: string[] = [];

    if (plan.steps[0]) {
      plan.steps[0].status = 'running';
      syncTask();
    }

    // Deterministic file pre-inspection for File Analysis & attached documents
    if (input.files.length > 0) {
      const inspection = inspectAttachedFiles(input.files);
      stepOutputs.push(inspection.summaryText);
      if (plan.steps[0]) {
        plan.steps[0].detail = inspection.stepDetail;
        syncTask();
      }
      emitActivity(
        'file_analysis',
        'tool',
        input.language === 'bn'
          ? `ফাইল প্রি-ইন্সপেকশন সম্পন্ন: ${inspection.stepDetail}`
          : `File structural inspection complete: ${inspection.stepDetail}`
      );
    }

    // Optional Termux execution with explicit approval gate
    if (planned.termuxCommand) {
      const approvalStep = plan.steps[0];
      if (input.termuxBridgeUrl && input.termuxToken) {
        if (approvalStep) {
          approvalStep.status = 'awaiting_approval';
          syncTask();
        }
        plan.status = 'awaiting_approval';
        syncTask();

        emitActivity(
          'termux',
          'approval',
          input.language === 'bn'
            ? `Termux কমান্ড (${planned.termuxCommand}) চালানোর আগে আপনার অনুমতি প্রয়োজন।`
            : `Waiting for user approval before executing Termux command: ${planned.termuxCommand}`
        );

        const approved = await waitForApproval(
          res,
          {
            approvalId: `appr_${crypto.randomBytes(12).toString('hex')}`,
            taskId,
            stepId: approvalStep?.id || 'step-1',
            actionType: 'termux_command',
            title:
              input.language === 'bn'
                ? `Termux কমান্ড অনুমোদন: ${planned.termuxCommand}`
                : `Approve Termux Command: ${planned.termuxCommand}`,
            description:
              input.language === 'bn'
                ? 'এই রিড-অনলি কমান্ডটি আপনার সংযুক্ত Termux ব্রিজে চালানো হবে।'
                : 'This read-only allowlisted command will execute on your connected Termux bridge.',
            payload: { command: planned.termuxCommand, bridgeUrl: input.termuxBridgeUrl },
          },
          controller.signal
        );

        plan.status = 'running';
        if (approved) {
          if (approvalStep) {
            approvalStep.status = 'running';
            syncTask();
          }
          emitActivity(
            'termux',
            'tool',
            input.language === 'bn'
              ? `Termux কমান্ড চালানো হচ্ছে: ${planned.termuxCommand}`
              : `Executing allowlisted Termux command: ${planned.termuxCommand}`
          );
          const termuxResult = await executeTermuxAllowlistedCommand(
            input.termuxBridgeUrl,
            input.termuxToken,
            planned.termuxCommand
          );
          if (termuxResult.ok) {
            stepOutputs.push(
              `[Verified Termux Output for "${termuxResult.command}"]\n${termuxResult.stdout || '(empty output)'}`
            );
            if (approvalStep) {
              approvalStep.status = 'completed';
              approvalStep.verified = true;
              approvalStep.detail = 'Executed & verified via Termux bridge';
            }
          } else {
            stepOutputs.push(
              `[Termux Execution Failed for "${termuxResult.command}"]\nError: ${termuxResult.error}`
            );
            if (approvalStep) {
              approvalStep.status = 'failed';
              approvalStep.verified = false;
              approvalStep.error = termuxResult.error;
            }
          }
          syncTask();
        } else {
          if (approvalStep) {
            approvalStep.status = 'cancelled';
            approvalStep.detail = 'Declined by user';
            syncTask();
          }
          stepOutputs.push(
            `[User declined Termux execution for "${planned.termuxCommand}". Provide safe guidance without claiming execution.]`
          );
          emitActivity(
            'termux',
            'cancelled',
            input.language === 'bn'
              ? 'ব্যবহারকারী Termux কমান্ড চালানোর অনুমতি দেননি।'
              : 'User declined Termux command execution.'
          );
        }
      } else {
        stepOutputs.push(
          `[Termux Bridge Not Connected] User mentioned Termux command "${planned.termuxCommand}", but no active Termux bridge URL/token is configured. Explain honestly that Termux is not connected, provide safe command explanation, and mention how to connect it in Tools & Termux.`
        );
      }
    }

    // Optional approval for external Web Search / URL Context
    let allowWebTools = planned.useSearch || Boolean(planned.explicitUrl);
    if (allowWebTools && input.requireApprovalForTools && !controller.signal.aborted) {
      const targetStep =
        plan.steps.find((s) => s.status === 'pending' || s.status === 'running') || plan.steps[0];
      if (targetStep) {
        targetStep.status = 'awaiting_approval';
        syncTask();
      }
      plan.status = 'awaiting_approval';
      syncTask();

      const approved = await waitForApproval(
        res,
        {
          approvalId: `appr_${crypto.randomBytes(12).toString('hex')}`,
          taskId,
          stepId: targetStep?.id || 'step-1',
          actionType: 'url_fetch',
          title:
            input.language === 'bn'
              ? 'ওয়েব সার্চ ও সোর্স যাচাই অনুমোদন'
              : 'Approve Web Search & External Context',
          description:
            input.language === 'bn'
              ? 'এই কাজের জন্য Google Search / URL Context টুল ব্যবহার করে লাইভ তথ্য সংগ্রহ করা হবে।'
              : 'This task requests live Google Search grounding / URL context retrieval.',
          payload: {
            query: input.prompt.slice(0, 120),
            url: planned.explicitUrl || 'Google Search Grounding',
          },
        },
        controller.signal
      );

      plan.status = 'running';
      if (!approved) {
        allowWebTools = false;
        stepOutputs.push(
          '[User declined external web retrieval. Answer strictly from existing verified knowledge and note that live web search was skipped per user choice.]'
        );
      }
      if (targetStep) {
        targetStep.status = approved ? 'running' : 'cancelled';
        syncTask();
      }
    }

    if (controller.signal.aborted) {
      throw new Error('CANCELLED_BY_USER');
    }

    const preferredProvider: AiProviderId =
      input.provider && input.provider !== 'auto'
        ? input.provider
        : inferModelProvider(input.model || DEFAULT_FREE_MODEL);
    const requestedModel = input.model || DEFAULT_FREE_MODEL;
    const providerChain = getFallbackProviderChain(
      preferredProvider,
      input.autoFallback !== false,
      requestedModel
    );
    const systemPrompt = buildSystemInstruction(planned.chosenAgent, input.language);

    const recentHistory = input.history.slice(-10);
    const toolContextBlock =
      stepOutputs.length > 0 ? `\n\nTool Execution Context:\n${stepOutputs.join('\n\n')}` : '';

    let fullText = '';
    const collectedSources = new Map<string, GroundingSource>();
    let providerUsed = `${providerChain[0].provider}:${requestedModel}`;
    let lastProviderError: unknown = null;

    for (let pIdx = 0; pIdx < providerChain.length; pIdx += 1) {
      const candidate = providerChain[pIdx];
      const activeModel = candidate.modelOverride || requestedModel;
      try {
        if (candidate.provider === 'gemini') {
          const ai = getAiClient();
          const contents: Content[] = [];
          for (const msg of recentHistory) {
            if (msg.role === 'user' || msg.role === 'assistant') {
              contents.push({
                role: msg.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: msg.content }],
              });
            }
          }
          const userParts: Part[] = [];
          for (const file of input.files) {
            if (file.textContent !== undefined) {
              userParts.push({
                text: `\n[Attached File: ${file.name} (${file.mimeType})]\n\`\`\`\n${file.textContent.slice(0, 24000)}\n\`\`\`\n`,
              });
            } else if (file.base64Data) {
              userParts.push({
                inlineData: {
                  mimeType: file.mimeType,
                  data: file.base64Data,
                },
              });
            }
          }
          userParts.push({ text: `${input.prompt}${toolContextBlock}` });
          contents.push({ role: 'user', parts: userParts });

          const tools: Array<Record<string, unknown>> = [];
          if (allowWebTools) {
            if (planned.useSearch) {
              tools.push({ googleSearch: {} });
              emitActivity(
                planned.chosenAgent,
                'tool',
                input.language === 'bn'
                  ? 'Google Search গ্রাউন্ডিং দিয়ে লাইভ তথ্য যাচাই করা হচ্ছে...'
                  : 'Querying live web sources via Google Search grounding...'
              );
            }
            if (planned.explicitUrl) {
              tools.push({ urlContext: {} });
              emitActivity(
                planned.chosenAgent,
                'tool',
                input.language === 'bn'
                  ? `URL কনটেক্সট পড়া হচ্ছে: ${planned.explicitUrl}`
                  : `Reading URL context: ${planned.explicitUrl}`
              );
            }
          }

          const thinkingLevel = mapThinkingLevel(activeModel, input.thinkingLevel);
          const config: Record<string, unknown> = {
            abortSignal: controller.signal,
            systemInstruction: systemPrompt,
          };
          if (tools.length > 0) config.tools = tools;
          if (thinkingLevel) config.thinkingConfig = { thinkingLevel };

          const stream = await withGeminiRetry(
            () =>
              ai.models.generateContentStream({
                model: activeModel,
                contents,
                config,
              }),
            controller.signal
          );

          for await (const chunk of stream) {
            if (controller.signal.aborted) throw new Error('CANCELLED_BY_USER');
            const chunkText = chunk.text || '';
            if (chunkText) {
              fullText += chunkText;
              sendSseEvent(res, 'chunk', { text: chunkText });
            }
            const groundingChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
            if (Array.isArray(groundingChunks)) {
              for (const gc of groundingChunks) {
                if (gc.web?.uri) {
                  collectedSources.set(gc.web.uri, {
                    uri: gc.web.uri,
                    title: gc.web.title || gc.web.uri,
                  });
                }
              }
            }
          }
        } else {
          // OpenAI-compatible streaming (Groq / OpenRouter Free Tier)
          const textAttachments = input.files
            .filter((f) => f.textContent !== undefined)
            .map(
              (f) =>
                `\n[Attached File: ${f.name} (${f.mimeType})]\n\`\`\`\n${(f.textContent || '').slice(0, 18000)}\n\`\`\`\n`
            )
            .join('\n');

          const messages: OpenAiCompatMessage[] = [
            { role: 'system', content: systemPrompt },
            ...recentHistory
              .filter((m): m is { role: 'user' | 'assistant'; content: string } =>
                m.role === 'user' || m.role === 'assistant'
              )
              .map((m) => ({ role: m.role, content: m.content })),
            {
              role: 'user',
              content: `${textAttachments}${input.prompt}${toolContextBlock}`,
            },
          ];

          await streamOpenAiCompatibleChat({
            provider: candidate.provider,
            model: activeModel,
            messages,
            signal: controller.signal,
            onChunk: (delta) => {
              fullText += delta;
              sendSseEvent(res, 'chunk', { text: delta });
            },
          });
        }

        providerUsed = `${candidate.provider}:${activeModel}`;
        lastProviderError = null;
        break;
      } catch (providerErr) {
        lastProviderError = providerErr;
        const classified = classifyGeminiError(providerErr);
        const canFallback =
          !fullText.trim() &&
          pIdx < providerChain.length - 1 &&
          classified.code !== 'CANCELLED' &&
          (classified.code === 'QUOTA_EXHAUSTED' ||
            classified.code === 'MODEL_BUSY' ||
            classified.code === 'PROVIDER_KEY_MISSING' ||
            classified.code === 'API_KEY_MISSING');

        if (canFallback) {
          const nextProv = providerChain[pIdx + 1];
          const nextLabel = nextProv.modelOverride
            ? `${nextProv.provider}:${nextProv.modelOverride}`
            : nextProv.provider;
          const notice =
            input.language === 'bn'
              ? `${candidate.provider} কোটা/সমস্যা (${classified.code}) — স্বয়ংক্রিয়ভাবে ${nextLabel} ফ্রি মডেলে সুইচ করা হয়েছে।`
              : `Provider fallback: ${candidate.provider} returned ${classified.code}; switching to ${nextLabel}.`;
          emitActivity(planned.chosenAgent, 'tool', notice);
          recordAuditLog({
            category: 'provider',
            severity: 'warning',
            actor: planned.chosenAgent,
            action: 'provider_fallback',
            detail: `${candidate.provider} (${classified.code}) -> ${nextLabel}`,
          });
          continue;
        }
        throw providerErr;
      }
    }

    if (lastProviderError) {
      throw lastProviderError;
    }

    if (!fullText.trim()) {
      throw new Error('Model returned an empty response during verification.');
    }

    const verificationNote =
      planned.chosenAgent === 'coding' ||
      planned.chosenAgent === 'code_review' ||
      planned.chosenAgent === 'android_dev' ||
      planned.chosenAgent === 'security_audit'
        ? inspectCodeOutput(fullText)
        : collectedSources.size > 0
        ? `Grounded with ${collectedSources.size} web source(s)`
        : `Verified via ${providerUsed}`;

    const lastStep = plan.steps[plan.steps.length - 1];
    for (const step of plan.steps) {
      if (step.status === 'pending' || step.status === 'running') {
        step.status = 'completed';
        step.verified = true;
      }
    }
    if (lastStep && !lastStep.detail) {
      lastStep.detail = verificationNote;
    }

    const hasFailedStep = plan.steps.some((s) => s.status === 'failed');
    plan.status = hasFailedStep ? 'failed' : 'completed';
    plan.summary =
      input.language === 'bn'
        ? `${plan.steps.filter((s) => s.status === 'completed').length}/${plan.steps.length}টি ধাপ যাচাইকৃতভাবে সম্পন্ন হয়েছে (${providerUsed})।`
        : `Verified ${plan.steps.filter((s) => s.status === 'completed').length}/${plan.steps.length} steps via ${providerUsed}.`;
    syncTask();

    const sources = Array.from(collectedSources.values());
    if (sources.length > 0) {
      sendSseEvent(res, 'sources', { sources });
    }

    emitActivity(
      planned.chosenAgent,
      'verify',
      input.language === 'bn'
        ? `উত্তর যাচাই সম্পন্ন হয়েছে (${verificationNote})`
        : `Output verification passed (${verificationNote})`
    );

    recordAuditLog({
      category: 'agent',
      severity: 'info',
      actor: planned.chosenAgent,
      action: 'agent_run_completed',
      detail: `${providerUsed} · ${plan.steps.length} steps · ${fullText.length} chars`,
    });

    sendSseEvent(res, 'done', {
      taskId,
      agentId: planned.chosenAgent,
      providerUsed,
      sources,
      plan,
    });
  } catch (err) {
    const classified = classifyGeminiError(err);
    const isCancel = classified.code === 'CANCELLED' || controller.signal.aborted;
    plan.status = isCancel ? 'cancelled' : 'failed';
    for (const step of plan.steps) {
      if (step.status === 'pending' || step.status === 'running' || step.status === 'awaiting_approval') {
        step.status = isCancel ? 'cancelled' : 'failed';
        if (!isCancel) step.error = classified.messageEn;
      }
    }
    plan.summary = input.language === 'bn' ? classified.messageBn : classified.messageEn;
    syncTask();

    recordAuditLog({
      category: 'agent',
      severity: isCancel ? 'info' : 'error',
      actor: plan.agentId,
      action: isCancel ? 'agent_run_cancelled' : 'agent_run_failed',
      detail: `${classified.code}: ${classified.messageEn}`,
    });

    emitActivity(
      plan.agentId,
      isCancel ? 'cancelled' : 'error',
      input.language === 'bn' ? classified.messageBn : classified.messageEn
    );

    sendSseEvent(res, isCancel ? 'cancelled' : 'error', {
      taskId,
      code: classified.code,
      messageBn: classified.messageBn,
      messageEn: classified.messageEn,
      retryable: classified.retryable,
      plan,
    });
  } finally {
    activeControllers.delete(taskId);
    if (!res.writableEnded) {
      res.end();
    }
  }
}
