import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Page } from '../../shared/page';

@Component({
  selector: 'app-memory',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="page">
      <div>
        <h1 class="page-title">Memory</h1>
        <p class="page-note">What Jarvis knows about you. Tell it more by saying "Remember that…". Do not store passwords here.</p>
      </div>
      @if (error()) { <div class="alert" role="alert">{{ error() }}</div> }
      @if (notice()) { <div class="notice">{{ notice() }}</div> }

      <form class="card flex flex-wrap items-end gap-3" (ngSubmit)="add()">
        <label class="min-w-48 flex-1"><span class="label">Remember that</span><input class="input" name="content" [(ngModel)]="content" /></label>
        <button class="btn btn-primary" [disabled]="busy() || !content.trim()">Save</button>
      </form>

      <section class="card space-y-3">
        <form class="flex gap-2" (ngSubmit)="load()">
          <input class="input" name="query" aria-label="Search memories" placeholder="Search by meaning" [(ngModel)]="query" />
          <button class="btn" [disabled]="busy()">Search</button>
          @if (query) { <button type="button" class="btn" (click)="query = ''; load()">Clear</button> }
        </form>
        @for (m of memories(); track m.id) {
          @if (editingId() === m.id) {
            <form class="flex gap-2" (ngSubmit)="save(m.id)">
              <input class="input" name="draft" aria-label="Edit memory" [(ngModel)]="draft" />
              <button class="btn btn-primary btn-small" [disabled]="busy() || !draft.trim()">Save</button>
              <button type="button" class="btn btn-small" (click)="editingId.set(null)">Cancel</button>
            </form>
          } @else {
            <div class="row">
              <span class="min-w-0 flex-1 break-words">{{ m.content }}</span>
              <button class="btn btn-small" (click)="draft = m.content; editingId.set(m.id)">Edit</button>
              <button class="btn btn-small" (click)="remove(m)">Forget</button>
            </div>
          }
        } @empty {
          <p class="empty">{{ query ? 'No matching memories.' : 'Nothing saved yet.' }}</p>
        }
      </section>
    </div>
  `,
})
export class MemoryComponent extends Page implements OnInit {
  readonly memories = signal<any[]>([]);
  readonly editingId = signal<string | null>(null);
  content = '';
  query = '';
  draft = '';

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    await this.run(() => this.fetch());
  }

  private async fetch(): Promise<void> {
    const query = this.query.trim();
    const data = query ? await this.api.get('/memory/search', { query }) : await this.api.get('/memory');
    this.memories.set(data.memories ?? data.results);
  }

  async add(): Promise<void> {
    const ok = await this.run(async () => {
      await this.api.post('/memory', { content: this.content.trim(), source: 'Memory page' });
      await this.fetch();
    }, 'Saved.');
    if (ok) this.content = '';
  }

  async save(id: string): Promise<void> {
    await this.run(async () => {
      await this.api.patch(`/memory/${id}`, { content: this.draft.trim() });
      this.editingId.set(null);
      await this.fetch();
    });
  }

  async remove(m: any): Promise<void> {
    if (!confirm(`Forget "${m.content}"?`)) return;
    await this.run(async () => {
      await this.api.delete(`/memory/${m.id}`);
      await this.fetch();
    });
  }
}
