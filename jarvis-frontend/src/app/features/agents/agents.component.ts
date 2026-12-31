import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApprovalsService } from '../../core/services/approvals.service';
import { SettingsService } from '../../core/services/settings.service';
import { ApprovalCardComponent } from '../../shared/approval-card.component';
import { MarkdownPipe } from '../../shared/markdown.pipe';
import { Page } from '../../shared/page';

@Component({
  selector: 'app-agents',
  standalone: true,
  imports: [FormsModule, MarkdownPipe, ApprovalCardComponent],
  template: `
    <div class="page">
      <div>
        <h1 class="page-title">Agents</h1>
        <p class="page-note">Specialists for one-off jobs. Each can use only the tools listed. For everyday use, Chat is enough.</p>
      </div>
      @if (error()) { <div class="alert" role="alert">{{ error() }}</div> }
      @if (notice()) { <div class="notice markdown" [innerHTML]="notice() | markdown"></div> }

      <form class="card space-y-3" (ngSubmit)="execute()">
        <label class="block"><span class="label">Agent</span>
          <select class="input" name="agent" [(ngModel)]="agentName">
            <option value="">Choose for me</option>
            @for (a of agents(); track a.name) { <option [value]="a.name">{{ a.title }}</option> }
          </select>
        </label>
        <label class="block"><span class="label">What should it do?</span>
          <textarea class="input" rows="4" name="instruction" [(ngModel)]="instruction"></textarea></label>
        <button class="btn btn-primary" [disabled]="busy() || !instruction.trim()">{{ busy() ? 'Working… this can take a minute' : 'Run' }}</button>
      </form>

      <section class="card space-y-3">
        <h2 class="card-title">Recent runs</h2>
        @for (x of executions(); track x.id) {
          <details class="rounded-lg border border-jarvis-border bg-jarvis-bg p-3 text-sm" [open]="$first">
            <summary class="cursor-pointer text-slate-200">
              {{ x.input.instruction }}
              <span class="ml-2 text-xs text-slate-500">{{ title(x.agentName) }}, {{ settings.dateTime(x.startedAt) }}</span>
            </summary>
            @if (x.error) { <p class="mt-2 text-rose-300">{{ x.error }}</p> }
            @if (x.output?.content; as content) { <div class="markdown mt-2 text-slate-200" [innerHTML]="content | markdown"></div> }
            @if (pending(x); as approval) { <app-approval class="mt-3 block" [approval]="approval" (resolved)="notice.set($event)" /> }
          </details>
        } @empty {
          <p class="empty">No runs yet.</p>
        }
      </section>

      <section class="grid gap-3 md:grid-cols-2">
        @for (a of agents(); track a.name) {
          <div class="card">
            <h2 class="card-title">{{ a.title }}</h2>
            <p class="mt-1 text-sm text-slate-300">{{ a.description }}</p>
            <p class="mt-2 break-words text-xs text-slate-500">Tools: {{ a.allowedTools.join(', ') }}</p>
          </div>
        }
      </section>
    </div>
  `,
})
export class AgentsComponent extends Page implements OnInit {
  readonly settings = inject(SettingsService);
  private readonly approvals = inject(ApprovalsService);
  readonly agents = signal<any[]>([]);
  readonly executions = signal<any[]>([]);
  agentName = '';
  instruction = '';

  ngOnInit(): void {
    void this.run(async () => {
      this.agents.set((await this.api.get('/agents')).agents);
      await this.loadRuns();
    });
  }

  private async loadRuns(): Promise<void> {
    const [{ executions }] = await Promise.all([this.api.get('/agents/executions'), this.approvals.refresh()]);
    this.executions.set(executions);
  }

  async execute(): Promise<void> {
    const ok = await this.run(() =>
      this.api.post('/agents/execute', {
        instruction: this.instruction.trim(),
        ...(this.agentName ? { agentName: this.agentName } : {}),
      })
    );
    if (ok) this.instruction = '';
    await this.loadRuns().catch(() => undefined);
  }

  title(name: string): string {
    return this.agents().find((a) => a.name === name)?.title ?? name;
  }

  pending(execution: any) {
    return this.approvals.pending().find((a) => a.id === execution.output?.approval?.id);
  }
}
