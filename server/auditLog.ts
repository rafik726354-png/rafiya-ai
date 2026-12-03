import crypto from 'node:crypto';
import type { AuditLogEntry } from '../src/types/agent.ts';

const MAX_AUDIT_ENTRIES = 120;
const auditRingBuffer: AuditLogEntry[] = [];

export function recordAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
  const item: AuditLogEntry = {
    id: `aud_${crypto.randomBytes(6).toString('hex')}`,
    timestamp: Date.now(),
    category: entry.category,
    severity: entry.severity,
    actor: entry.actor.slice(0, 64),
    action: entry.action.slice(0, 120),
    detail: entry.detail.slice(0, 500),
  };
  auditRingBuffer.unshift(item);
  if (auditRingBuffer.length > MAX_AUDIT_ENTRIES) {
    auditRingBuffer.length = MAX_AUDIT_ENTRIES;
  }
  return item;
}

export function getAuditLogs(limit = 50): AuditLogEntry[] {
  return auditRingBuffer.slice(0, Math.max(1, Math.min(MAX_AUDIT_ENTRIES, limit)));
}

export function clearAuditLogs(): void {
  auditRingBuffer.length = 0;
}
