import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  AVAILABLE_MODELS,
  classifyGeminiError,
  getAiClient,
  getTtsAiClient,
  isGeminiConfigured,
} from './server/geminiClient.ts';
import {
  checkTermuxBridgeStatus,
  executeTermuxAllowlistedCommand,
  getTermuxCompanionScript,
  TERMUX_ALLOWLIST,
  validateTermuxBridgeUrl,
  validateTermuxCommand,
} from './server/termuxBridge.ts';
import {
  cancelAgentTask,
  resolveApproval,
  runAgentStream,
} from './server/agentEngine.ts';
import { getProviderStatusList } from './server/aiProviders.ts';
import { clearAuditLogs, getAuditLogs, recordAuditLog } from './server/auditLog.ts';
import {
  auditSourceCode,
  runAuthorizedSecurityRecon,
  validateAuthorizedTarget,
} from './server/securityScanner.ts';
import type { AgentId, AiProviderId, AttachedFile, Language } from './src/types/agent.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const VALID_AGENTS = new Set<AgentId>([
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

const ALLOWED_BINARY_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/mpeg',
]);

// Sliding-window in-memory rate limiter for API protection
const rateLimitBuckets = new Map<string, number[]>();

function apiRateLimit(maxPerMinute: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const windowStart = now - 60_000;
    const timestamps = (rateLimitBuckets.get(key) || []).filter((t) => t > windowStart);
    if (timestamps.length >= maxPerMinute) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: 'Too many requests in one minute. Please wait briefly and retry.',
        errorBn: 'এক মিনিটে অতিরিক্ত অনুরোধ পাঠানো হয়েছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।',
      });
      return;
    }
    timestamps.push(now);
    rateLimitBuckets.set(key, timestamps);
    if (rateLimitBuckets.size > 500) {
      rateLimitBuckets.clear();
    }
    next();
  };
}

function sanitizeAttachedFiles(rawFiles: unknown): AttachedFile[] {
  if (!Array.isArray(rawFiles)) return [];
  const valid: AttachedFile[] = [];
  for (const item of rawFiles.slice(0, 4)) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Partial<AttachedFile>;
    if (typeof f.name !== 'string' || typeof f.mimeType !== 'string') continue;
    const cleanName = f.name.replace(/[^\w.\- ()]/g, '_').slice(0, 120);
    const mime = f.mimeType.split(';')[0].trim().toLowerCase();
    const size = typeof f.size === 'number' && f.size >= 0 ? f.size : 0;
    if (size > 4.5 * 1024 * 1024) continue;

    if (typeof f.textContent === 'string' && f.textContent.length <= 200_000) {
      valid.push({
        name: cleanName,
        mimeType: mime.startsWith('text/') || mime === 'application/json' ? mime : 'text/plain',
        size,
        textContent: f.textContent,
      });
    } else if (
      typeof f.base64Data === 'string' &&
      f.base64Data.length <= 6_200_000 &&
      ALLOWED_BINARY_MIMES.has(mime)
    ) {
      valid.push({
        name: cleanName,
        mimeType: mime,
        size,
        base64Data: f.base64Data,
      });
    }
  }
  return valid;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  // Baseline security headers (iframe-compatible for AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self)');
    next();
  });

  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    const providers = getProviderStatusList();
    res.json({
      ok: true,
      service: 'RAFIYA AI',
      geminiConfigured: isGeminiConfigured(),
      providers,
      models: AVAILABLE_MODELS,
      termuxAllowlistCount: TERMUX_ALLOWLIST.length,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/providers', (_req, res) => {
    res.json({ providers: getProviderStatusList() });
  });

  app.get('/api/audit-logs', (_req, res) => {
    res.json({ logs: getAuditLogs(80) });
  });

  app.post('/api/audit-logs/clear', apiRateLimit(10), (_req, res) => {
    clearAuditLogs();
    res.json({ ok: true });
  });

  app.post('/api/security/recon', apiRateLimit(12), async (req, res) => {
    const target = typeof req.body?.target === 'string' ? req.body.target : '';
    const scopeNote = typeof req.body?.scopeNote === 'string' ? req.body.scopeNote.trim() : '';
    const authorizationConfirmed = Boolean(req.body?.authorizationConfirmed);
    const includePorts = req.body?.includePorts !== false;

    if (!scopeNote || scopeNote.length < 4) {
      res.status(400).json({
        ok: false,
        error: 'Authorization scope justification (e.g. "Own domain audit") is required.',
      });
      return;
    }

    const validation = await validateAuthorizedTarget(target, authorizationConfirmed);
    if (!validation.ok || !validation.hostname || !validation.resolvedIps) {
      recordAuditLog({
        category: 'security',
        severity: 'warning',
        actor: 'security_audit',
        action: 'recon_blocked',
        detail: `${target.slice(0, 80)}: ${validation.reason || 'Validation failed'}`,
      });
      res.status(400).json({ ok: false, error: validation.reason });
      return;
    }

    try {
      const result = await runAuthorizedSecurityRecon({
        hostname: validation.hostname,
        resolvedIps: validation.resolvedIps,
        scopeNote,
        includePorts,
      });
      recordAuditLog({
        category: 'security',
        severity: 'info',
        actor: 'security_audit',
        action: 'recon_completed',
        detail: `${validation.hostname} (${validation.resolvedIps[0]}) · ${result.findings.length} finding(s) · Scope: ${scopeNote.slice(0, 80)}`,
      });
      res.json({ ok: true, result });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Security reconnaissance failed.',
      });
    }
  });

  app.post('/api/security/code-audit', apiRateLimit(25), (req, res) => {
    const filename = typeof req.body?.filename === 'string' ? req.body.filename.trim() : 'snippet.ts';
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (!code.trim() || code.length > 200_000) {
      res.status(400).json({
        ok: false,
        error: 'Non-empty source code up to 200 KB is required for security auditing.',
      });
      return;
    }
    const result = auditSourceCode(filename, code);
    recordAuditLog({
      category: 'security',
      severity: result.summary.critical > 0 ? 'warning' : 'info',
      actor: 'security_audit',
      action: 'code_audit_completed',
      detail: `${result.filename} (${result.lineCount} lines) · C:${result.summary.critical} H:${result.summary.high} M:${result.summary.medium}`,
    });
    res.json({ ok: true, result });
  });

  app.post('/api/agent/stream', apiRateLimit(25), async (req, res) => {
    const body = req.body || {};
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > 24000) {
      res.status(400).json({
        error: 'Prompt must be a non-empty string up to 24,000 characters.',
      });
      return;
    }

    const conversationId =
      typeof body.conversationId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(body.conversationId)
        ? body.conversationId
        : 'default';

    const selectedAgent: AgentId = VALID_AGENTS.has(body.selectedAgent)
      ? body.selectedAgent
      : 'orchestrator';

    const language: Language = body.language === 'en' ? 'en' : 'bn';
    const rawProvider = typeof body.provider === 'string' ? body.provider : 'auto';
    const provider: AiProviderId = ['auto', 'gemini', 'groq', 'openrouter'].includes(rawProvider)
      ? (rawProvider as AiProviderId)
      : 'auto';
    const autoFallback = body.autoFallback !== false;

    const rawModel = typeof body.model === 'string' ? body.model.trim() : '';
    const model =
      /^[a-zA-Z0-9._:/-]{3,100}$/.test(rawModel) ? rawModel : 'gemini-4-hydrogen';

    const thinkingLevel =
      typeof body.thinkingLevel === 'string' ? body.thinkingLevel.toUpperCase() : 'MEDIUM';

    const history = Array.isArray(body.history)
      ? body.history
          .filter(
            (m: unknown): m is { role: 'user' | 'assistant' | 'system'; content: string } =>
              Boolean(m) &&
              typeof (m as { content?: unknown }).content === 'string' &&
              ['user', 'assistant', 'system'].includes((m as { role?: string }).role || '')
          )
          .slice(-12)
      : [];

    const files = sanitizeAttachedFiles(body.files);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    await runAgentStream(
      {
        conversationId,
        prompt,
        history,
        selectedAgent,
        language,
        provider,
        autoFallback,
        model,
        thinkingLevel,
        requireApprovalForTools: Boolean(body.requireApprovalForTools),
        files,
        termuxBridgeUrl:
          typeof body.termuxBridgeUrl === 'string' ? body.termuxBridgeUrl.trim() : undefined,
        termuxToken: typeof body.termuxToken === 'string' ? body.termuxToken.trim() : undefined,
      },
      res
    );
  });

  app.post('/api/agent/cancel', apiRateLimit(40), (req, res) => {
    const taskId = typeof req.body?.taskId === 'string' ? req.body.taskId.trim() : '';
    if (!taskId || !/^task_[a-f0-9]{12,32}$/.test(taskId)) {
      res.status(400).json({ ok: false, error: 'Invalid or missing taskId' });
      return;
    }
    const cancelled = cancelAgentTask(taskId);
    res.json({ ok: true, cancelled });
  });

  app.post('/api/agent/approve', apiRateLimit(40), (req, res) => {
    const approvalId = typeof req.body?.approvalId === 'string' ? req.body.approvalId.trim() : '';
    const taskId = typeof req.body?.taskId === 'string' ? req.body.taskId.trim() : undefined;
    const approved = Boolean(req.body?.approved);
    if (!approvalId || !/^appr_[a-f0-9]{10,32}$/.test(approvalId)) {
      res.status(400).json({ ok: false, error: 'Invalid or missing approvalId' });
      return;
    }
    const resolved = resolveApproval(approvalId, approved, taskId);
    recordAuditLog({
      category: 'approval',
      severity: 'info',
      actor: 'user',
      action: approved ? 'approval_granted' : 'approval_declined',
      detail: `${approvalId}${taskId ? ` (${taskId})` : ''} -> resolved=${resolved}`,
    });
    res.json({ ok: resolved });
  });

  app.post('/api/voice/tts', apiRateLimit(20), async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const voiceName = typeof req.body?.voiceName === 'string' ? req.body.voiceName : 'Kore';
      const language: Language = req.body?.language === 'en' ? 'en' : 'bn';
      if (!text) {
        res.status(400).json({ error: 'Text is required for TTS.' });
        return;
      }

      const allowedVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
      const safeVoice = allowedVoices.has(voiceName) ? voiceName : 'Kore';
      const ttsAi = getTtsAiClient();

      const stylePrompt =
        language === 'bn'
          ? 'Speak naturally in warm, clear Bangladeshi Bengali (Dhaka accent) with crisp pronunciation.'
          : 'Speak in a clear, calm, natural conversational English tone.';

      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: text.slice(0, 2000),
                speechMetadata: {
                  style: stylePrompt,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: safeVoice },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'TTS model did not return audio data.' });
        return;
      }
      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        code: classified.code,
        error: classified.messageEn,
        errorBn: classified.messageBn,
      });
    }
  });

  app.post('/api/voice/transcribe', apiRateLimit(20), async (req, res) => {
    try {
      const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
      const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';
      const mimeType = rawMime.split(';')[0].trim().toLowerCase();
      const language: Language = req.body?.language === 'en' ? 'en' : 'bn';
      if (!audioBase64 || audioBase64.length > 8_000_000) {
        res.status(400).json({ error: 'Valid audio payload up to 6MB is required.' });
        return;
      }
      if (!ALLOWED_AUDIO_MIMES.has(mimeType)) {
        res.status(400).json({ error: 'Unsupported audio MIME type.' });
        return;
      }

      const ai = getAiClient();
      const v1BetaAi = getTtsAiClient();
      const contents = {
        parts: [
          {
            inlineData: {
              mimeType,
              data: audioBase64,
            },
          },
          {
            text:
              language === 'bn'
                ? 'Transcribe this speech accurately in Bangladeshi Bengali (or English if spoken in English). Return only the transcribed text.'
                : 'Transcribe this speech accurately in English (or Bengali if spoken in Bengali). Return only the transcribed text.',
          },
        ],
      };

      let response;
      try {
        response = await v1BetaAi.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents,
        });
      } catch (transErr) {
        const msg = transErr instanceof Error ? transErr.message.toLowerCase() : String(transErr).toLowerCase();
        if (msg.includes('404') || msg.includes('not_found')) {
          response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents,
          });
        } else {
          throw transErr;
        }
      }
      res.json({ text: (response.text || '').trim() });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        code: classified.code,
        error: classified.messageEn,
        errorBn: classified.messageBn,
      });
    }
  });

  app.get('/api/termux/allowlist', (_req, res) => {
    res.json({ allowlist: TERMUX_ALLOWLIST });
  });

  app.get('/api/termux/companion-script', (_req, res) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rafiya-termux-bridge.mjs"');
    res.send(getTermuxCompanionScript());
  });

  app.post('/api/termux/status', apiRateLimit(20), async (req, res) => {
    const bridgeUrl = typeof req.body?.bridgeUrl === 'string' ? req.body.bridgeUrl : '';
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const check = validateTermuxBridgeUrl(bridgeUrl);
    if (!check.valid) {
      res.status(400).json({ connected: false, error: check.reason });
      return;
    }
    const status = await checkTermuxBridgeStatus(bridgeUrl, token);
    res.json(status);
  });

  app.post('/api/termux/execute', apiRateLimit(20), async (req, res) => {
    const bridgeUrl = typeof req.body?.bridgeUrl === 'string' ? req.body.bridgeUrl : '';
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const command = typeof req.body?.command === 'string' ? req.body.command : '';

    const cmdValidation = validateTermuxCommand(command);
    if (!cmdValidation.valid) {
      recordAuditLog({
        category: 'termux',
        severity: 'warning',
        actor: 'termux_bridge',
        action: 'termux_cmd_blocked',
        detail: `${command.slice(0, 80)} -> ${cmdValidation.reason}`,
      });
      res.status(403).json({ ok: false, error: cmdValidation.reason });
      return;
    }
    const result = await executeTermuxAllowlistedCommand(bridgeUrl, token, cmdValidation.normalized);
    recordAuditLog({
      category: 'termux',
      severity: result.ok ? 'info' : 'error',
      actor: 'termux_bridge',
      action: result.ok ? 'termux_cmd_executed' : 'termux_cmd_failed',
      detail: `${cmdValidation.normalized} -> ${result.ok ? 'ok' : result.error}`,
    });
    res.status(result.ok ? 200 : 502).json(result);
  });

  // Mount Vite in dev or serve dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`RAFIYA AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RAFIYA AI server:', err);
  process.exit(1);
});
