import type { TermuxAllowlistItem } from '../src/types/agent.ts';

export const TERMUX_ALLOWLIST: TermuxAllowlistItem[] = [
  {
    command: 'uname -a',
    category: 'system',
    descriptionBn: 'কার্নেল ও আর্কিটেকচার তথ্য দেখুন',
    descriptionEn: 'Display Linux kernel and device architecture',
  },
  {
    command: 'whoami',
    category: 'system',
    descriptionBn: 'বর্তমান ইউজার নাম যাচাই করুন',
    descriptionEn: 'Print current Termux user identity',
  },
  {
    command: 'pwd',
    category: 'system',
    descriptionBn: 'বর্তমান ওয়ার্কিং ডিরেক্টরি দেখুন',
    descriptionEn: 'Print current working directory',
  },
  {
    command: 'ls -la',
    category: 'system',
    descriptionBn: 'বর্তমান ফোল্ডারের ফাইল তালিকা দেখুন',
    descriptionEn: 'List files in current workspace directory',
  },
  {
    command: 'df -h',
    category: 'system',
    descriptionBn: 'স্টোরেজ ও ডিস্ক স্পেস দেখুন',
    descriptionEn: 'Check available filesystem disk space',
  },
  {
    command: 'free -m',
    category: 'system',
    descriptionBn: 'RAM ও মেমোরি ব্যবহার দেখুন',
    descriptionEn: 'Inspect memory usage in megabytes',
  },
  {
    command: 'uptime',
    category: 'system',
    descriptionBn: 'সিস্টেম আপটাইম ও লোড দেখুন',
    descriptionEn: 'Show system uptime and load average',
  },
  {
    command: 'date',
    category: 'system',
    descriptionBn: 'সিস্টেমের বর্তমান সময় ও তারিখ',
    descriptionEn: 'Display system date and timezone',
  },
  {
    command: 'termux-info',
    category: 'termux',
    descriptionBn: 'Termux এনভায়রনমেন্ট ও প্যাকেজ ডায়াগনস্টিক',
    descriptionEn: 'Dump Termux environment diagnostics',
  },
  {
    command: 'termux-battery-status',
    category: 'termux',
    descriptionBn: 'অ্যান্ড্রয়েড ব্যাটারি স্ট্যাটাস (Termux:API)',
    descriptionEn: 'Read Android battery status via Termux:API',
  },
  {
    command: 'pkg list-installed',
    category: 'termux',
    descriptionBn: 'ইনস্টল করা Termux প্যাকেজ তালিকা',
    descriptionEn: 'List installed Termux packages',
  },
  {
    command: 'git status',
    category: 'dev',
    descriptionBn: 'বর্তমান গিট রিপোজিটরি স্ট্যাটাস',
    descriptionEn: 'Inspect git working tree status',
  },
  {
    command: 'node -v',
    category: 'dev',
    descriptionBn: 'Node.js ভার্সন পরীক্ষা করুন',
    descriptionEn: 'Check installed Node.js version',
  },
  {
    command: 'python --version',
    category: 'dev',
    descriptionBn: 'Python ভার্সন পরীক্ষা করুন',
    descriptionEn: 'Check installed Python version',
  },
];

const ALLOWED_COMMAND_SET = new Set(TERMUX_ALLOWLIST.map((item) => item.command));

const FORBIDDEN_METACHARS = /[|;&><`$\n\r(){}[\]\\*?~]/;

export function validateTermuxCommand(input: unknown): {
  valid: boolean;
  normalized: string;
  reason?: string;
} {
  if (typeof input !== 'string') {
    return { valid: false, normalized: '', reason: 'Command must be a string.' };
  }
  const normalized = input.trim().replace(/\s+/g, ' ');
  if (!normalized || normalized.length > 120) {
    return { valid: false, normalized: '', reason: 'Command length out of bounds (1-120 chars).' };
  }
  if (FORBIDDEN_METACHARS.test(normalized) || normalized.includes('..')) {
    return {
      valid: false,
      normalized: '',
      reason: 'Shell metacharacters, piping, chaining, and path traversal are strictly blocked.',
    };
  }
  if (!ALLOWED_COMMAND_SET.has(normalized)) {
    return {
      valid: false,
      normalized: '',
      reason: `Command "${normalized}" is not in the RAFIYA AI strict read-only Termux allowlist.`,
    };
  }
  return { valid: true, normalized };
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower === '127.0.0.1' || lower === '::1') {
    return true;
  }
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(lower)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(lower)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(lower)) return true;
  return false;
}

export function validateTermuxBridgeUrl(rawUrl: unknown): {
  valid: boolean;
  url?: URL;
  reason?: string;
} {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { valid: false, reason: 'Termux bridge URL is empty.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Only http: and https: protocols are allowed.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === '169.254.169.254' ||
    host.startsWith('169.254.') ||
    host === 'metadata.google.internal' ||
    host.endsWith('.internal')
  ) {
    return { valid: false, reason: 'Cloud metadata and internal link-local addresses are blocked.' };
  }

  if (parsed.protocol === 'http:' && !isPrivateOrLoopbackHost(host)) {
    return {
      valid: false,
      reason: 'Remote Termux bridges must use HTTPS. Plain HTTP is restricted to localhost or private LAN.',
    };
  }

  return { valid: true, url: parsed };
}

export async function checkTermuxBridgeStatus(
  bridgeUrl: string,
  token: string
): Promise<{
  connected: boolean;
  latencyMs?: number;
  deviceInfo?: string;
  error?: string;
}> {
  const urlCheck = validateTermuxBridgeUrl(bridgeUrl);
  if (!urlCheck.valid || !urlCheck.url) {
    return { connected: false, error: urlCheck.reason };
  }
  if (!token || token.trim().length < 8) {
    return { connected: false, error: 'Bridge bearer token must be at least 8 characters.' };
  }

  const target = new URL('/health', urlCheck.url).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const start = Date.now();
  try {
    const res = await fetch(target, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token.trim()}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    const latencyMs = Date.now() - start;
    if (!res.ok) {
      return {
        connected: false,
        latencyMs,
        error: `Bridge responded with HTTP ${res.status}. Verify token and bridge server.`,
      };
    }
    const data = (await res.json().catch(() => ({}))) as { device?: string; status?: string };
    return {
      connected: true,
      latencyMs,
      deviceInfo: data.device || data.status || 'Termux Bridge Authenticated',
    };
  } catch (err) {
    return {
      connected: false,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Connection timed out after 5 seconds. Ensure Termux bridge is running and reachable.'
          : err instanceof Error
          ? err.message
          : 'Unable to reach Termux bridge.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function executeTermuxAllowlistedCommand(
  bridgeUrl: string,
  token: string,
  command: string
): Promise<{
  ok: boolean;
  command: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  error?: string;
}> {
  const cmdCheck = validateTermuxCommand(command);
  if (!cmdCheck.valid) {
    return { ok: false, command: String(command || ''), error: cmdCheck.reason };
  }
  const urlCheck = validateTermuxBridgeUrl(bridgeUrl);
  if (!urlCheck.valid || !urlCheck.url) {
    return { ok: false, command: cmdCheck.normalized, error: urlCheck.reason };
  }
  if (!token || token.trim().length < 8) {
    return {
      ok: false,
      command: cmdCheck.normalized,
      error: 'Missing or invalid Termux bridge authentication token.',
    };
  }

  const target = new URL('/execute', urlCheck.url).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(target, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token.trim()}`,
      },
      body: JSON.stringify({ command: cmdCheck.normalized }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      stdout?: string;
      stderr?: string;
      exitCode?: number;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        command: cmdCheck.normalized,
        error: data.error || `Bridge execution failed with HTTP ${res.status}.`,
        stderr: data.stderr,
        exitCode: data.exitCode,
      };
    }
    return {
      ok: true,
      command: cmdCheck.normalized,
      stdout: data.stdout || '',
      stderr: data.stderr || '',
      exitCode: typeof data.exitCode === 'number' ? data.exitCode : 0,
    };
  } catch (err) {
    return {
      ok: false,
      command: cmdCheck.normalized,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Termux command timed out after 8 seconds.'
          : err instanceof Error
          ? err.message
          : 'Failed to contact Termux bridge.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function getTermuxCompanionScript(): string {
  return `#!/usr/bin/env node
/**
 * RAFIYA AI — Secure Termux Companion Bridge (Allowlist-Only)
 * Run inside Termux:
 *   pkg install nodejs -y
 *   export RAFIYA_BRIDGE_TOKEN="change-this-to-a-long-random-secret"
 *   node rafiya-termux-bridge.mjs
 */
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import os from 'node:os';

const execFileAsync = promisify(execFile);
const PORT = Number(process.env.PORT || 8765);
const HOST = process.env.HOST || '127.0.0.1';
const TOKEN = process.env.RAFIYA_BRIDGE_TOKEN || '';

if (!TOKEN || TOKEN.length < 12) {
  console.error('ERROR: Set RAFIYA_BRIDGE_TOKEN (at least 12 characters) before starting.');
  process.exit(1);
}

// Strict binary + argument allowlist (no shell: true!)
const ALLOWLIST = new Map([
  ['uname -a', ['uname', ['-a']]],
  ['whoami', ['whoami', []]],
  ['pwd', ['pwd', []]],
  ['ls -la', ['ls', ['-la']]],
  ['df -h', ['df', ['-h']]],
  ['free -m', ['free', ['-m']]],
  ['uptime', ['uptime', []]],
  ['date', ['date', []]],
  ['termux-info', ['termux-info', []]],
  ['termux-battery-status', ['termux-battery-status', []]],
  ['pkg list-installed', ['pkg', ['list-installed']]],
  ['git status', ['git', ['status']]],
  ['node -v', ['node', ['-v']]],
  ['python --version', ['python', ['--version']]],
]);

const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const authHeader = req.headers.authorization || '';
  if (authHeader !== \`Bearer \${TOKEN}\`) {
    res.writeHead(401);
    res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200);
    res.end(JSON.stringify({ ok: true, status: 'connected', device: \`\${os.platform()} (\${os.arch()})\` }));
    return;
  }

  if (req.method === 'POST' && req.url === '/execute') {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4096) {
        res.writeHead(413);
        res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
        return;
      }
    }
    try {
      const parsed = JSON.parse(body || '{}');
      const cmd = String(parsed.command || '').trim();
      const spec = ALLOWLIST.get(cmd);
      if (!spec) {
        res.writeHead(403);
        res.end(JSON.stringify({ ok: false, error: 'Command not in strict allowlist' }));
        return;
      }
      const { stdout, stderr } = await execFileAsync(spec[0], spec[1], {
        timeout: 6000,
        maxBuffer: 64 * 1024,
      });
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, stdout, stderr, exitCode: 0 }));
    } catch (err) {
      res.writeHead(500);
      res.end(JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      }));
    }
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ ok: false, error: 'Not found' }));
});

server.listen(PORT, HOST, () => {
  console.log(\`RAFIYA Termux Bridge listening on http://\${HOST}:\${PORT}\`);
});
`;
}
