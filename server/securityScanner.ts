import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import type {
  CodeSecurityAuditResult,
  SecurityFinding,
  SecurityReconResult,
} from '../src/types/agent.ts';

const SAFE_PORT_CATALOG: Array<{ port: number; service: string }> = [
  { port: 21, service: 'FTP' },
  { port: 22, service: 'SSH' },
  { port: 25, service: 'SMTP' },
  { port: 53, service: 'DNS' },
  { port: 80, service: 'HTTP' },
  { port: 110, service: 'POP3' },
  { port: 143, service: 'IMAP' },
  { port: 443, service: 'HTTPS' },
  { port: 465, service: 'SMTPS' },
  { port: 587, service: 'SMTP-Submission' },
  { port: 993, service: 'IMAPS' },
  { port: 995, service: 'POP3S' },
  { port: 3306, service: 'MySQL' },
  { port: 5432, service: 'PostgreSQL' },
  { port: 6379, service: 'Redis' },
  { port: 8080, service: 'HTTP-Alt' },
  { port: 8443, service: 'HTTPS-Alt' },
];

export function isDisallowedIpAddress(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
    return true;
  }
  const v4 = lower.startsWith('::ffff:') ? lower.slice(7) : lower;
  const parts = v4.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return net.isIPv6(lower) ? false : true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

export async function validateAuthorizedTarget(
  rawTarget: string,
  authorizationConfirmed: boolean
): Promise<{
  ok: boolean;
  hostname?: string;
  resolvedIps?: string[];
  reason?: string;
}> {
  if (!authorizationConfirmed) {
    return {
      ok: false,
      reason: 'Explicit target authorization confirmation is required before running reconnaissance.',
    };
  }
  const cleaned = rawTarget.trim().replace(/^https?:\/\//i, '').split('/')[0].split(':')[0].toLowerCase();
  if (!cleaned || cleaned.length > 253 || !/^[a-z0-9.-]+$/.test(cleaned) || cleaned.includes('..')) {
    return { ok: false, reason: 'Invalid domain or hostname format.' };
  }
  if (
    cleaned === 'localhost' ||
    cleaned.endsWith('.local') ||
    cleaned.endsWith('.internal') ||
    cleaned.endsWith('.localhost')
  ) {
    return { ok: false, reason: 'Local, loopback, and internal hostnames are blocked.' };
  }
  if (net.isIP(cleaned)) {
    if (isDisallowedIpAddress(cleaned)) {
      return { ok: false, reason: 'Private, loopback, and link-local IP addresses are blocked.' };
    }
    return { ok: true, hostname: cleaned, resolvedIps: [cleaned] };
  }

  try {
    const records = await dns.lookup(cleaned, { all: true });
    if (!records || records.length === 0) {
      return { ok: false, reason: `DNS lookup returned no addresses for ${cleaned}.` };
    }
    const ips = records.map((r) => r.address);
    if (ips.some((ip) => isDisallowedIpAddress(ip))) {
      return {
        ok: false,
        reason: 'Target resolves to a private, loopback, or cloud-metadata IP address, which is blocked.',
      };
    }
    return { ok: true, hostname: cleaned, resolvedIps: ips };
  } catch (err) {
    return {
      ok: false,
      reason: `DNS lookup failed for ${cleaned}: ${err instanceof Error ? err.message : 'Unknown error'}`,
    };
  }
}

async function probePort(ip: string, port: number, service: string): Promise<{
  port: number;
  service: string;
  state: 'open' | 'closed' | 'timeout';
  latencyMs: number;
}> {
  const start = Date.now();
  return new Promise((resolve) => {
    const sock = net.createConnection({ host: ip, port });
    let settled = false;
    const finish = (state: 'open' | 'closed' | 'timeout') => {
      if (settled) return;
      settled = true;
      sock.destroy();
      resolve({ port, service, state, latencyMs: Date.now() - start });
    };
    sock.setTimeout(1200);
    sock.on('connect', () => finish('open'));
    sock.on('timeout', () => finish('timeout'));
    sock.on('error', () => finish('closed'));
  });
}

async function inspectTlsCertificate(ip: string, hostname: string): Promise<SecurityReconResult['tls']> {
  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host: ip,
        port: 443,
        servername: hostname,
        rejectUnauthorized: false,
        timeout: 4000,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          const cipher = socket.getCipher();
          const protocol = socket.getProtocol() || undefined;
          const validTo = cert?.valid_to;
          const expiryMs = validTo ? Date.parse(validTo) : NaN;
          const daysRemaining = Number.isFinite(expiryMs)
            ? Math.floor((expiryMs - Date.now()) / (1000 * 60 * 60 * 24))
            : undefined;
          socket.end();
          const rawIssuer = cert?.issuer?.O || cert?.issuer?.CN;
          const rawSubject = cert?.subject?.CN;
          resolve({
            checked: true,
            protocol,
            cipher: cipher?.name,
            issuer: Array.isArray(rawIssuer) ? rawIssuer.join(', ') : rawIssuer || undefined,
            subject: Array.isArray(rawSubject) ? rawSubject.join(', ') : rawSubject || undefined,
            validTo,
            daysRemaining,
          });
        } catch (err) {
          socket.destroy();
          resolve({
            checked: true,
            error: err instanceof Error ? err.message : 'TLS inspection error',
          });
        }
      }
    );
    socket.on('timeout', () => {
      socket.destroy();
      resolve({ checked: true, error: 'TLS handshake timed out on port 443' });
    });
    socket.on('error', (err) => {
      socket.destroy();
      resolve({ checked: true, error: err.message });
    });
  });
}

export async function runAuthorizedSecurityRecon(params: {
  hostname: string;
  resolvedIps: string[];
  scopeNote: string;
  includePorts?: boolean;
}): Promise<SecurityReconResult> {
  const { hostname, resolvedIps, scopeNote, includePorts = true } = params;
  const primaryIp = resolvedIps[0];

  const [a, aaaa, mx, txt, ns] = await Promise.all([
    dns.resolve4(hostname).catch(() => []),
    dns.resolve6(hostname).catch(() => []),
    dns.resolveMx(hostname).catch(() => []),
    dns.resolveTxt(hostname).then((rows) => rows.map((r) => r.join(''))).catch(() => []),
    dns.resolveNs(hostname).catch(() => []),
  ]);

  const [tlsInfo, ports] = await Promise.all([
    inspectTlsCertificate(primaryIp, hostname),
    includePorts
      ? Promise.all(SAFE_PORT_CATALOG.map((p) => probePort(primaryIp, p.port, p.service)))
      : Promise.resolve([]),
  ]);

  const requiredSecurityHeaders = [
    'strict-transport-security',
    'content-security-policy',
    'x-frame-options',
    'x-content-type-options',
    'referrer-policy',
    'permissions-policy',
  ];

  const httpHeaders: SecurityReconResult['httpHeaders'] = {
    checked: false,
    presentHeaders: {},
    missingSecurityHeaders: [],
  };

  try {
    const res = await fetch(`https://${hostname}/`, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'RAFIYA-AI-Authorized-Audit/1.0' },
    });
    httpHeaders.checked = true;
    httpHeaders.statusCode = res.status;
    httpHeaders.finalUrl = res.url;
    httpHeaders.redirectedToHttps = res.url.startsWith('https://');
    httpHeaders.serverHeader = res.headers.get('server') || undefined;

    for (const h of requiredSecurityHeaders) {
      const val = res.headers.get(h);
      if (val) {
        httpHeaders.presentHeaders[h] = val.slice(0, 200);
      } else {
        httpHeaders.missingSecurityHeaders.push(h);
      }
    }

    const secTxtRes = await fetch(`https://${hostname}/.well-known/security.txt`, {
      method: 'HEAD',
      signal: AbortSignal.timeout(3000),
    }).catch(() => null);
    httpHeaders.securityTxtFound = Boolean(secTxtRes && secTxtRes.ok);
  } catch (err) {
    httpHeaders.checked = true;
    httpHeaders.error = err instanceof Error ? err.message : 'HTTPS request failed';
  }

  const findings: SecurityFinding[] = [];
  const exposedDbPorts = ports.filter((p) => p.state === 'open' && [3306, 5432, 6379].includes(p.port));
  if (exposedDbPorts.length > 0) {
    findings.push({
      id: 'db-ports-exposed',
      severity: 'critical',
      title: 'Publicly reachable database port(s)',
      description: `Open database service port(s): ${exposedDbPorts.map((p) => `${p.port}/${p.service}`).join(', ')}`,
      remediation: 'Restrict database ports to localhost, VPN, or private VPC security groups.',
    });
  }

  const unencryptedMailOrFtp = ports.filter((p) => p.state === 'open' && [21, 110, 143].includes(p.port));
  if (unencryptedMailOrFtp.length > 0) {
    findings.push({
      id: 'plaintext-services',
      severity: 'high',
      title: 'Legacy plaintext protocol port(s) open',
      description: `Open ports: ${unencryptedMailOrFtp.map((p) => `${p.port}/${p.service}`).join(', ')}`,
      remediation: 'Disable legacy plaintext services or require TLS/SFTP equivalents.',
    });
  }

  if (tlsInfo.error) {
    findings.push({
      id: 'tls-unreachable',
      severity: 'high',
      title: 'HTTPS / TLS handshake issue',
      description: tlsInfo.error,
      remediation: 'Ensure port 443 serves a valid TLS 1.2/1.3 certificate.',
    });
  } else if (typeof tlsInfo.daysRemaining === 'number' && tlsInfo.daysRemaining < 21) {
    findings.push({
      id: 'tls-expiring',
      severity: tlsInfo.daysRemaining <= 0 ? 'critical' : 'high',
      title: tlsInfo.daysRemaining <= 0 ? 'Expired TLS certificate' : 'TLS certificate expiring soon',
      description: `Certificate validity remaining: ${tlsInfo.daysRemaining} day(s) (${tlsInfo.validTo}).`,
      remediation: 'Renew the TLS certificate immediately and automate ACME renewal.',
    });
  }

  if (httpHeaders.missingSecurityHeaders.length > 0) {
    findings.push({
      id: 'missing-http-headers',
      severity: httpHeaders.missingSecurityHeaders.includes('content-security-policy') ? 'medium' : 'low',
      title: `Missing ${httpHeaders.missingSecurityHeaders.length} recommended HTTP security header(s)`,
      description: `Missing: ${httpHeaders.missingSecurityHeaders.join(', ')}`,
      remediation: 'Configure HSTS, Content-Security-Policy, X-Content-Type-Options, and Referrer-Policy at the web server or edge proxy.',
    });
  }

  if (!txt.some((t) => t.toLowerCase().includes('v=spf1'))) {
    findings.push({
      id: 'missing-spf',
      severity: 'low',
      title: 'No SPF TXT record observed on apex domain',
      description: 'Email spoofing protection may be incomplete if this domain sends mail.',
      remediation: 'Publish v=spf1 and _dmarc TXT policies in DNS if the domain handles email.',
    });
  }

  return {
    target: hostname,
    resolvedIps,
    timestamp: Date.now(),
    scopeNote: scopeNote.slice(0, 240),
    dns: { a, aaaa, mx, txt: txt.slice(0, 12), ns },
    tls: tlsInfo,
    ports,
    httpHeaders,
    findings,
  };
}

export function auditSourceCode(filename: string, code: string): CodeSecurityAuditResult {
  const lines = code.split('\n');
  const findings: SecurityFinding[] = [];

  const rules: Array<{
    id: string;
    severity: SecurityFinding['severity'];
    regex: RegExp;
    title: string;
    description: string;
    remediation: string;
  }> = [
    {
      id: 'hardcoded-secret',
      severity: 'critical',
      regex: /(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{20,}|gsk_[0-9A-Za-z]{20,}|ghp_[0-9A-Za-z]{20,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----)/,
      title: 'Potential hardcoded API key or private key literal',
      description: 'Credential pattern found directly inside source code.',
      remediation: 'Move secrets into server environment variables or Android Keystore / BuildConfig excluded from VCS.',
    },
    {
      id: 'shell-exec',
      severity: 'high',
      regex: /\b(execSync|exec|shell\s*:\s*true|Runtime\.getRuntime\(\)\.exec|os\.system|subprocess\.(run|Popen).*shell\s*=\s*True)\b/,
      title: 'Shell-invoking command execution pattern',
      description: 'Using shell interpreters increases OS command injection risk when paired with variable arguments.',
      remediation: 'Use execFile / ProcessBuilder with explicit argument arrays and strict command allowlists.',
    },
    {
      id: 'sql-concat',
      severity: 'critical',
      regex: /(SELECT|INSERT|UPDATE|DELETE)\b[\s\S]{0,80}(\+\s*[a-zA-Z_$]|`\$\{)/i,
      title: 'Potential dynamic SQL query concatenation',
      description: 'SQL statements combined with string concatenation or template interpolation can allow SQL injection.',
      remediation: 'Use parameterized queries / prepared statements.',
    },
    {
      id: 'unsafe-dom-sink',
      severity: 'high',
      regex: /(dangerouslySetInnerHTML|\.innerHTML\s*=|document\.write\s*\()/,
      title: 'Unsafe DOM HTML injection sink',
      description: 'Assigning raw HTML strings creates Cross-Site Scripting (XSS) exposure if input is untrusted.',
      remediation: 'Use framework text bindings or sanitize with strict allowlist parsing.',
    },
    {
      id: 'dynamic-eval',
      severity: 'high',
      regex: /\b(eval\s*\(|new\s+Function\s*\()/,
      title: 'Dynamic code evaluation (eval / new Function)',
      description: 'Dynamic evaluation executes arbitrary strings as code.',
      remediation: 'Replace with JSON.parse or explicit typed dispatch tables.',
    },
    {
      id: 'tls-bypass',
      severity: 'high',
      regex: /(rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]0|TrustAllCerts)/,
      title: 'TLS certificate verification disabled',
      description: 'Disabling certificate validation exposes traffic to man-in-the-middle interception.',
      remediation: 'Enforce standard system CA validation or certificate pinning.',
    },
    {
      id: 'weak-hash',
      severity: 'medium',
      regex: /createHash\s*\(\s*['"](md5|sha1)['"]\s*\)|MessageDigest\.getInstance\s*\(\s*['"](MD5|SHA-1)['"]\s*\)/i,
      title: 'Weak cryptographic hash algorithm (MD5/SHA-1)',
      description: 'MD5 and SHA-1 are deprecated for security signatures and password storage.',
      remediation: 'Use SHA-256/SHA-3 for integrity checks and scrypt/Argon2id/bcrypt for passwords.',
    },
  ];

  lines.forEach((line, index) => {
    for (const rule of rules) {
      if (rule.regex.test(line)) {
        findings.push({
          id: `${rule.id}-L${index + 1}`,
          severity: rule.severity,
          title: `${rule.title} (Line ${index + 1})`,
          description: rule.description,
          remediation: rule.remediation,
          evidence: line.trim().slice(0, 140),
        });
      }
    }
  });

  return {
    filename: filename.slice(0, 120) || 'snippet.ts',
    lineCount: lines.length,
    timestamp: Date.now(),
    findings,
    summary: {
      critical: findings.filter((f) => f.severity === 'critical').length,
      high: findings.filter((f) => f.severity === 'high').length,
      medium: findings.filter((f) => f.severity === 'medium').length,
      low: findings.filter((f) => f.severity === 'low').length,
    },
  };
}
