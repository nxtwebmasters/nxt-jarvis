import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';

export interface Approval {
  id: string;
  description: string;
}

/** Understands a plain "yes" or "no" to a pending question. */
export function yesOrNo(text: string): 'approve' | 'reject' | null {
  const reply = text.toLowerCase().replace(/[^a-z' ]/g, '').trim();
  if (/^(yes|yeah|yep|yup|sure|okay|ok|of course|absolutely|confirm|approve|go ahead|go for it|do it|please do)( (please|sure|confirm|approve|go ahead|go for it|do it|do that|please do|thanks|thank you|jarvis))*$/.test(reply)) return 'approve';
  if (/^(no|nope|nah|not now|cancel|reject|don't)( (thanks|thank you|cancel|don't|do that|it|that|not now|jarvis))*$/.test(reply)) return 'reject';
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
