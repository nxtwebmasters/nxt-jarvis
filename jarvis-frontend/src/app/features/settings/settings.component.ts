import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Settings, SettingsService } from '../../core/services/settings.service';
import { Page } from '../../shared/page';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="page">
      <h1 class="page-title">Settings</h1>
      @if (error()) { <div class="alert" role="alert">{{ error() }}</div> }
      @if (notice()) { <div class="notice">{{ notice() }}</div> }
      @if (form; as f) {
        <form class="space-y-6" (ngSubmit)="save()">
          <section class="card grid gap-4 sm:grid-cols-2">
            <label><span class="label">Your name</span><input class="input" name="name" [(ngModel)]="f.displayName" required /></label>
            <label><span class="label">Timezone</span>
              <select class="input" name="timezone" [(ngModel)]="f.timezone">
                @for (tz of timezones; track tz) { <option [value]="tz">{{ tz }}</option> }
              </select>
            </label>
            <label><span class="label">Workday starts</span><input type="time" class="input" name="start" [(ngModel)]="f.workdayStart" required /></label>
            <label><span class="label">Workday ends</span><input type="time" class="input" name="end" [(ngModel)]="f.workdayEnd" required /></label>
            <label class="sm:col-span-2"><span class="label">AI model for chat</span>
              <select class="input" name="model" [(ngModel)]="f.defaultModel">
                @for (m of models(); track m) { <option [value]="m">{{ m }}</option> }
              </select>
              <span class="mt-1 block text-xs text-slate-500">Larger models answer better but take longer on this computer.</span>
            </label>
          </section>
          <section class="card space-y-4">
            <label class="flex items-center gap-2 text-sm text-slate-200"><input type="checkbox" name="voice" [(ngModel)]="f.voiceEnabled" /> Read reminders aloud</label>
            <label class="flex items-center gap-2 text-sm text-slate-200"><input type="checkbox" name="quiet" [(ngModel)]="f.quietHoursEnabled" /> Quiet hours: keep briefings and alerts silent (reminders still show)</label>
            @if (f.quietHoursEnabled) {
              <div class="flex gap-4">
                <label><span class="label">From</span><input type="time" class="input" name="qs" [(ngModel)]="f.quietHoursStart" required /></label>
                <label><span class="label">Until</span><input type="time" class="input" name="qe" [(ngModel)]="f.quietHoursEnd" required /></label>
              </div>
            }
          </section>
          <button class="btn btn-primary" [disabled]="busy()">Save</button>
        </form>
      }
    </div>
  `,
})
export class SettingsComponent extends Page implements OnInit {
  private readonly settings = inject(SettingsService);
  readonly models = signal<string[]>([]);
  timezones: string[] = [];
  form: Settings | null = null;

  ngOnInit(): void {
    void this.run(async () => {
      const [form, installed] = await Promise.all([this.settings.load(), this.api.get('/models').catch(() => ({ models: [] }))]);
      const names = installed.models.map((m: any) => m.name).filter((n: string) => !/embed/i.test(n));
      this.models.set([...new Set<string>([form.defaultModel, ...names])]);
      this.timezones = [...new Set([form.timezone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].sort();
      this.form = { ...form };
    });
  }

  async save(): Promise<void> {
    const { email, ...changes } = this.form!;
    if (changes.workdayStart >= changes.workdayEnd) {
      this.error.set('The workday must end after it starts.');
      return;
    }
    await this.run(() => this.settings.save(changes), 'Saved.');
  }
}
