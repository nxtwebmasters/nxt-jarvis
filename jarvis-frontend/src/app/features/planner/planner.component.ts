import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-planner',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="max-w-6xl mx-auto space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold text-white">Daily Planner</h1>
          <p class="text-sm text-slate-400 mt-1">
            Morning briefing, priority scheduling &amp; human-approved calendar commitments
          </p>
        </div>
        <div class="flex gap-2">
          <button
            (click)="propose()"
            class="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm"
          >
            Propose Today's Schedule
          </button>
          <button
            (click)="loadBriefing()"
            class="px-4 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 text-sm"
          >
            Refresh Briefing
          </button>
        </div>
      </div>

      @if (error()) {
        <div class="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-200 text-xs">
          {{ error() }}
        </div>
      }

      @if (briefing(); as b) {
        <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border space-y-3">
          <div class="text-xs uppercase tracking-wider text-sky-400">Morning Briefing ({{ b.date }})</div>
          <p class="text-base text-white">{{ b.summary }}</p>
          <div class="text-xs text-slate-400">
            Working Hours: {{ b.workingHours.start }} &ndash; {{ b.workingHours.end }}
          </div>
        </div>
      }

      @if (proposal(); as p) {
        <div class="p-5 rounded-xl bg-jarvis-card border border-sky-500/40 space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="text-sm font-semibold text-white">Proposed Schedule ({{ p.date }})</h2>
              <p class="text-xs text-slate-400">Status: {{ p.status }} &bull; Nothing is committed until you approve.</p>
            </div>
            @if (p.status === 'PENDING') {
              <div class="flex gap-2">
                <button
                  (click)="approve(p.approvalId)"
                  class="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs"
                >
                  Approve &amp; Commit to LeadDesk
                </button>
                <button
                  (click)="reject(p.approvalId)"
                  class="px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs"
                >
                  Reject
                </button>
              </div>
            }
          </div>

          <div class="space-y-2">
            @for (block of p.blocks; track block.taskId) {
              <div class="p-3 rounded-lg bg-jarvis-bg border border-jarvis-border flex items-center justify-between text-sm">
                <span class="text-white">{{ block.title }}</span>
                <span class="text-xs text-sky-300">
                  {{ block.startAt | date:'shortTime' }} &ndash; {{ block.endAt | date:'shortTime' }}
                </span>
              </div>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class PlannerComponent implements OnInit {
  private readonly http = inject(HttpClient);
  readonly briefing = signal<any>(null);
  readonly proposal = signal<any>(null);
  readonly error = signal<string | null>(null);

  private headers(): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${localStorage.getItem('jarvis_access_token') || ''}` });
  }

  ngOnInit(): void {
    this.loadBriefing();
  }

  loadBriefing(): void {
    this.error.set(null);
    this.http.get<any>(`${environment.apiBaseUrl}/planner/morning-briefing`, { headers: this.headers() }).subscribe({
      next: (res) => this.briefing.set(res.data),
      error: (err) => this.error.set(err?.error?.error?.message || 'Configure LeadDesk to generate daily briefing.'),
    });
  }

  propose(): void {
    this.error.set(null);
    this.http.post<any>(`${environment.apiBaseUrl}/planner/propose`, {}, { headers: this.headers() }).subscribe({
      next: (res) => this.proposal.set(res.data),
      error: (err) => this.error.set(err?.error?.error?.message || 'Failed to propose schedule.'),
    });
  }

  approve(id: string): void {
    this.http.post<any>(`${environment.apiBaseUrl}/planner/proposals/${id}/approve`, {}, { headers: this.headers() }).subscribe({
      next: () => this.proposal.update((p) => ({ ...p, status: 'APPROVED' })),
      error: (err) => this.error.set(err?.error?.error?.message || 'Approval failed.'),
    });
  }

  reject(id: string): void {
    this.http.post<any>(`${environment.apiBaseUrl}/planner/proposals/${id}/reject`, {}, { headers: this.headers() }).subscribe({
      next: () => this.proposal.update((p) => ({ ...p, status: 'REJECTED' })),
    });
  }
}
