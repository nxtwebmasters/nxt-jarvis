import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  ModelRecommendation,
  ModelsListResponse,
  ModelsService,
  RecommendationsResponse,
  RoutingConfigResponse,
} from '../../core/services/models.service';

@Component({
  selector: 'app-models',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="max-w-6xl mx-auto space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold text-white">Local AI &amp; Model Management</h1>
          <p class="text-sm text-slate-400 mt-1">
            Stanford OpenJarvis + Ollama runtime &bull; Zero mandatory paid APIs
          </p>
        </div>
        <div class="flex gap-2">
          <button
            (click)="runTest()"
            [disabled]="testing()"
            class="px-4 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-sm font-medium transition disabled:opacity-50"
          >
            {{ testing() ? 'Testing...' : 'Test Inference' }}
          </button>
          <button
            (click)="loadAll()"
            class="px-4 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 text-sm font-medium transition"
          >
            Refresh
          </button>
        </div>
      </div>

      @if (message()) {
        <div class="p-4 rounded-xl bg-sky-950/40 border border-sky-500/30 text-sky-200 text-sm">
          {{ message() }}
        </div>
      }

      @if (error()) {
        <div class="p-4 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-200 text-sm">
          {{ error() }}
        </div>
      }

      <!-- Installed Models & Pull -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-semibold text-white">Installed Ollama Models</h2>
            @if (modelsData()?.health; as h) {
              <span
                class="text-xs px-2.5 py-0.5 rounded-full border"
                [class]="h.ollamaStatus === 'up' ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' : 'bg-rose-500/10 text-rose-300 border-rose-500/30'"
              >
                Ollama: {{ h.ollamaStatus | uppercase }}
              </span>
            }
          </div>

          @if (modelsData()?.models?.length) {
            <div class="space-y-2">
              @for (m of modelsData()!.models; track m.name) {
                <div class="flex items-center justify-between p-3 rounded-lg bg-jarvis-bg border border-jarvis-border">
                  <div>
                    <div class="text-sm font-medium text-white">{{ m.name }}</div>
                    <div class="text-xs text-slate-400">
                      {{ m.size ? (m.size / 1073741824 | number:'1.2-2') + ' GB' : 'Local model' }}
                    </div>
                  </div>
                  <button
                    (click)="deleteModel(m.name)"
                    class="text-xs px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30"
                  >
                    Delete
                  </button>
                </div>
              }
            </div>
          } @else {
            <div class="text-sm text-slate-400">
              No local models detected. Ensure Ollama is running and pull a recommended model below.
            </div>
          }

          <div class="pt-3 border-t border-jarvis-border flex gap-2">
            <input
              [(ngModel)]="customPullName"
              placeholder="e.g. qwen2.5:1.5b"
              class="flex-1 px-3 py-2 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white focus:outline-none focus:border-sky-400"
            />
            <button
              (click)="pullModel(customPullName)"
              [disabled]="!customPullName.trim() || pulling()"
              class="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm disabled:opacity-50"
            >
              {{ pulling() ? 'Pulling...' : 'Pull' }}
            </button>
          </div>
        </div>

        <!-- Model Routing Profiles -->
        <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border space-y-4">
          <h2 class="text-sm font-semibold text-white">Model Routing Profiles</h2>
          @if (routing(); as r) {
            <div class="space-y-2 text-sm">
              @for (entry of objectEntries(r.operations); track entry[0]) {
                <div class="flex items-center justify-between p-2.5 rounded-lg bg-jarvis-bg border border-jarvis-border">
                  <span class="text-slate-300">{{ entry[0] }}</span>
                  <div class="text-right">
                    <span class="text-xs px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 mr-2">{{ entry[1] }}</span>
                    <span class="text-xs text-slate-400">{{ r.profiles[entry[1]] }}</span>
                  </div>
                </div>
              }
            </div>
          }
        </div>
      </div>

      <!-- Hardware Recommendations -->
      <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 class="text-sm font-semibold text-white">Hardware-Evaluated Model Recommendations</h2>
          @if (recommendations()?.hardware; as hw) {
            <span class="text-xs text-slate-400">
              {{ hw.platform }} &bull; {{ hw.cpu_count }} CPUs &bull; {{ hw.total_ram_gb }} GB RAM
            </span>
          }
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          @for (rec of recommendations()?.recommendations ?? []; track rec.name) {
            <div class="p-4 rounded-lg bg-jarvis-bg border border-jarvis-border flex flex-col justify-between gap-3">
              <div>
                <div class="flex items-center justify-between">
                  <span class="font-medium text-white text-sm">{{ rec.name }}</span>
                  <span class="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">{{ rec.profile }}</span>
                </div>
                <p class="text-xs text-slate-400 mt-1">{{ rec.reason }}</p>
                <div class="text-xs text-slate-500 mt-2">
                  {{ rec.params }} &bull; {{ rec.quantization }} &bull; Min {{ rec.min_ram_gb }} GB RAM &bull; Tools: {{ rec.tool_calling ? 'Yes' : 'No' }}
                </div>
              </div>
              <div class="flex items-center justify-between pt-2 border-t border-jarvis-border/60">
                <span class="text-xs" [class]="rec.suitable ? 'text-emerald-400' : 'text-amber-400'">
                  {{ rec.suitable ? 'Compatible with host' : 'May exceed host RAM' }}
                </span>
                @if (rec.installed) {
                  <span class="text-xs text-emerald-300 font-medium">Installed</span>
                } @else {
                  <button
                    (click)="pullModel(rec.name)"
                    [disabled]="pulling()"
                    class="text-xs px-3 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30"
                  >
                    Install
                  </button>
                }
              </div>
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class ModelsComponent implements OnInit {
  private readonly modelsService = inject(ModelsService);

  readonly modelsData = signal<ModelsListResponse['data'] | null>(null);
  readonly recommendations = signal<RecommendationsResponse['data'] | null>(null);
  readonly routing = signal<RoutingConfigResponse['data'] | null>(null);
  readonly pulling = signal(false);
  readonly testing = signal(false);
  readonly message = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  customPullName = '';

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.error.set(null);
    this.modelsService.listModels().subscribe({
      next: (res) => this.modelsData.set(res.data),
      error: (err) => this.error.set(err?.error?.error?.message || 'Failed to load models.'),
    });
    this.modelsService.getRecommendations().subscribe({
      next: (res) => this.recommendations.set(res.data),
      error: () => {},
    });
    this.modelsService.getRouting().subscribe({
      next: (res) => this.routing.set(res.data),
      error: () => {},
    });
  }

  pullModel(name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    this.pulling.set(true);
    this.message.set(`Pulling ${trimmed} from Ollama...`);
    this.error.set(null);
    this.modelsService.pullModel(trimmed).subscribe({
      next: () => {
        this.pulling.set(false);
        this.message.set(`Model ${trimmed} pulled successfully.`);
        this.customPullName = '';
        this.loadAll();
      },
      error: (err) => {
        this.pulling.set(false);
        this.error.set(err?.error?.error?.message || `Failed to pull ${trimmed}.`);
      },
    });
  }

  deleteModel(name: string): void {
    this.modelsService.deleteModel(name).subscribe({
      next: () => {
        this.message.set(`Deleted model ${name}.`);
        this.loadAll();
      },
      error: (err) => this.error.set(err?.error?.error?.message || `Failed to delete ${name}.`),
    });
  }

  runTest(): void {
    this.testing.set(true);
    this.error.set(null);
    this.modelsService.testInference().subscribe({
      next: (res) => {
        this.testing.set(false);
        this.message.set(
          `Inference OK (${res.data.model}, ${res.data.latencyMs ?? '?'} ms): ${res.data.content}`
        );
      },
      error: (err) => {
        this.testing.set(false);
        this.error.set(err?.error?.error?.message || 'Local inference test failed.');
      },
    });
  }

  objectEntries(obj: Record<string, string>): Array<[string, string]> {
    return Object.entries(obj);
  }
}
