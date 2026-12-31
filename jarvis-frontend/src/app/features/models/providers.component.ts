import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SettingsService } from '../../core/services/settings.service';
import { Page } from '../../shared/page';

interface Provider {
  id: string;
  label: string;
  keyUrl?: string;
  connected: boolean;
  model: string | null;
  /** The model's name in Jarvis, such as "cloud/gemini/gemini-helium". */
  name: string | null;
  baseUrl: string | null;
}

const ABOUT: Record<string, string> = {
  anthropic: 'Models by Anthropic. Paid by use.',
  openai: 'Models by OpenAI. Paid by use.',
  gemini: 'Models by Google.',
  groq: 'Open models on very fast hardware.',
  openrouter: 'One key for models from many companies. Names ending in ":free" cost nothing.',
  custom: 'Any service or program with an OpenAI-compatible address, such as Mistral, DeepSeek or LM Studio.',
};

/** Connects AI services on the internet, for better answers or when no local model can run. */
@Component({
  selector: 'app-providers',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="card space-y-4">
      <div>
        <h2 class="card-title">AI services on the internet</h2>
        <p class="mt-1 text-sm text-slate-400">
          Optional. When a service answers, it receives your message, the recent conversation and any saved memories that fit the question.
          Lists, tasks and reminders you ask for by name are still handled on this computer. Services may charge you for use.
        </p>
      </div>
      @if (error()) { <div class="alert" role="alert">{{ error() }}</div> }
      @if (notice()) { <div class="notice" role="status">{{ notice() }}</div> }
      @for (p of providers(); track p.id) {
        <div class="rounded-lg border border-jarvis-border p-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="min-w-48 flex-1"><span class="font-medium text-white">{{ p.label }}</span><br /><span class="text-xs text-slate-400">{{ about[p.id] }}</span></span>
            @if (p.connected && p.name === settings.current()?.defaultModel) {
              <span class="badge badge-ok">Answers in chat</span>
            } @else if (p.connected) {
              <button class="btn btn-small btn-primary" [disabled]="busy()" (click)="use(p)">Use for chat</button>
            }
            <button class="btn btn-small" [attr.aria-expanded]="open() === p.id" (click)="toggle(p)">{{ open() === p.id ? 'Close' : p.connected ? 'Change' : 'Connect' }}</button>
          </div>
          @if (p.connected && open() !== p.id) { <p class="mt-1 text-xs text-slate-400">Connected, using {{ p.model }}</p> }
          @if (open() === p.id) {
            <form class="mt-3 space-y-3" (ngSubmit)="connect(p)">
              @if (p.id === 'custom') {
                <label class="block"><span class="label">Address</span>
                  <input class="input" name="url" [(ngModel)]="baseUrl" placeholder="https://api.mistral.ai/v1" required />
                  <span class="mt-1 block text-xs text-slate-500">For a program on this computer, use host.docker.internal instead of localhost.</span>
                </label>
              }
              <label class="block"><span class="label">Key</span>
                <input class="input" type="password" name="key" autocomplete="off" [(ngModel)]="key" [placeholder]="p.connected ? 'Saved. Leave empty to keep it.' : p.id === 'custom' ? 'If the service needs one' : 'Paste your key'" />
                <span class="mt-1 block text-xs text-slate-500">Stored encrypted on this computer.
                  @if (p.keyUrl) { <a class="text-sky-400 underline" [href]="p.keyUrl" target="_blank" rel="noopener noreferrer">Get a key</a> }
                </span>
              </label>
              @if (p.connected || p.id === 'custom') {
                <label class="block"><span class="label">Model</span>
                  <input class="input" name="model" [attr.list]="'models-' + p.id" [(ngModel)]="model" placeholder="Leave empty for the suggested one" />
                  <datalist [id]="'models-' + p.id">@for (m of choices(); track m) { <option [value]="m"></option> }</datalist>
                  @if (choices().length) { <span class="mt-1 block text-xs text-slate-500">{{ choices().length }} models available. Clear the box to see them all.</span> }
                </label>
              }
              <div class="flex flex-wrap gap-2">
                <button class="btn btn-primary" [disabled]="busy()">{{ busy() ? 'Checking…' : p.connected ? 'Save' : 'Connect' }}</button>
                @if (p.connected) {
                  <button type="button" class="btn" [disabled]="busy()" (click)="test(p)">Test</button>
                  <button type="button" class="btn btn-danger" [disabled]="busy()" (click)="disconnect(p)">Disconnect</button>
                }
              </div>
            </form>
          }
        </div>
      }
      <label class="flex items-start gap-2 text-sm text-slate-200">
        <input type="checkbox" class="mt-1" name="fallback" [ngModel]="fallback()" (ngModelChange)="setFallback($event)" />
        <span>Use a connected service when the local model cannot answer
          <span class="mt-1 block text-xs text-slate-500">For example when Ollama is not running. Jarvis tells you whenever this happens.</span>
        </span>
      </label>
    </section>
  `,
})
export class ProvidersComponent extends Page implements OnInit {
  readonly settings = inject(SettingsService);
  readonly about = ABOUT;
  readonly providers = signal<Provider[]>([]);
  readonly fallback = signal(true);
  readonly open = signal<string | null>(null);
  readonly choices = signal<string[]>([]);
  key = '';
  baseUrl = '';
  model = '';

  ngOnInit(): void {
    void this.run(() => this.load());
  }

  private async load(): Promise<void> {
    const data = await this.api.get('/models/providers');
    this.providers.set(data.providers);
    this.fallback.set(data.fallback);
  }

  toggle(p: Provider): void {
    this.key = '';
    this.baseUrl = p.baseUrl ?? '';
    this.model = p.model ?? '';
    this.choices.set([]);
    this.open.set(this.open() === p.id ? null : p.id);
    if (!p.connected || !this.open()) return;
    // The saved model stays usable even if the list cannot be loaded.
    this.api.get(`/models/providers/${p.id}/models`).then((r: any) => this.open() === p.id && this.choices.set(r.models)).catch(() => undefined);
  }

  async connect(p: Provider): Promise<void> {
    const first = !p.connected;
    const body = { apiKey: this.key.trim() || undefined, model: this.model.trim() || undefined, ...(p.id === 'custom' ? { baseUrl: this.baseUrl.trim() } : {}) };
    let saved: any;
    const ok = await this.run(async () => {
      saved = await this.api.put(`/models/providers/${p.id}`, body);
      await Promise.all([this.load(), this.settings.load()]);
    });
    if (!ok) return;
    this.key = '';
    this.model = saved.model;
    this.choices.set(saved.models);
    this.notice.set(first ? `${p.label} is connected with ${saved.model}. Choose "Use for chat" to let it answer.` : `${p.label} now uses ${saved.model}.`);
  }

  async use(p: Provider): Promise<void> {
    await this.run(() => this.settings.save({ defaultModel: p.name! }), `${p.label} now answers in chat and voice.`);
  }

  async test(p: Provider): Promise<void> {
    let result: any;
    if (await this.run(async () => (result = await this.api.post(`/models/providers/${p.id}/test`)))) {
      this.notice.set(`${p.label} replied "${result.content.trim()}" in ${(result.latencyMs / 1000).toFixed(1)} seconds.`);
    }
  }

  async disconnect(p: Provider): Promise<void> {
    if (!confirm(`Disconnect ${p.label}? Its key is deleted from this computer.`)) return;
    const ok = await this.run(async () => {
      await this.api.delete(`/models/providers/${p.id}`);
      await Promise.all([this.load(), this.settings.load()]);
    }, `${p.label} is disconnected.`);
    if (ok) this.open.set(null);
  }

  async setFallback(on: boolean): Promise<void> {
    this.fallback.set(on);
    await this.run(() => this.api.put('/models/providers', { fallback: on }));
  }
}
