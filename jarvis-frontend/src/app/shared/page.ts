import { inject, signal } from '@angular/core';
import { ApiService } from '../core/services/api.service';

/** Shared behaviour of pages: one busy flag, one error and one success message. */
export abstract class Page {
  protected readonly api = inject(ApiService);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  /** Runs an action, showing its error if it fails. Resolves to whether it worked. */
  protected async run(work: () => Promise<unknown>, notice?: string): Promise<boolean> {
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      await work();
      if (notice) this.notice.set(notice);
      return true;
    } catch (err: any) {
      this.error.set(err.message);
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
