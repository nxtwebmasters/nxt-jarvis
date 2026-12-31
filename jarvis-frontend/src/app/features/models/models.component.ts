import { Component, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SettingsService } from '../../core/services/settings.service';
import { cloudService } from '../../shared/model-label';
import { ProvidersComponent } from './providers.component';
import { Page } from '../../shared/page';

@Component({
  selector: 'app-models',
  standalone: true,
  imports: [FormsModule, DecimalPipe, ProvidersComponent],
  template: `
    <div class="page">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="page-title">AI models</h1>
          <p class="page-note">Jarvis can use models on this computer, which are free and private, or a model from a service you connect.</p>
        </div>
        <button class="btn" [disabled]="busy()" (click)="test()">Test the chat model</button>
      </div>
      @if (error()) { <div class="alert" role="alert">{{ error() }}</div> }
      @if (notice()) { <div class="notice">{{ notice() }}</div> }
      @if (working()) { <div class="card animate-pulse text-sm text-slate-300" role="status">{{ working() }}</div> }

      <section class="card space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="card-title">On this computer</h2>
          @if (health(); as h) {
            <span [class]="h.ollamaStatus === 'up' ? 'badge badge-ok' : 'badge badge-warn'">Ollama {{ h.ollamaStatus === 'up' ? 'is running' : 'is not running' }}</span>
          }
        </div>
        @for (m of models(); track m.name) {
          <div class="row">
            <span class="min-w-0 flex-1 truncate">{{ m.name }}</span>
            @if (m.size) { <span class="text-xs text-slate-400">{{ m.size / 1e9 | number: '1.1-1' }} GB</span> }
            <button class="btn btn-small" [disabled]="busy()" (click)="remove(m.name)">Delete</button>
          </div>
        } @empty {
          <p class="empty">No models found. Start Ollama, then install one below.</p>
        }
        <form class="flex gap-2" (ngSubmit)="pull(name)">
          <input class="input" name="name" aria-label="Model name" placeholder="Model name, for example qwen2.5:3b" [(ngModel)]="name" />
          <button class="btn" [disabled]="busy() || !name.trim()">Install</button>
        </form>
      </section>

      <section class="card space-y-3">
        <h2 class="card-title">Suggested for this computer</h2>
        @for (r of recommendations(); track r.name) {
          <div class="row flex-wrap">
            <span class="min-w-48 flex-1"><span class="font-medium text-white">{{ r.name }}</span><br /><span class="text-xs text-slate-400">{{ r.reason }}</span></span>
            @if (r.installed) {
              <span class="badge badge-ok">Installed</span>
            } @else {
              <button class="btn btn-small" [disabled]="busy()" (click)="pull(r.name)">Install</button>
            }
          </div>
        }
      </section>

      <app-providers />
    </div>
  `,
})
export class ModelsComponent extends Page implements OnInit {
  private readonly settings = inject(SettingsService);
  readonly health = signal<any>(null);
  readonly models = signal<any[]>([]);
  readonly recommendations = signal<any[]>([]);
  readonly working = signal<string | null>(null);
  name = '';

  ngOnInit(): void {
    void this.run(() => this.load());
  }

  private async load(): Promise<void> {
    const [list, advice] = await Promise.all([this.api.get('/models'), this.api.get('/models/recommendations')]);
    this.health.set(list.health);
    this.models.set(list.models);
    this.recommendations.set(advice.recommendations.filter((r: any) => r.suitable));
  }

  async pull(input: string): Promise<void> {
    const name = input.trim();
    if (!name || !confirm(`Download ${name}? Models are usually 1 to 5 GB.`)) return;
    this.working.set(`Downloading ${name}. This can take several minutes; keep this page open.`);
    const ok = await this.run(async () => {
      await this.api.post('/models/pull', { name, confirmed: true });
      await this.load();
    }, `${name} is installed.`);
    this.working.set(null);
    if (ok) this.name = '';
  }

  async remove(name: string): Promise<void> {
    const inUse = name === this.settings.current()?.defaultModel || name.startsWith('nomic-embed-text');
    if (!confirm(`Delete ${name}?${inUse ? ' Jarvis is using it, and some features will stop working.' : ''} You can download it again later.`)) return;
    await this.run(async () => {
      await this.api.delete(`/models/${encodeURIComponent(name)}`);
      await this.load();
    }, `${name} was deleted.`);
  }

  async test(): Promise<void> {
    this.working.set('Asking the model to reply…');
    let result: any;
    const ok = await this.run(async () => {
      const model = this.settings.current()?.defaultModel;
      const provider = cloudService(model) && model!.split('/')[1];
      if (provider) {
        result = await this.api.post(`/models/providers/${provider}/test`);
        return;
      }
      result = await this.api.post('/models/test', this.models().some((m) => m.name === model) ? { model } : {});
    });
    this.working.set(null);
    if (ok) this.notice.set(`${result.model} replied in ${(result.latencyMs / 1000).toFixed(1)} seconds.`);
  }
}
