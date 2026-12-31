import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SettingsService } from '../../core/services/settings.service';
import { Page } from '../../shared/page';

const AUTOMATIONS = [
  { type: 'MORNING_BRIEFING', title: 'Morning briefing', note: 'Tasks, meetings and follow-ups for the day.', time: '08:30', days: '1-5' },
  { type: 'DEADLINE_MONITOR', title: 'Deadline check', note: 'Tells you about tasks due today or overdue.', time: '14:00', days: '1-5' },
  { type: 'EVENING_REVIEW', title: 'Evening review', note: 'What you finished and what is left.', time: '18:00', days: '1-5' },
  { type: 'WEEKLY_REPORT', title: 'Weekly report', note: 'The LeadDesk weekly report.', time: '16:00', days: '5' },
];

const DAYS = [
  { value: '*', label: 'Every day' },
  { value: '1-5', label: 'Weekdays' },
  { value: '1', label: 'Mondays' },
  { value: '2', label: 'Tuesdays' },
  { value: '3', label: 'Wednesdays' },
  { value: '4', label: 'Thursdays' },
  { value: '5', label: 'Fridays' },
  { value: '6', label: 'Saturdays' },
  { value: '0', label: 'Sundays' },
];

const toCron = (time: string, days: string) => `${Number(time.slice(3))} ${Number(time.slice(0, 2))} * * ${days}`;

function describe(cron: string): string {
  const [minute, hour, , , days] = cron.split(' ');
  const label = DAYS.find((d) => d.value === days)?.label;
  return label && /^\d+$/.test(minute + hour) ? `${label} at ${hour.padStart(2, '0')}:${minute.padStart(2, '0')}` : cron;
}

@Component({
  selector: 'app-automations',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="page">
      <div>
        <h1 class="page-title">Reminders and automations</h1>
        <p class="page-note">These run while Jarvis is running. Anything missed while the computer was off runs at the next start.</p>
      </div>
      @if (error()) { <div class="alert" role="alert">{{ error() }}</div> }
      @if (notice()) { <div class="notice">{{ notice() }}</div> }
      @if (canAskPermission()) {
        <div class="card flex flex-wrap items-center justify-between gap-3">
          <p class="text-sm text-slate-300">Allow desktop notifications to see reminders while you use other windows.</p>
          <button class="btn btn-small" (click)="allowNotifications()">Allow notifications</button>
        </div>
      }

      <section class="card space-y-3">
        <h2 class="card-title">Reminders</h2>
        <form class="flex flex-wrap items-end gap-3" (ngSubmit)="addReminder()">
          <label class="min-w-48 flex-1"><span class="label">Remind me to</span><input class="input" name="text" [(ngModel)]="text" /></label>
          <label><span class="label">Repeat</span>
            <select class="input" name="repeat" [(ngModel)]="repeat">
              <option value="">Once</option>
              @for (d of days; track d.value) { <option [value]="d.value">{{ d.label }}</option> }
            </select>
          </label>
          @if (!repeat) {
            <label><span class="label">Day</span><input type="date" class="input" name="day" [(ngModel)]="day" /></label>
          }
          <label><span class="label">Time</span><input type="time" class="input" name="time" [(ngModel)]="time" /></label>
          <button class="btn btn-primary" [disabled]="busy() || !text.trim() || !time || (!repeat && !day)">Add</button>
        </form>
        @for (r of reminders(); track r.id) {
          <div class="row flex-wrap" [class.opacity-60]="!r.isActive">
            <span class="min-w-40 flex-1 break-words">{{ r.name }}</span>
            <span class="text-xs text-slate-400">{{ when(r) }}</span>
            <button class="btn btn-small" (click)="remove(r)">Delete</button>
          </div>
        } @empty {
          <p class="empty">No reminders yet. You can also say "Remind me to call Ali tomorrow at 3".</p>
        }
      </section>

      <section class="card space-y-3">
        <h2 class="card-title">Automations</h2>
        @for (a of automations(); track a.type) {
          <div class="rounded-lg border border-jarvis-border bg-jarvis-bg p-3">
            <div class="flex flex-wrap items-center gap-3">
              <div class="min-w-48 flex-1">
                <div class="text-sm font-medium text-white">{{ a.title }}</div>
                <div class="text-xs text-slate-400">{{ a.note }}</div>
              </div>
              <select class="input !w-auto" [attr.aria-label]="a.title + ' days'" [(ngModel)]="a.days">
                @for (d of days; track d.value) { <option [value]="d.value">{{ d.label }}</option> }
              </select>
              <input type="time" class="input !w-auto" [attr.aria-label]="a.title + ' time'" [(ngModel)]="a.time" />
              <button class="btn btn-small" [class.btn-primary]="!a.job?.isActive" [disabled]="busy() || !a.time" (click)="save(a)">{{ a.job?.isActive ? 'Save time' : 'Turn on' }}</button>
              @if (a.job) {
                <button class="btn btn-small" [disabled]="busy()" (click)="runNow(a.job)">Run now</button>
                @if (a.job.isActive) {
                  <button class="btn btn-small" [disabled]="busy()" (click)="turnOff(a.job)">Turn off</button>
                }
              }
            </div>
            @if (a.job?.isActive) { <p class="mt-2 text-xs text-slate-400">Next: {{ settings.dateTime(a.job.nextRunAt) }}</p> }
            @if (a.job?.executions?.[0]?.error; as problem) { <p class="mt-1 text-xs text-rose-300">Last run failed: {{ problem }}</p> }
          </div>
        }
      </section>
    </div>
  `,
})
export class AutomationsComponent extends Page implements OnInit {
  readonly settings = inject(SettingsService);
  readonly days = DAYS;
  readonly reminders = signal<any[]>([]);
  readonly automations = signal<any[]>([]);
  readonly canAskPermission = signal('Notification' in window && Notification.permission === 'default');

  text = '';
  repeat = '';
  day = '';
  time = '09:00';

  ngOnInit(): void {
    void this.run(() => this.load());
  }

  private async load(): Promise<void> {
    const { jobs } = await this.api.get('/scheduler');
    this.reminders.set(jobs.filter((j: any) => j.jobType === 'REMINDER'));
    this.automations.set(
      AUTOMATIONS.map((a) => {
        const job = jobs.find((j: any) => j.jobType === a.type);
        const [minute, hour, , , days] = job?.cronExpr?.split(' ') ?? [];
        return {
          ...a,
          job,
          time: job ? `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}` : a.time,
          days: days ?? a.days,
        };
      })
    );
  }

  when(r: any): string {
    if (!r.isActive) return r.lastRunAt ? `Done ${this.settings.dateTime(r.lastRunAt)}` : 'Off';
    return r.cronExpr ? describe(r.cronExpr) : this.settings.dateTime(r.nextRunAt);
  }

  async addReminder(): Promise<void> {
    const ok = await this.run(async () => {
      const when = this.repeat
        ? { cronExpr: toCron(this.time, this.repeat) }
        : { runAt: this.settings.instant(this.day, this.time) };
      await this.api.post('/scheduler', { jobType: 'REMINDER', name: this.text.trim(), ...when });
      await this.load();
    }, 'Reminder added.');
    if (ok) this.text = '';
  }

  async save(a: any): Promise<void> {
    await this.run(async () => {
      await this.api.post('/scheduler', { jobType: a.type, cronExpr: toCron(a.time, a.days) });
      await this.load();
    }, `${a.title} is on.`);
  }

  async turnOff(job: any): Promise<void> {
    await this.run(async () => {
      await this.api.patch(`/scheduler/${job.id}`, { isActive: false });
      await this.load();
    });
  }

  async runNow(job: any): Promise<void> {
    await this.run(async () => {
      await this.api.post(`/scheduler/${job.id}/run`);
      await this.load();
    }, 'Done. The result is in Notifications.');
  }

  async remove(job: any): Promise<void> {
    await this.run(async () => {
      await this.api.delete(`/scheduler/${job.id}`);
      await this.load();
    });
  }

  async allowNotifications(): Promise<void> {
    await Notification.requestPermission();
    this.canAskPermission.set(false);
  }
}
