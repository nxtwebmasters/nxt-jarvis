import { Component, inject, input, output, signal } from '@angular/core';
import { Approval, ApprovalsService } from '../core/services/approvals.service';

@Component({
  selector: 'app-approval',
  standalone: true,
  template: `
    <div class="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
      <p class="whitespace-pre-line text-amber-100">{{ approval().description }}</p>
      @if (error()) {
        <p class="mt-2 text-xs text-rose-300" role="alert">{{ error() }}</p>
      }
      <div class="mt-3 flex gap-2">
        <button class="btn btn-primary btn-small" [disabled]="busy()" (click)="answer('approve')">Confirm</button>
        <button class="btn btn-small" [disabled]="busy()" (click)="answer('reject')">Cancel</button>
      </div>
    </div>
  `,
})
export class ApprovalCardComponent {
  private readonly approvals = inject(ApprovalsService);
  readonly approval = input.required<Approval>();
  readonly resolved = output<string>();
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  async answer(decision: 'approve' | 'reject'): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      this.resolved.emit(await this.approvals.resolve(this.approval().id, decision));
    } catch (err: any) {
      this.error.set(err.message);
    } finally {
      this.busy.set(false);
    }
  }
}
