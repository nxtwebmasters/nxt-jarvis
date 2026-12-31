import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';

export interface Approval {
  id: string;
  description: string;
}

/** Understands a plain "yes" or "no" to a pending question. */
export function yesOrNo(text: string): 'approve' | 'reject' | null {
  const reply = text.toLowerCase().replace(/[^a-z' ]/g, '').trim();
  if (/^(yes|yeah|yep|confirm|approve|go ahead|do it|yes please|yes (confirm|approve|go ahead|do it))$/.test(reply)) return 'approve';
  if (/^(no|nope|cancel|reject|don't|no thanks|no thank you|no cancel|cancel (it|that))$/.test(reply)) return 'reject';
  return null;
}

@Injectable({ providedIn: 'root' })
export class ApprovalsService {
  private readonly api = inject(ApiService);
  readonly pending = signal<Approval[]>([]);

  async refresh(): Promise<void> {
    this.pending.set((await this.api.get<{ approvals: Approval[] }>('/approvals')).approvals);
  }

  /** Returns what happened, in words for the user. */
  async resolve(id: string, answer: 'approve' | 'reject', body: unknown = {}): Promise<string> {
    const { message } = await this.api.post<{ message: string }>(`/approvals/${id}/${answer}`, body);
    this.pending.update((list) => list.filter((a) => a.id !== id));
    return message;
  }
}
