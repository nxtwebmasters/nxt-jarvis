import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-agents',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="max-w-6xl mx-auto space-y-6">
      <div>
        <h1 class="text-2xl font-semibold text-white">AI Agents &amp; Tool Registry</h1>
        <p class="text-sm text-slate-400 mt-1">
          Central orchestrator with 10 specialized agents, loop guards, and approval checkpoints
        </p>
      </div>

      <form (ngSubmit)="runAgent()" class="p-4 rounded-xl bg-jarvis-card border border-jarvis-border flex flex-col sm:flex-row gap-3">
        <select
          [(ngModel)]="selectedAgent"
          name="agent"
          class="px-3 py-2 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white"
        >
          <option value="">Auto-route</option>
          @for (a of agents(); track a.name) {
            <option [value]="a.name">{{ a.title }}</option>
          }
        </select>
        <input
          [(ngModel)]="instruction"
          name="instruction"
          placeholder="Give an instruction to the orchestrator..."
          required
          class="flex-1 px-3 py-2 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white"
        />
        <button
          type="submit"
          [disabled]="running()"
          class="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm disabled:opacity-50"
        >
          {{ running() ? 'Running...' : 'Execute' }}
        </button>
      </form>

      @if (error()) {
        <div class="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-200 text-xs">{{ error() }}</div>
      }

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        @for (a of agents(); track a.name) {
          <div class="p-4 rounded-xl bg-jarvis-card border border-jarvis-border space-y-2">
            <div class="text-sm font-semibold text-white">{{ a.title }}</div>
            <p class="text-xs text-slate-400">{{ a.description }}</p>
            <div class="text-xs text-sky-300">Profile: {{ a.operationType }}</div>
          </div>
        }
      </div>

      <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border space-y-3">
        <h2 class="text-sm font-semibold text-white">Recent Executions</h2>
        @for (ex of executions(); track ex.id) {
          <div class="p-3 rounded-lg bg-jarvis-bg border border-jarvis-border text-xs space-y-1">
            <div class="flex justify-between">
              <span class="text-white font-medium">{{ ex.agentName }}</span>
              <span class="text-sky-300">{{ ex.status }}</span>
            </div>
            @if (ex.output?.content) {
              <p class="text-slate-300 whitespace-pre-wrap">{{ ex.output.content }}</p>
            }
          </div>
        } @empty {
          <div class="text-xs text-slate-400">No agent executions recorded yet.</div>
        }
      </div>
    </div>
  `,
})
export class AgentsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  readonly agents = signal<any[]>([]);
  readonly executions = signal<any[]>([]);
  readonly running = signal(false);
  readonly error = signal<string | null>(null);

  selectedAgent = '';
  instruction = '';

  private headers(): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${localStorage.getItem('jarvis_access_token') || ''}` });
  }

  ngOnInit(): void {
    this.http.get<any>(`${environment.apiBaseUrl}/agents`, { headers: this.headers() }).subscribe({
      next: (res) => this.agents.set(res.data.agents || []),
      error: (err) => this.error.set(err?.error?.error?.message || 'Sign in to inspect agents.'),
    });
    this.loadExecutions();
  }

  loadExecutions(): void {
    this.http.get<any>(`${environment.apiBaseUrl}/agents/executions`, { headers: this.headers() }).subscribe({
      next: (res) => this.executions.set(res.data.executions || []),
      error: () => {},
    });
  }

  runAgent(): void {
    if (!this.instruction.trim()) return;
    this.running.set(true);
    this.error.set(null);
    this.http
      .post<any>(
        `${environment.apiBaseUrl}/agents/execute`,
        { instruction: this.instruction, agentName: this.selectedAgent || undefined },
        { headers: this.headers() }
      )
      .subscribe({
        next: () => {
          this.running.set(false);
          this.instruction = '';
          this.loadExecutions();
        },
        error: (err) => {
          this.running.set(false);
          this.error.set(err?.error?.error?.message || 'Agent execution failed.');
        },
      });
  }
}
