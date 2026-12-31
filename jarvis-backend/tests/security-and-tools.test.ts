import { describe, it, expect } from 'vitest';
import { encryptSecret, decryptSecret } from '../src/infrastructure/security/crypto';
import { MemoryService } from '../src/modules/memory/memory.service';
import { SafeFilesystemAdapter } from '../src/modules/automation/filesystem.adapter';
import { BrowserAutomationAdapter } from '../src/modules/automation/browser.adapter';
import { PlannerService } from '../src/modules/planner/planner.service';
import { OrchestratorService } from '../src/modules/orchestration/orchestrator.service';

describe('Security, Automation, Planner & Orchestrator', () => {
  it('encrypts and decrypts secrets round-trip with AES-256-GCM', () => {
    const raw = 'ldext_test_token_123456789';
    const enc = encryptSecret(raw);
    expect(enc).not.toContain(raw);
    expect(decryptSecret(enc)).toBe(raw);
  });

  it('blocks storing secrets or tokens in personal memory', () => {
    expect(() => MemoryService.assertSafeContent('password=supersecret')).toThrow();
    expect(() => MemoryService.assertSafeContent('token ldext_abc123456')).toThrow();
    expect(() => MemoryService.assertSafeContent('I prefer deep work in the morning.')).not.toThrow();
  });

  it('blocks filesystem path traversal and .env access', () => {
    expect(() => SafeFilesystemAdapter.resolveSafePath('../../etc/passwd')).toThrow();
    expect(() => SafeFilesystemAdapter.resolveSafePath('.env')).toThrow();
  });

  it('blocks non-HTTP protocols in browser automation', () => {
    expect(() => BrowserAutomationAdapter.validateUrl('file:///etc/passwd')).toThrow();
    expect(BrowserAutomationAdapter.validateUrl('https://example.com').hostname).toBe('example.com');
  });

  it('scores overdue urgent LeadDesk tasks higher than low-priority tasks', () => {
    const now = new Date('2026-12-31T10:00:00Z');
    const urgentOverdue = PlannerService.scoreTask(
      {
        id: '1',
        title: 'Release review',
        status: 'PLANNED',
        priority: 'URGENT',
        type: 'TASK',
        dueAt: '2026-12-30T10:00:00Z',
        createdAt: '',
        updatedAt: '',
      },
      now
    );
    const lowFuture = PlannerService.scoreTask(
      {
        id: '2',
        title: 'Cleanup',
        status: 'INBOX',
        priority: 'LOW',
        type: 'TASK',
        dueAt: '2027-01-10T10:00:00Z',
        createdAt: '',
        updatedAt: '',
      },
      now
    );
    expect(urgentOverdue).toBeGreaterThan(lowFuture);
  });

  it('routes natural language requests to specialized agents', () => {
    expect(OrchestratorService.selectAgent('Plan my day based on tasks')).toBe('daily-planner');
    expect(OrchestratorService.selectAgent('Create a task in LeadDesk')).toBe('leaddesk-agent');
    expect(OrchestratorService.selectAgent('Remember I like morning focus')).toBe('memory-agent');
  });
});
