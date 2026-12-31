import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Settings, SettingsService } from '../../core/services/settings.service';
import { VoiceService } from '../../core/services/voice.service';
import { cloudService, modelLabel } from '../../shared/model-label';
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
            <label><span class="label">Your day starts</span><input type="time" class="input" name="dayStart" [(ngModel)]="f.dayStart" required /></label>
            <label><span class="label">Your day ends</span><input type="time" class="input" name="dayEnd" [(ngModel)]="f.dayEnd" required /></label>
            <label class="sm:col-span-2"><span class="label">Work days</span>
              <select class="input" name="workDays" [(ngModel)]="f.workDays">
                @for (d of workDays; track d.value) { <option [value]="d.value">{{ d.label }}</option> }
              </select>
              <span class="mt-1 block text-xs text-slate-500">Jarvis plans work inside working hours, and personal to-dos in the rest of your day.</span>
            </label>
            <label class="sm:col-span-2"><span class="label">AI model for chat</span>
              <select class="input" name="model" [(ngModel)]="f.defaultModel">
                @for (m of models(); track m) { <option [value]="m">{{ label(m) }}</option> }
              </select>
              <span class="mt-1 block text-xs text-slate-500">
                @if (service(f.defaultModel); as name) {
                  Your messages, this conversation and any saved memories that fit the question are sent to {{ name }}.
                } @else {
                  Runs on this computer. Larger models answer better but take longer. Connect Claude, OpenAI, Gemini and others under AI models.
                }
              </span>
            </label>
          </section>
          <section class="card space-y-4">
            <h2 class="card-title">Internet lookups</h2>
            <label class="flex items-start gap-2 text-sm text-slate-200"><input type="checkbox" class="mt-1" name="web" [(ngModel)]="f.webLookups" />
              <span>Check facts and the weather online
                <span class="mt-1 block text-xs text-slate-500">Off, everything stays on this computer, but answers about current events can be out of date. On, the text of a factual question goes to Wikipedia, and your town goes to Open-Meteo. Your tasks, memories and other chats are never sent.</span>
              </span>
            </label>
            <label class="block"><span class="label">Your town, for the weather</span><input class="input" name="location" [(ngModel)]="f.location" placeholder="Lahore" maxlength="100" /></label>
          </section>
          <section class="card space-y-4">
            <div><span class="label">Jarvis's voice</span>
              <div class="flex gap-2">
                <select class="input" name="voiceName" aria-label="Jarvis's voice" [(ngModel)]="f.voice">
                  @for (v of voices(); track v.id) { <option [value]="v.id">{{ v.label }}</option> }
                </select>
                <button type="button" class="btn" [disabled]="!f.voice || voice.speaking()" (click)="tryVoice(f.voice!)">{{ voice.speaking() ? 'Speaking…' : 'Try it' }}</button>
              </div>
            </div>
            <label class="block"><span class="label">Names and words Jarvis should recognise when you speak</span>
              <input class="input" name="vocabulary" [(ngModel)]="f.vocabulary" placeholder="Ali, Sara, Karachi" maxlength="300" />
              <span class="mt-1 block text-xs text-slate-500">Separate them with commas. This helps with family, colleagues and places it mishears.</span>
            </label>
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
  readonly voice = inject(VoiceService);
  readonly label = modelLabel;
  readonly service = cloudService;
  readonly models = signal<string[]>([]);
  readonly voices = signal<Array<{ id: string; label: string }>>([]);
  readonly workDays = [
    { value: '1-5', label: 'Monday to Friday' },
    { value: '1-6', label: 'Monday to Saturday' },
    { value: '0-4', label: 'Sunday to Thursday' },
    { value: '*', label: 'Every day' },
  ];
  timezones: string[] = [];
  form: Settings | null = null;

  ngOnInit(): void {
    void this.run(async () => {
      const [form, installed, cloud, voice] = await Promise.all([
        this.settings.load(),
        this.api.get('/models').catch(() => ({ models: [] })),
        this.api.get('/models/providers'),
        this.api.get('/assistant/voice/status'),
      ]);
      const names = installed.models.map((m: any) => m.name).filter((n: string) => !/embed/i.test(n));
      const connected = cloud.providers.filter((p: any) => p.name).map((p: any) => p.name);
      this.models.set([...new Set<string>([form.defaultModel, ...names, ...connected])]);
      this.voices.set(voice.capabilities?.voices ?? []);
      this.timezones = [...new Set([form.timezone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].sort();
      this.form = { ...form, voice: form.voice ?? voice.capabilities?.default_voice ?? null };
    });
  }

  async tryVoice(id: string): Promise<void> {
    await this.voice.tryVoice(id).catch((err) => this.error.set(err.message));
  }

  async save(): Promise<void> {
    const { email, ...changes } = this.form!;
    if (changes.workdayStart >= changes.workdayEnd || changes.dayStart >= changes.dayEnd) {
      this.error.set('Your day and your workday must each end after they start.');
      return;
    }
    changes.location = changes.location?.trim() || null;
    changes.vocabulary = changes.vocabulary?.trim() || null;
    await this.run(() => this.settings.save(changes), 'Saved.');
  }
}
