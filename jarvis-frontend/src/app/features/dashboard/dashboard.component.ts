import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApprovalsService } from '../../core/services/approvals.service';
import { ChatService } from '../../core/services/chat.service';
import { SettingsService } from '../../core/services/settings.service';
import { ApprovalCardComponent } from '../../shared/approval-card.component';
import { MarkdownPipe } from '../../shared/markdown.pipe';
import { Page } from '../../shared/page';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [FormsModule, RouterLink, ApprovalCardComponent, MarkdownPipe],
  template: `
    <div class="page">
      <h1 class="page-title">{{ greeting() }}</h1>

      <form class="flex gap-2" (ngSubmit)="ask(question)">
        <input class="input" name="question" aria-label="Ask Jarvis" placeholder="Ask Jarvis, or say what to do" [(ngModel)]="question" />
        <button class="btn btn-primary" [disabled]="!question.trim()">Send</button>
      </form>
      <div class="flex flex-wrap gap-2">
        @for (q of quick; track q) {
          <button class="btn btn-small" (click)="ask(q)">{{ q }}</button>
        }
      </div>

      @if (error()) { <div class="alert" role="alert">{{ error() }}</div> }
      @if (notice()) {
        <div class="notice markdown" [innerHTML]="notice() | markdown"></div>
      }
      @if (approvals.pending().length) {
        <section class="card space-y-3">
          <h2 class="card-title">Waiting for your approval</h2>
          @for (a of approvals.pending(); track a.id) {
            <app-approval [approval]="a" (resolved)="notice.set($event)" />
          }
        </section>
      }

      <div class="grid gap-4 md:grid-cols-2">
        <section class="card space-y-3 md:col-span-2">
          <h2 class="card-title">Today</h2>
          @if (briefing(); as b) {
            <p class="text-slate-200">{{ b.summary }}</p>
          } @else if (briefingError()) {
            <p class="text-sm text-slate-300">{{ briefingError() }}</p>
          } @else {
            <p class="text-sm text-slate-500">Loading…</p>
          }
        </section>

        @if (briefing(); as b) {
          <section class="card space-y-2">
            <h2 class="card-title">Routines</h2>
            @for (r of b.routines; track r.id) {
              <div class="space-y-2 rounded-lg border border-jarvis-border bg-jarvis-bg p-3">
                <div class="flex justify-between gap-2 text-sm text-white"><span>{{ r.name }}</span><span class="badge" [class.badge-ok]="r.finished">{{ r.finished ? 'Done' : r.time }}</span></div>
                @for (s of r.steps; track s.id) {
                  <label class="flex items-center gap-2 text-sm text-slate-200"><input type="checkbox" [checked]="s.done" (change)="update('/personal/routines/' + r.id + '/check', { stepId: s.id, done: !s.done })" /> <span [class.line-through]="s.done">{{ s.title }}</span></label>
                }
              </div>
            } @empty {
              <p class="empty">No routines today. <a routerLink="/home" class="text-sky-400 underline">Set one up</a></p>
            }
          </section>
          <section class="card space-y-2">
            <h2 class="card-title">Personal to-dos</h2>
            @for (t of b.todos; track t.id) {
              <div class="row">
                <label class="flex min-w-0 items-center gap-2"><input type="checkbox" (change)="finish(t.id)" /> <span class="truncate">{{ t.title }}</span></label>
                @if (t.dueAt) { <span class="badge">{{ settings.dateTime(t.dueAt) }}</span> }
              </div>
            } @empty {
              <p class="empty">Nothing to do at home.</p>
            }
          </section>
          <section class="card space-y-2">
            <h2 class="card-title">Work tasks</h2>
            @if (!b.workConnected) {
              <p class="empty">LeadDesk is not connected. <a routerLink="/leaddesk" class="text-sky-400 underline">Connect it</a></p>
            } @else {
            @for (t of b.topPriorities; track t.id) {
              <div class="row"><span class="min-w-0 truncate">{{ t.title }}</span><span class="badge">{{ t.dueAt ? settings.dateTime(t.dueAt) : t.priority }}</span></div>
            } @empty {
              <p class="empty">No open tasks to show.</p>
            }
            }
          </section>
          <section class="card space-y-2">
            <h2 class="card-title">Calendar</h2>
            @for (e of b.todaysEvents; track e.id) {
              <div class="row"><span class="min-w-0 truncate">{{ e.title }}</span><span class="badge">{{ e.allDay ? 'All day' : settings.time(e.startAt) }}</span></div>
            } @empty {
              <p class="empty">Nothing on your calendar today.</p>
            }
          </section>
        }

        <section class="card space-y-2">
          <h2 class="card-title">Next reminders</h2>
          @for (r of reminders(); track r.id) {
            <div class="row"><span class="min-w-0 truncate">{{ r.name }}</span><span class="badge">{{ settings.dateTime(r.nextRunAt) }}</span></div>
          } @empty {
            <p class="empty">No reminders. Try "Remind me to call Ali tomorrow at 3".</p>
          }
        </section>

        <section class="card space-y-2">
          <div class="flex items-center justify-between">
            <h2 class="card-title">System</h2>
            <button class="btn btn-small" (click)="loadHealth()">Check again</button>
          </div>
          @for (s of services(); track s.name) {
            <div class="row"><span>{{ s.name }}</span><span class="badge" [class]="s.up ? 'badge badge-ok' : 'badge badge-warn'">{{ s.up ? 'Working' : 'Not responding' }}</span></div>
          } @empty {
            <p class="empty">Checking…</p>
          }
        </section>
      </div>
    </div>
  `,
})
export class DashboardComponent extends Page implements OnInit {
  readonly settings = inject(SettingsService);
  readonly approvals = inject(ApprovalsService);
  private readonly chat = inject(ChatService);
  private readonly router = inject(Router);

  readonly quick = ['Plan my day', 'Plan my evening', "What's on my shopping list?", "What's on my calendar today?", 'What are my reminders?'];
  readonly briefing = signal<any>(null);
  readonly briefingError = signal<string | null>(null);
  readonly reminders = signal<any[]>([]);
  readonly services = signal<{ name: string; up: boolean }[]>([]);
  question = '';

  readonly greeting = computed(() => {
    const hour = Number(this.settings.clock(new Date().toISOString()).slice(0, 2));
    const name = this.settings.current()?.displayName;
    return `Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}${name ? `, ${name}` : ''}`;
  });

  ngOnInit(): void {
    void this.loadBriefing();
    this.api
      .get('/scheduler')
      .then(({ jobs }) => this.reminders.set(jobs.filter((j: any) => j.jobType === 'REMINDER' && j.isActive).slice(0, 5)))
      .catch(() => undefined);
    this.approvals.refresh().catch(() => undefined);
    void this.loadHealth();
  }

  private async loadBriefing(): Promise<void> {
    await this.api.get('/planner/morning-briefing').then((b) => this.briefing.set(b), (e) => this.briefingError.set(e.message));
  }

  async update(path: string, body: unknown): Promise<void> {
    await this.run(() => this.api.post(path, body));
    await this.loadBriefing();
  }

  async finish(id: string): Promise<void> {
    await this.run(() => this.api.patch(`/personal/items/${id}`, { isDone: true }));
    await this.loadBriefing();
  }

  async loadHealth(): Promise<void> {
    this.services.set([]);
    const health = await this.api.get('/system/health').catch(() => null);
    const d = health?.dependencies;
    const up = (s: any) => s?.status === 'up';
    this.services.set([
      { name: 'Jarvis and its database', up: up(d?.database) },
      { name: 'AI (Ollama)', up: up(d?.ollama) },
      { name: 'Voice', up: up(d?.voice) },
      { name: 'LeadDesk', up: up(d?.leadDesk) },
    ]);
  }

  ask(text: string): void {
    if (!text.trim()) return;
    this.chat.handover.set(text);
    void this.router.navigate(['/chat']);
  }
}
