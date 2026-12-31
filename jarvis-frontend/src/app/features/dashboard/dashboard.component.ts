import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HealthService, SystemHealthResponse } from '../../core/services/health.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="max-w-6xl mx-auto space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold text-white">Welcome to Jarvis</h1>
          <p class="text-sm text-slate-400 mt-1">
            Local-first personal AI operating system &bull; Phase 1 Foundation
          </p>
        </div>
        <button
          (click)="refreshHealth()"
          class="px-4 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 text-sm font-medium transition"
        >
          Refresh Health
        </button>
      </div>

      @if (loading()) {
        <div class="p-6 rounded-xl bg-jarvis-card border border-jarvis-border text-slate-400 text-sm">
          Probing backend, PostgreSQL, OpenJarvis AI service, Ollama, and LeadDesk...
        </div>
      } @else if (error()) {
        <div class="p-6 rounded-xl bg-rose-950/30 border border-rose-500/30 text-rose-200 text-sm">
          {{ error() }}
        </div>
      } @else if (health(); as h) {
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border">
            <div class="text-xs uppercase tracking-wider text-slate-400">PostgreSQL + pgvector</div>
            <div class="mt-2 flex items-center justify-between">
              <span class="text-lg font-semibold" [class]="statusClass(h.dependencies.database.status)">
                {{ h.dependencies.database.status | uppercase }}
              </span>
              <span class="text-xs text-slate-500">{{ h.dependencies.database.latencyMs ?? '-' }} ms</span>
            </div>
          </div>

          <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border">
            <div class="text-xs uppercase tracking-wider text-slate-400">OpenJarvis AI Service</div>
            <div class="mt-2 flex items-center justify-between">
              <span class="text-lg font-semibold" [class]="statusClass(h.dependencies.aiService.status)">
                {{ h.dependencies.aiService.status | uppercase }}
              </span>
              <span class="text-xs text-slate-500">{{ h.dependencies.aiService.latencyMs ?? '-' }} ms</span>
            </div>
          </div>

          <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border">
            <div class="text-xs uppercase tracking-wider text-slate-400">Ollama Runtime</div>
            <div class="mt-2 flex items-center justify-between">
              <span class="text-lg font-semibold" [class]="statusClass(h.dependencies.ollama.status)">
                {{ h.dependencies.ollama.status | uppercase }}
              </span>
            </div>
          </div>

          <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border">
            <div class="text-xs uppercase tracking-wider text-slate-400">LeadDesk API</div>
            <div class="mt-2 flex items-center justify-between">
              <span class="text-lg font-semibold" [class]="statusClass(h.dependencies.leadDesk.status)">
                {{ h.dependencies.leadDesk.status | uppercase }}
              </span>
              <span class="text-xs text-slate-500">{{ h.dependencies.leadDesk.latencyMs ?? '-' }} ms</span>
            </div>
          </div>
        </div>

        <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border">
          <h2 class="text-sm font-semibold text-white mb-3">Host Runtime</h2>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <div class="text-xs text-slate-400">Platform</div>
              <div class="text-slate-200 font-medium">{{ h.system.platform }} ({{ h.system.arch }})</div>
            </div>
            <div>
              <div class="text-xs text-slate-400">CPU Cores</div>
              <div class="text-slate-200 font-medium">{{ h.system.cpuCount }}</div>
            </div>
            <div>
              <div class="text-xs text-slate-400">Total Memory</div>
              <div class="text-slate-200 font-medium">{{ h.system.totalMemoryMb }} MB</div>
            </div>
            <div>
              <div class="text-xs text-slate-400">Free Memory</div>
              <div class="text-slate-200 font-medium">{{ h.system.freeMemoryMb }} MB</div>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class DashboardComponent implements OnInit {
  private readonly healthService = inject(HealthService);

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly health = signal<SystemHealthResponse['data'] | null>(null);

  ngOnInit(): void {
    this.refreshHealth();
  }

  refreshHealth(): void {
    this.loading.set(true);
    this.error.set(null);
    this.healthService.getSystemHealth().subscribe({
      next: (res) => {
        this.health.set(res.data);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.message || 'Failed to reach Jarvis backend health endpoint.');
        this.loading.set(false);
      },
    });
  }

  statusClass(status: string): string {
    if (status === 'up') return 'text-emerald-400';
    if (status === 'degraded') return 'text-amber-400';
    return 'text-rose-400';
  }
}
