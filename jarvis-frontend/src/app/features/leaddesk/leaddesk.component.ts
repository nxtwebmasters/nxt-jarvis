import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LeadDeskUiService } from '../../core/services/leaddesk.service';

@Component({
  selector: 'app-leaddesk',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="max-w-6xl mx-auto space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold text-white">LeadDesk Integration</h1>
          <p class="text-sm text-slate-400 mt-1">
            Authoritative system of record &bull; Live API pass-through (zero local task duplication)
          </p>
        </div>
        <button
          (click)="refresh()"
          class="px-4 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 text-sm"
        >
          Refresh LeadDesk
        </button>
      </div>

      <!-- Connection Configuration -->
      <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-semibold text-white">LeadDesk Service Connection</h2>
          @if (status(); as s) {
            <span
              class="text-xs px-2.5 py-0.5 rounded-full border"
              [class]="s.authenticated ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' : 'bg-amber-500/10 text-amber-300 border-amber-500/30'"
            >
              {{ s.authenticated ? 'Connected & Authenticated' : s.reachable ? 'Reachable (Token Needed)' : 'Offline' }}
            </span>
          }
        </div>

        <form (ngSubmit)="saveConfig()" class="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            [(ngModel)]="apiUrl"
            name="apiUrl"
            placeholder="http://localhost:4000/api/v1"
            class="px-3 py-2 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white"
          />
          <input
            [(ngModel)]="extensionToken"
            name="extensionToken"
            type="password"
            placeholder="LeadDesk Extension Token (ldext_...)"
            required
            class="px-3 py-2 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white"
          />
          <input
            [(ngModel)]="orgId"
            name="orgId"
            placeholder="Organization UUID (optional)"
            class="px-3 py-2 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white"
          />
          <button
            type="submit"
            class="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm"
          >
            Save &amp; Verify
          </button>
        </form>
      </div>

      @if (error()) {
        <div class="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-200 text-xs">
          {{ error() }}
        </div>
      }

      <!-- Quick Create Task in LeadDesk -->
      <form (ngSubmit)="createTask()" class="p-4 rounded-xl bg-jarvis-card border border-jarvis-border flex flex-col sm:flex-row gap-3">
        <input
          [(ngModel)]="newTaskTitle"
          name="newTaskTitle"
          placeholder="Create a real task directly in LeadDesk..."
          required
          class="flex-1 px-3 py-2 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white"
        />
        <select
          [(ngModel)]="newTaskPriority"
          name="newTaskPriority"
          class="px-3 py-2 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white"
        >
          <option value="LOW">LOW</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="HIGH">HIGH</option>
          <option value="URGENT">URGENT</option>
        </select>
        <button
          type="submit"
          class="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm"
        >
          Add to LeadDesk
        </button>
      </form>

      <!-- Live Tasks & FollowUps -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border space-y-3">
          <h2 class="text-sm font-semibold text-white">Tasks ({{ tasks().length }})</h2>
          <div class="space-y-2 max-h-96 overflow-y-auto">
            @for (t of tasks(); track t.id) {
              <div class="p-3 rounded-lg bg-jarvis-bg border border-jarvis-border flex items-center justify-between gap-2">
                <div>
                  <div class="text-sm text-white font-medium">{{ t.title }}</div>
                  <div class="text-xs text-slate-400">{{ t.status }} &bull; {{ t.priority }}</div>
                </div>
                @if (t.dueAt) {
                  <span class="text-xs text-slate-500">{{ t.dueAt | date:'shortDate' }}</span>
                }
              </div>
            } @empty {
              <div class="text-xs text-slate-400">No tasks loaded.</div>
            }
          </div>
        </div>

        <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border space-y-3">
          <h2 class="text-sm font-semibold text-white">Follow-Ups ({{ followUps().length }})</h2>
          <div class="space-y-2 max-h-96 overflow-y-auto">
            @for (f of followUps(); track f.id) {
              <div class="p-3 rounded-lg bg-jarvis-bg border border-jarvis-border">
                <div class="text-sm text-white font-medium">{{ f.subject }}</div>
                <div class="text-xs text-slate-400">{{ f.contactName }} &bull; {{ f.status }}</div>
              </div>
            } @empty {
              <div class="text-xs text-slate-400">No follow-ups loaded.</div>
            }
          </div>
        </div>
      </div>
    </div>
  `,
})
export class LeadDeskComponent implements OnInit {
  private readonly ld = inject(LeadDeskUiService);

  readonly status = signal<any>(null);
  readonly tasks = signal<any[]>([]);
  readonly followUps = signal<any[]>([]);
  readonly error = signal<string | null>(null);

  apiUrl = 'http://localhost:4000/api/v1';
  extensionToken = '';
  orgId = '';
  newTaskTitle = '';
  newTaskPriority = 'HIGH';

  ngOnInit(): void {
    this.refresh();
  }

  refresh(): void {
    this.error.set(null);
    this.ld.getStatus().subscribe({
      next: (res) => {
        this.status.set(res.data);
        if (res.data?.authenticated) {
          this.loadData();
        }
      },
      error: (err) => this.error.set(err?.error?.error?.message || 'Sign in to check LeadDesk status.'),
    });
  }

  loadData(): void {
    this.ld.listTasks().subscribe({ next: (res) => this.tasks.set(res.data.tasks || []), error: () => {} });
    this.ld.listFollowUps().subscribe({ next: (res) => this.followUps.set(res.data.followUps || []), error: () => {} });
  }

  saveConfig(): void {
    this.error.set(null);
    this.ld
      .saveConfig({
        apiUrl: this.apiUrl || undefined,
        extensionToken: this.extensionToken,
        orgId: this.orgId || undefined,
      })
      .subscribe({
        next: (res) => {
          this.status.set(res.data);
          this.extensionToken = '';
          if (res.data?.authenticated) this.loadData();
        },
        error: (err) => this.error.set(err?.error?.error?.message || 'Failed to save LeadDesk config.'),
      });
  }

  createTask(): void {
    if (!this.newTaskTitle.trim()) return;
    this.ld.createTask({ title: this.newTaskTitle.trim(), priority: this.newTaskPriority }).subscribe({
      next: () => {
        this.newTaskTitle = '';
        this.loadData();
      },
      error: (err) => this.error.set(err?.error?.error?.message || 'Failed to create task in LeadDesk.'),
    });
  }
}
