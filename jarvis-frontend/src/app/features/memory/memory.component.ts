import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MemoryItem, MemoryService } from '../../core/services/memory.service';

@Component({
  selector: 'app-memory',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="max-w-5xl mx-auto space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold text-white">Personal Memory</h1>
          <p class="text-sm text-slate-400 mt-1">
            Inspectable, local-first semantic memory &bull; No secrets or duplicated LeadDesk tasks
          </p>
        </div>
        <div class="flex gap-2">
          <input
            [(ngModel)]="searchQuery"
            placeholder="Semantic / keyword search..."
            class="px-3 py-2 rounded-lg bg-jarvis-card border border-jarvis-border text-sm text-white focus:outline-none focus:border-sky-400"
          />
          <button
            (click)="runSearch()"
            class="px-4 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 text-sm"
          >
            Search
          </button>
        </div>
      </div>

      <!-- Add Memory -->
      <form (ngSubmit)="addMemory()" class="p-4 rounded-xl bg-jarvis-card border border-jarvis-border flex flex-col sm:flex-row gap-3">
        <select
          [(ngModel)]="newCategory"
          name="category"
          class="px-3 py-2 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white"
        >
          <option value="LONG_TERM">Long-Term</option>
          <option value="PROJECT">Project</option>
          <option value="SHORT_TERM">Short-Term</option>
        </select>
        <input
          [(ngModel)]="newContent"
          name="content"
          placeholder="e.g. I prefer important architecture work scheduled in the morning."
          required
          class="flex-1 px-3 py-2 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white focus:outline-none focus:border-sky-400"
        />
        <button
          type="submit"
          class="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm"
        >
          Save Memory
        </button>
      </form>

      @if (error()) {
        <div class="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-200 text-xs">
          {{ error() }}
        </div>
      }

      @if (searchMode()) {
        <div class="text-xs text-slate-400">
          Search mode: <span class="text-sky-300">{{ searchMode() }}</span>
          <button (click)="loadAll()" class="ml-3 text-sky-400 hover:underline">Clear search</button>
        </div>
      }

      <div class="space-y-3">
        @for (m of memories(); track m.id) {
          <div class="p-4 rounded-xl bg-jarvis-card border border-jarvis-border flex items-start justify-between gap-4">
            <div class="space-y-1 flex-1">
              <div class="flex items-center gap-2 text-xs">
                <span class="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300">{{ m.category }}</span>
                <span class="text-slate-500">Importance: {{ m.importance }}</span>
                @if (m.score !== undefined) {
                  <span class="text-emerald-400">Score: {{ m.score | number:'1.2-2' }}</span>
                }
              </div>
              <p class="text-sm text-slate-200">{{ m.content }}</p>
            </div>
            <button
              (click)="deleteMemory(m.id)"
              class="text-xs px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30"
            >
              Delete
            </button>
          </div>
        } @empty {
          <div class="p-6 rounded-xl bg-jarvis-card border border-jarvis-border text-sm text-slate-400 text-center">
            No memories stored yet.
          </div>
        }
      </div>
    </div>
  `,
})
export class MemoryComponent implements OnInit {
  private readonly memoryService = inject(MemoryService);

  readonly memories = signal<MemoryItem[]>([]);
  readonly searchMode = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  searchQuery = '';
  newCategory = 'LONG_TERM';
  newContent = '';

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.searchMode.set(null);
    this.memoryService.list().subscribe({
      next: (res) => this.memories.set(res.data.memories),
      error: (err) => this.error.set(err?.error?.error?.message || 'Sign in to view personal memory.'),
    });
  }

  runSearch(): void {
    if (!this.searchQuery.trim()) {
      this.loadAll();
      return;
    }
    this.memoryService.search(this.searchQuery.trim()).subscribe({
      next: (res) => {
        this.searchMode.set(res.data.mode);
        this.memories.set(res.data.results);
      },
      error: (err) => this.error.set(err?.error?.error?.message || 'Search failed.'),
    });
  }

  addMemory(): void {
    if (!this.newContent.trim()) return;
    this.error.set(null);
    this.memoryService.create({ category: this.newCategory, content: this.newContent, importance: 0.8 }).subscribe({
      next: () => {
        this.newContent = '';
        this.loadAll();
      },
      error: (err) => this.error.set(err?.error?.error?.message || 'Failed to save memory.'),
    });
  }

  deleteMemory(id: string): void {
    this.memoryService.remove(id).subscribe({
      next: () => this.loadAll(),
    });
  }
}
