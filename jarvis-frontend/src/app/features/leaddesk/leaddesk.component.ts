import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SettingsService } from '../../core/services/settings.service';
import { Page } from '../../shared/page';

const CLOSED = ['COMPLETED', 'CANCELLED', 'ARCHIVED'];

@Component({
  selector: 'app-leaddesk',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="page">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="page-title">LeadDesk</h1>
          <p class="page-note">Your tasks live in LeadDesk. Jarvis reads and changes them there and keeps no copy.</p>
        </div>
        <button class="btn" [disabled]="busy()" (click)="refresh()">Refresh</button>
      </div>
      @if (error()) { <div class="alert" role="alert">{{ error() }}</div> }
      @if (notice()) { <div class="notice">{{ notice() }}</div> }

      <section class="card space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="card-title">Connection</h2>
          @if (status(); as s) {
            <span class="badge" [class]="s.authenticated ? 'badge badge-ok' : 'badge badge-warn'">
              {{ s.authenticated ? 'Connected' : s.reachable ? 'Access token needed' : 'LeadDesk is not running' }}
            </span>
          }
        </div>
        @if (status()?.authenticated && !editing()) {
          <button class="btn btn-small" (click)="editing.set(true)">Change connection</button>
        } @else if (status()) {
          <form class="space-y-3" (ngSubmit)="connect()">
            <label class="block"><span class="label">Extension token from LeadDesk (starts with ldext_)</span>
              <input class="input" type="password" name="token" autocomplete="off" [(ngModel)]="token" /></label>
            <details class="text-sm text-slate-300">
              <summary class="cursor-pointer text-xs text-slate-400">Advanced</summary>
              <div class="mt-3 grid gap-3 sm:grid-cols-2">
                <label><span class="label">API address (leave empty for the default)</span>
                  <input class="input" name="url" placeholder="http://host.docker.internal:4000/api/v1" [(ngModel)]="apiUrl" /></label>
                <label><span class="label">Organisation ID (optional)</span><input class="input" name="org" [(ngModel)]="orgId" /></label>
              </div>
            </details>
            <button class="btn btn-primary" [disabled]="busy() || token.trim().length < 8">Connect</button>
          </form>
        }
      </section>

      @if (status()?.authenticated) {
        <section class="card space-y-3">
          @if (limited()) {
            <p class="text-sm text-amber-200">LeadDesk lets this token see and add tasks only. To complete or change tasks, or to use follow-ups, your work calendar or the weekly report, open LeadDesk itself. A new token has the same limits.</p>
          }
          <h2 class="card-title">Open tasks ({{ open().length }})</h2>
          <form class="flex flex-wrap items-end gap-3" (ngSubmit)="add()">
            <label class="min-w-48 flex-1"><span class="label">New task</span><input class="input" name="title" [(ngModel)]="title" /></label>
            <label><span class="label">Priority</span>
              <select class="input" name="priority" [(ngModel)]="priority">
                <option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option><option value="URGENT">Urgent</option>
              </select></label>
            <label><span class="label">Due (optional)</span><input type="date" class="input" name="due" [(ngModel)]="due" /></label>
            <button class="btn btn-primary" [disabled]="busy() || !title.trim()">Add</button>
          </form>
          @for (t of open(); track t.id) {
            <div class="row flex-wrap">
              <span class="min-w-40 flex-1 break-words">{{ t.title }}</span>
              @if (t.dueAt) { <span class="badge" [class]="isOverdue(t) ? 'badge badge-warn' : 'badge'">{{ isOverdue(t) ? 'Overdue: ' : '' }}{{ settings.dateTime(t.dueAt) }}</span> }
              <span class="badge">{{ t.priority }}</span>
              @if (!limited()) {
                <button class="btn btn-small" [disabled]="busy()" [attr.aria-label]="'Mark done: ' + t.title" (click)="complete(t)">Done</button>
              }
            </div>
          } @empty {
            <p class="empty">No open tasks.</p>
          }
        </section>
        @if (!limited()) {
          <section class="card space-y-3">
            <h2 class="card-title">Follow-ups</h2>
            @for (f of followUps(); track f.id) {
              <div class="row flex-wrap"><span class="min-w-40 flex-1 break-words">{{ f.contactName }}: {{ f.subject }}</span><span class="badge">{{ settings.dateTime(f.nextFollowUpAt) }}</span></div>
            } @empty {
              <p class="empty">No open follow-ups.</p>
            }
          </section>
        }
      }
    </div>
  `,
})
export class LeadDeskComponent extends Page implements OnInit {
  readonly settings = inject(SettingsService);
  readonly status = signal<any>(null);
  readonly editing = signal(false);
  /** LeadDesk's own limit on extension tokens: tasks can be read and added, nothing else. */
  readonly limited = signal(false);
  readonly tasks = signal<any[]>([]);
  readonly followUps = signal<any[]>([]);
  readonly open = computed(() => this.tasks().filter((t) => !CLOSED.includes(t.status)));

  token = '';
  apiUrl = '';
  orgId = '';
  title = '';
  priority = 'MEDIUM';
  due = '';

  ngOnInit(): void {
    void this.refresh();
  }

  async refresh(): Promise<void> {
    await this.run(async () => {
      this.status.set(await this.api.get('/integrations/leaddesk/status'));
      if (this.status().authenticated) await this.load();
    });
  }

  private async load(): Promise<void> {
    const [tasks, followUps] = await Promise.allSettled([
      this.api.get('/integrations/leaddesk/tasks'),
      this.api.get('/integrations/leaddesk/followups'),
    ]);
    if (tasks.status === 'rejected') throw tasks.reason;
    this.tasks.set(tasks.value.tasks);
    this.limited.set(followUps.status === 'rejected' && followUps.reason.code === 'LEADDESK_NOT_PERMITTED');
    this.followUps.set(followUps.status === 'fulfilled' ? followUps.value.followUps.filter((f: any) => !CLOSED.includes(f.status)) : []);
    if (followUps.status === 'rejected' && !this.limited()) throw followUps.reason;
  }

  async connect(): Promise<void> {
    await this.run(async () => {
      const status = await this.api.put('/integrations/leaddesk/config', {
        extensionToken: this.token.trim(),
        ...(this.apiUrl.trim() ? { apiUrl: this.apiUrl.trim() } : {}),
        ...(this.orgId.trim() ? { orgId: this.orgId.trim() } : {}),
      });
      this.status.set(status);
      if (!status.authenticated) throw new Error(`LeadDesk did not accept that: ${status.error ?? 'check the token and address.'}`);
      this.token = '';
      this.editing.set(false);
      await this.load();
    }, 'Connected to LeadDesk.');
  }

  async add(): Promise<void> {
    const ok = await this.run(async () => {
      await this.api.post('/integrations/leaddesk/tasks', {
        title: this.title.trim(),
        priority: this.priority,
        ...(this.due ? { dueAt: this.settings.instant(this.due, this.settings.current()?.workdayEnd ?? '18:00') } : {}),
      });
      await this.load();
    }, 'Task created in LeadDesk.');
    if (ok) this.title = this.due = '';
  }

  async complete(task: any): Promise<void> {
    await this.run(async () => {
      await this.api.patch(`/integrations/leaddesk/tasks/${task.id}`, { status: 'COMPLETED' });
      await this.load();
    }, `Completed "${task.title}".`);
  }

  isOverdue(task: any): boolean {
    return new Date(task.dueAt) < new Date();
  }
}
