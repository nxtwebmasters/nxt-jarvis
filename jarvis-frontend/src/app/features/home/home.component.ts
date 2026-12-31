import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SettingsService } from '../../core/services/settings.service';
import { DAYS, dayLabel } from '../../shared/days';
import { Page } from '../../shared/page';

interface Item {
  id: string;
  title: string;
  list: string | null;
  isDone: boolean;
  dueAt: string | null;
  startAt: string | null;
}

interface Routine {
  id: string;
  name: string;
  time: string;
  days: string;
  isActive: boolean;
  dueToday: boolean;
  finished: boolean;
  steps: { id: string; title: string; minutes: number; done: boolean }[];
}

interface RoutineForm {
  id?: string;
  name: string;
  time: string;
  days: string;
  /** One step per line, optionally ending in minutes: "Exercise 20". */
  steps: string;
}

const STARTERS: RoutineForm[] = [
  { name: 'Morning routine', time: '07:00', days: '*', steps: 'Make the bed 5\nExercise 20\nShower 15\nBreakfast 20' },
  { name: 'Evening routine', time: '21:00', days: '*', steps: 'Tidy the kitchen 15\nPrepare for tomorrow 10\nRead 20' },
  { name: 'Weekly home reset', time: '11:00', days: '6', steps: 'Laundry 30\nVacuum 30\nGroceries 60' },
];

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="page">
      <div>
        <h1 class="page-title">Home</h1>
        <p class="page-note">Your routines, to-dos, lists and personal events. They stay on this computer and never go to LeadDesk.</p>
      </div>
      @if (error()) { <div class="alert" role="alert">{{ error() }}</div> }
      @if (notice()) { <div class="notice">{{ notice() }}</div> }

      <section class="card space-y-3">
        <div class="flex items-center justify-between gap-3">
          <h2 class="card-title">Routines</h2>
          @if (!form) { <button class="btn btn-small" (click)="edit()">New routine</button> }
        </div>
        @if (form; as f) {
          <form class="space-y-3 rounded-lg border border-jarvis-border bg-jarvis-bg p-3" (ngSubmit)="saveRoutine()">
            <div class="flex flex-wrap gap-3">
              <label class="min-w-48 flex-1"><span class="label">Name</span><input class="input" name="name" [(ngModel)]="f.name" required /></label>
              <label><span class="label">Time</span><input type="time" class="input" name="time" [(ngModel)]="f.time" required /></label>
              <label><span class="label">Repeat</span>
                <select class="input" name="days" [(ngModel)]="f.days">
                  @for (d of dayChoices(f.days); track d.value) { <option [value]="d.value">{{ d.label }}</option> }
                </select>
              </label>
            </div>
            <label class="block"><span class="label">Steps, one per line. End a line with a number to set its minutes.</span>
              <textarea class="input" rows="5" name="steps" [(ngModel)]="f.steps" placeholder="Make the bed 5&#10;Exercise 20"></textarea>
            </label>
            <div class="flex gap-2">
              <button class="btn btn-primary btn-small" [disabled]="busy() || !f.name.trim() || !f.time || !f.steps.trim()">Save</button>
              <button type="button" class="btn btn-small" (click)="form = null">Cancel</button>
            </div>
          </form>
        }
        @for (r of routines(); track r.id) {
          <div class="space-y-2 rounded-lg border border-jarvis-border bg-jarvis-bg p-3" [class.opacity-60]="!r.isActive">
            <div class="flex flex-wrap items-center gap-2">
              <div class="min-w-40 flex-1">
                <span class="text-sm font-medium text-white">{{ r.name }}</span>
                <span class="ml-2 text-xs text-slate-400">{{ r.time }}, {{ label(r.days) }}</span>
              </div>
              @if (r.finished) { <span class="badge badge-ok">Done today</span> }
              @else if (!r.isActive) { <span class="badge">Paused</span> }
              @else if (!r.dueToday) { <span class="badge">Not today</span> }
              <button class="btn btn-small" [disabled]="busy()" (click)="pause(r)">{{ r.isActive ? 'Pause' : 'Resume' }}</button>
              <button class="btn btn-small" (click)="edit(r)">Edit</button>
              <button class="btn btn-small btn-danger" [disabled]="busy()" (click)="removeRoutine(r)">{{ confirming() === r.id ? 'Delete for good?' : 'Delete' }}</button>
            </div>
            <div class="flex flex-wrap gap-x-5 gap-y-2">
              @for (s of r.steps; track s.id) {
                <label class="flex items-center gap-2 text-sm text-slate-200">
                  <input type="checkbox" [checked]="s.done" (change)="check(r, s.id, $any($event.target).checked)" />
                  <span [class.line-through]="s.done">{{ s.title }}</span>
                </label>
              }
            </div>
          </div>
        } @empty {
          @if (!form) {
            <p class="pt-2 text-sm text-slate-400">Start from one of these and make it yours. Jarvis tells you when it is time.</p>
            <div class="flex flex-wrap gap-2">
              @for (s of starters; track s.name) { <button class="btn btn-small" (click)="form = copy(s)">{{ s.name }}</button> }
            </div>
          }
        }
      </section>

      <div class="grid gap-4 md:grid-cols-2">
        <section class="card space-y-3">
          <h2 class="card-title">To-dos</h2>
          <form class="flex flex-wrap gap-2" (ngSubmit)="addTodo()">
            <input class="input min-w-40 flex-1" name="todo" aria-label="New to-do" placeholder="Fix the kitchen tap" [(ngModel)]="todo" />
            <input class="input !w-auto" type="date" name="todoDay" aria-label="Due date (optional)" [(ngModel)]="todoDay" />
            <button class="btn btn-primary" [disabled]="busy() || !todo.trim()">Add</button>
          </form>
          @for (t of todos(); track t.id) {
            <div class="row">
              <label class="flex min-w-0 items-center gap-2">
                <input type="checkbox" [checked]="t.isDone" (change)="tick(t, $any($event.target).checked)" />
                <span class="break-words" [class.line-through]="t.isDone">{{ t.title }}</span>
              </label>
              <span class="flex shrink-0 items-center gap-2">
                @if (t.dueAt && !t.isDone) { <span class="badge" [class.badge-warn]="late(t)">{{ settings.dateTime(t.dueAt) }}</span> }
                <button class="btn btn-small" [attr.aria-label]="'Delete ' + t.title" (click)="remove(t)">Delete</button>
              </span>
            </div>
          } @empty {
            <p class="empty">Nothing to do at home.</p>
          }
        </section>

        <section class="card space-y-3">
          <h2 class="card-title">Lists</h2>
          <form class="flex flex-wrap gap-2" (ngSubmit)="addToList()">
            <input class="input !w-32" name="list" aria-label="List name" list="list-names" [(ngModel)]="list" />
            <datalist id="list-names">@for (l of lists(); track l.name) { <option [value]="l.name"></option> }</datalist>
            <input class="input min-w-32 flex-1" name="things" aria-label="Things to add" placeholder="Milk, eggs, bread" [(ngModel)]="things" />
            <button class="btn btn-primary" [disabled]="busy() || !things.trim() || !list.trim()">Add</button>
          </form>
          @for (l of lists(); track l.name) {
            <div>
              <h3 class="label capitalize">{{ l.name }}</h3>
              @for (i of l.items; track i.id) {
                <label class="flex items-center gap-2 py-1 text-sm text-slate-200">
                  <input type="checkbox" [checked]="i.isDone" (change)="tick(i, $any($event.target).checked)" />
                  <span class="break-words" [class.line-through]="i.isDone">{{ i.title }}</span>
                </label>
              }
            </div>
          } @empty {
            <p class="empty">Say "Add milk and eggs to my shopping list".</p>
          }
        </section>

        <section class="card space-y-3 md:col-span-2">
          <h2 class="card-title">Personal events</h2>
          <form class="flex flex-wrap items-end gap-2" (ngSubmit)="addEvent()">
            <label class="min-w-48 flex-1"><span class="label">What</span><input class="input" name="event" placeholder="Dinner with family" [(ngModel)]="event" /></label>
            <label><span class="label">Day</span><input type="date" class="input" name="eventDay" [(ngModel)]="eventDay" /></label>
            <label><span class="label">Time</span><input type="time" class="input" name="eventTime" [(ngModel)]="eventTime" /></label>
            <button class="btn btn-primary" [disabled]="busy() || !event.trim() || !eventDay || !eventTime">Add</button>
          </form>
          @for (e of events(); track e.id) {
            <div class="row">
              <span class="min-w-0 break-words">{{ e.title }}</span>
              <span class="flex shrink-0 items-center gap-2">
                <span class="badge">{{ settings.dateTime(e.startAt!) }}</span>
                <button class="btn btn-small" [attr.aria-label]="'Delete ' + e.title" (click)="remove(e)">Delete</button>
              </span>
            </div>
          } @empty {
            <p class="empty">No personal events coming up.</p>
          }
        </section>
      </div>
    </div>
  `,
})
export class HomeComponent extends Page implements OnInit {
  readonly settings = inject(SettingsService);
  readonly starters = STARTERS;
  readonly label = (days: string) => dayLabel(days).toLowerCase();
  readonly routines = signal<Routine[]>([]);
  readonly todos = signal<Item[]>([]);
  readonly events = signal<Item[]>([]);
  private readonly listItems = signal<Item[]>([]);
  readonly lists = computed(() => {
    const names = [...new Set(this.listItems().map((i) => i.list!))].sort();
    return names.map((name) => ({ name, items: this.listItems().filter((i) => i.list === name) }));
  });
  /** The routine whose Delete button was pressed once. */
  readonly confirming = signal<string | null>(null);

  form: RoutineForm | null = null;
  todo = '';
  todoDay = '';
  list = 'shopping';
  things = '';
  event = '';
  eventDay = '';
  eventTime = '';

  ngOnInit(): void {
    void this.run(() => this.load());
  }

  private async load(): Promise<void> {
    const data = await this.api.get('/personal');
    this.routines.set(data.routines);
    this.todos.set(data.todos);
    this.listItems.set(data.listItems);
    this.events.set(data.events);
  }

  private change(work: () => Promise<unknown>, notice?: string): Promise<boolean> {
    this.confirming.set(null);
    return this.run(async () => {
      try {
        await work();
      } finally {
        // Also after a failure, so a tick that was not saved does not stay on screen.
        await this.load();
      }
    }, notice);
  }

  copy = (s: RoutineForm): RoutineForm => ({ ...s });

  dayChoices(current: string) {
    return DAYS.some((d) => d.value === current) ? DAYS : [...DAYS, { value: current, label: dayLabel(current) }];
  }

  edit(r?: Routine): void {
    this.form = r
      ? { id: r.id, name: r.name, time: r.time, days: r.days, steps: r.steps.map((s) => `${s.title} ${s.minutes}`).join('\n') }
      : { name: '', time: '07:00', days: '*', steps: '' };
  }

  async saveRoutine(): Promise<void> {
    const { id, name, time, days, steps } = this.form!;
    const before = this.routines().find((r) => r.id === id);
    const body = {
      name,
      time,
      days,
      isActive: before?.isActive ?? true,
      steps: steps
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [, title, minutes] = line.match(/^(.*?\S)(?:\s+(\d{1,3})(?:\s*min\w*)?)?$/)!;
          // Keeping the id keeps today's tick.
          return { id: before?.steps.find((s) => s.title === title)?.id, title, minutes: Math.min(240, Math.max(1, Number(minutes ?? 5))) };
        }),
    };
    const ok = await this.change(() => (id ? this.api.put(`/personal/routines/${id}`, body) : this.api.post('/personal/routines', body)), 'Routine saved.');
    if (ok) this.form = null;
  }

  async pause(r: Routine): Promise<void> {
    const { name, time, days, steps } = r;
    await this.change(() =>
      this.api.put(`/personal/routines/${r.id}`, { name, time, days, isActive: !r.isActive, steps: steps.map(({ id, title, minutes }) => ({ id, title, minutes })) })
    );
  }

  async removeRoutine(r: Routine): Promise<void> {
    if (this.confirming() !== r.id) return this.confirming.set(r.id);
    await this.change(() => this.api.delete(`/personal/routines/${r.id}`));
  }

  async check(r: Routine, stepId: string, done: boolean): Promise<void> {
    await this.change(() => this.api.post(`/personal/routines/${r.id}/check`, { stepId, done }));
  }

  late = (t: Item): boolean => Date.parse(t.dueAt!) < Date.now();

  async tick(item: Item, isDone: boolean): Promise<void> {
    await this.change(() => this.api.patch(`/personal/items/${item.id}`, { isDone }));
  }

  async remove(item: Item): Promise<void> {
    await this.change(() => this.api.delete(`/personal/items/${item.id}`));
  }

  async addTodo(): Promise<void> {
    const dueAt = this.todoDay ? this.settings.instant(this.todoDay, '20:00') : null;
    if (await this.change(() => this.api.post('/personal/items', { kind: 'TODO', title: this.todo, dueAt }))) this.todo = this.todoDay = '';
  }

  async addToList(): Promise<void> {
    const titles = this.things.split(',').map((t) => t.trim()).filter(Boolean);
    if (await this.change(() => this.api.post('/personal/lists', { list: this.list, titles }))) this.things = '';
  }

  async addEvent(): Promise<void> {
    const startAt = this.settings.instant(this.eventDay, this.eventTime);
    if (await this.change(() => this.api.post('/personal/items', { kind: 'EVENT', title: this.event, startAt }))) this.event = '';
  }
}
