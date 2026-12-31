import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApprovalsService } from '../../core/services/approvals.service';
import { SettingsService } from '../../core/services/settings.service';
import { MarkdownPipe } from '../../shared/markdown.pipe';
import { Page } from '../../shared/page';

interface Block {
  taskId: string;
  title: string;
  startAt: string;
  endAt: string;
  source?: 'work' | 'personal';
}

@Component({
  selector: 'app-planner',
  standalone: true,
  imports: [FormsModule, MarkdownPipe],
  template: `
    <div class="page">
      <div>
        <h1 class="page-title">Planner</h1>
        <p class="page-note">Jarvis fits work into your working hours and personal to-dos into the rest of the day, around meetings and routines. Nothing is saved until you approve it.</p>
      </div>
      @if (error()) { <div class="alert" role="alert">{{ error() }}</div> }
      @if (notice()) { <div class="notice markdown" [innerHTML]="notice() | markdown"></div> }

      <section class="card space-y-4">
        <div class="flex flex-wrap items-end gap-3">
          <label><span class="label">Day</span><input type="date" class="input" [(ngModel)]="date" /></label>
          <label><span class="label">Plan</span>
            <select class="input" [(ngModel)]="scope">
              <option value="all">Work and personal</option>
              <option value="personal">Personal only</option>
              <option value="work">Work only</option>
            </select>
          </label>
          <button class="btn btn-primary" [disabled]="busy()" (click)="propose()">Suggest a plan</button>
          @if (settings.current(); as s) {
            <span class="pb-2 text-xs text-slate-400">Working hours {{ s.workdayStart }}–{{ s.workdayEnd }}, {{ s.timezone }}. Change them in Settings.</span>
          }
        </div>

        @if (proposal(); as p) {
          @if (p.problem) { <p class="text-sm text-amber-200">{{ p.problem }}</p> }
          @if (p.agenda.length) {
            <h2 class="card-title">Already on {{ p.date }}</h2>
            @for (e of p.agenda; track e.startAt + e.title) {
              <div class="row opacity-80"><span class="min-w-0 break-words">{{ e.title }}</span><span class="badge">{{ e.allDay ? 'All day' : settings.time(e.startAt) }}</span></div>
            }
          }
          @if (p.status === 'EMPTY') {
            <p class="text-sm text-slate-300">{{ p.reason }}</p>
          } @else {
            <h2 class="card-title">Suggested plan for {{ p.date }}</h2>
            @for (b of blocks(); track b.taskId) {
              <div class="row flex-wrap">
                <span class="min-w-40 flex-1 break-words">{{ b.title }}</span>
                <span class="badge">{{ b.source === 'personal' ? 'Personal' : 'Work' }}</span>
                <input type="time" class="input !w-auto" [attr.aria-label]="'Start time for ' + b.title" [ngModel]="settings.clock(b.startAt)" (change)="move(b, $any($event.target).value)" />
                <span class="text-xs text-slate-400">to {{ settings.time(b.endAt) }}</span>
                <button class="btn btn-small" (click)="drop(b)">Remove</button>
              </div>
            } @empty {
              <p class="empty">You removed every block.</p>
            }
            <div class="flex gap-2">
              <button class="btn btn-primary" [disabled]="busy() || !blocks().length" (click)="approve()">Approve plan</button>
              <button class="btn" [disabled]="busy()" (click)="reject()">Discard</button>
            </div>
          }
        }
      </section>

      <section class="card space-y-3">
        <div class="flex flex-wrap gap-2">
          <button class="btn" [disabled]="busy()" (click)="loadEvening()">End-of-day review</button>
          <button class="btn" [disabled]="busy()" (click)="loadWeekly()">Weekly report</button>
        </div>
        @if (evening(); as r) {
          @if (r.problem) { <p class="text-sm text-amber-200">{{ r.problem }}</p> }
          @if (r.workConnected && !r.problem) {
            <p class="text-sm text-slate-200">Work completed today: {{ r.completedCount }}. Still open: {{ r.unfinishedCount }} ({{ r.overdueCount }} overdue).</p>
          }
          <p class="text-sm text-slate-200">Personal to-dos done today: {{ r.personalDone.length }}. Still open: {{ r.personalOpenCount }}.</p>
          @for (x of r.routines; track x.id) {
            <div class="row"><span>{{ x.name }}</span><span class="badge" [class.badge-ok]="x.finished">{{ x.finished ? 'Done' : 'Not finished' }}</span></div>
          }
          @for (t of r.personalDone; track t.id) {
            <div class="row"><span>{{ t.title }}</span><span class="badge badge-ok">Done</span></div>
          }
          @for (t of r.completedToday; track t.id) {
            <div class="row"><span>{{ t.title }}</span><span class="badge badge-ok">Done</span></div>
          }
          @if (r.carryForwardSuggestions.length) {
            <h3 class="card-title">Carry forward</h3>
            @for (t of r.carryForwardSuggestions; track t.id) {
              <div class="row"><span>{{ t.title }}</span><span class="badge">{{ t.priority }}</span></div>
            }
          }
        }
        @if (weekly(); as w) {
          <div class="markdown text-sm text-slate-200" [innerHTML]="w | markdown"></div>
        }
      </section>
    </div>
  `,
})
export class PlannerComponent extends Page implements OnInit {
  readonly settings = inject(SettingsService);
  private readonly approvals = inject(ApprovalsService);
  readonly proposal = signal<any>(null);
  readonly blocks = signal<Block[]>([]);
  readonly evening = signal<any>(null);
  readonly weekly = signal<string | null>(null);
  date = '';
  scope = 'all';

  async ngOnInit(): Promise<void> {
    const { timezone } = this.settings.current() ?? (await this.settings.load().catch(() => ({ timezone: undefined })));
    this.date = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());
  }

  async propose(): Promise<void> {
    await this.run(async () => {
      const proposal = await this.api.post('/planner/propose', { scope: this.scope, ...(this.date ? { date: this.date } : {}) });
      this.proposal.set(proposal);
      this.blocks.set(proposal.blocks);
    });
  }

  /** Moves a block to a new start time on the same day, keeping its length. */
  move(block: Block, clock: string): void {
    if (!clock) return;
    const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
    const shift = (minutes(clock) - minutes(this.settings.clock(block.startAt))) * 60_000;
    const shifted = (value: string) => new Date(new Date(value).getTime() + shift).toISOString();
    this.blocks.update((list) =>
      list
        .map((b) => (b === block ? { ...b, startAt: shifted(b.startAt), endAt: shifted(b.endAt) } : b))
        .sort((a, b) => a.startAt.localeCompare(b.startAt))
    );
  }

  drop(block: Block): void {
    this.blocks.update((list) => list.filter((b) => b !== block));
  }

  async approve(): Promise<void> {
    const blocks = this.blocks().map(({ taskId, startAt, endAt }) => ({ taskId, startAt, endAt }));
    await this.finish('approve', { blocks });
  }

  async reject(): Promise<void> {
    await this.finish('reject');
  }

  private async finish(answer: 'approve' | 'reject', body: unknown = {}): Promise<void> {
    let message = '';
    const ok = await this.run(async () => {
      message = await this.approvals.resolve(this.proposal().approvalId, answer, body);
    });
    if (!ok) return;
    this.proposal.set(null);
    this.notice.set(message);
  }

  async loadEvening(): Promise<void> {
    await this.run(async () => this.evening.set(await this.api.get('/planner/evening-review')));
  }

  async loadWeekly(): Promise<void> {
    await this.run(async () => {
      const report = await this.api.get('/planner/weekly-review');
      this.weekly.set((report?.digest ?? report)?.markdown ?? 'Your weekly report is ready in LeadDesk.');
    });
  }
}
