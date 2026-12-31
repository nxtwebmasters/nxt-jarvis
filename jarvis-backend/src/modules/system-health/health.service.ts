import os from 'os';
import { prisma } from '../../infrastructure/database/prisma';
import { env } from '../../config/env';

export interface DependencyHealth {
  status: 'up' | 'down' | 'degraded';
  latencyMs?: number;
  details?: Record<string, unknown>;
}

export interface SystemHealthReport {
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  system: {
    platform: string;
    arch: string;
    cpuCount: number;
    totalMemoryMb: number;
    freeMemoryMb: number;
  };
  dependencies: {
    database: DependencyHealth;
    aiService: DependencyHealth;
    ollama: DependencyHealth;
    leadDesk: DependencyHealth;
    voice: DependencyHealth;
  };
}

async function probeUrl(url: string, timeoutMs = 2500): Promise<{ ok: boolean; latencyMs: number; json?: any; error?: string }> {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, { signal: controller.signal });
    const latencyMs = Date.now() - start;
    if (!res.ok) {
      return { ok: false, latencyMs, error: `HTTP ${res.status}` };
    }
    const json = await res.json().catch(() => undefined);
    return { ok: true, latencyMs, json };
  } catch (err: any) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err?.name === 'AbortError' ? 'Timeout' : err?.message ?? 'Unreachable',
    };
  } finally {
    clearTimeout(timer);
  }
}

export class HealthService {
  static async getHealth(): Promise<SystemHealthReport> {
    const dbHealth = await this.checkDatabase();
    const [aiProbe, leadDeskProbe, voiceProbe] = await Promise.all([
      probeUrl(`${env.JARVIS_AI_URL}/health`),
      probeUrl(`${env.LEADDESK_API_URL}/health`),
      probeUrl(`${env.JARVIS_VOICE_URL}/health`),
    ]);

    const aiService: DependencyHealth = aiProbe.ok
      ? { status: 'up', latencyMs: aiProbe.latencyMs, details: aiProbe.json }
      : { status: 'down', latencyMs: aiProbe.latencyMs, details: { error: aiProbe.error } };

    const ollamaData = aiProbe.json?.ollama;
    const ollama: DependencyHealth =
      aiProbe.ok && ollamaData?.status === 'up'
        ? { status: 'up', details: ollamaData }
        : { status: 'down', details: ollamaData ?? { error: aiProbe.error ?? 'Unavailable' } };

    const leadDesk: DependencyHealth = leadDeskProbe.ok
      ? { status: 'up', latencyMs: leadDeskProbe.latencyMs }
      : { status: 'down', latencyMs: leadDeskProbe.latencyMs, details: { error: leadDeskProbe.error } };

    const coreOk = dbHealth.status === 'up' && aiService.status === 'up';

    return {
      status: coreOk ? 'ok' : 'degraded',
      service: 'jarvis-backend',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      system: {
        platform: os.platform(),
        arch: os.arch(),
        cpuCount: os.cpus().length,
        totalMemoryMb: Math.round(os.totalmem() / (1024 * 1024)),
        freeMemoryMb: Math.round(os.freemem() / (1024 * 1024)),
      },
      dependencies: {
        database: dbHealth,
        aiService,
        ollama,
        leadDesk,
        voice: { status: voiceProbe.ok ? 'up' : 'down', latencyMs: voiceProbe.latencyMs },
      },
    };
  }

  private static async checkDatabase(): Promise<DependencyHealth> {
    const start = Date.now();
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: 'up', latencyMs: Date.now() - start };
    } catch (err: any) {
      return {
        status: 'down',
        latencyMs: Date.now() - start,
        details: { error: err?.message ?? 'Database connection failed' },
      };
    }
  }
}
