import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="max-w-md mx-auto mt-10 p-6 rounded-xl bg-jarvis-card border border-jarvis-border space-y-5">
      <div>
        <h1 class="text-xl font-semibold text-white">
          {{ isRegisterMode() ? 'Create Jarvis Account' : 'Sign in to Jarvis' }}
        </h1>
        <p class="text-xs text-slate-400 mt-1">Local-first authentication</p>
      </div>

      @if (error()) {
        <div class="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-200 text-xs">
          {{ error() }}
        </div>
      }

      <form (ngSubmit)="submit()" class="space-y-4">
        @if (isRegisterMode()) {
          <div>
            <label class="block text-xs text-slate-400 mb-1">Display Name</label>
            <input
              [(ngModel)]="displayName"
              name="displayName"
              required
              class="w-full px-3 py-2 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white focus:outline-none focus:border-sky-400"
            />
          </div>
        }

        <div>
          <label class="block text-xs text-slate-400 mb-1">Email</label>
          <input
            [(ngModel)]="email"
            name="email"
            type="email"
            required
            class="w-full px-3 py-2 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white focus:outline-none focus:border-sky-400"
          />
        </div>

        <div>
          <label class="block text-xs text-slate-400 mb-1">Password</label>
          <input
            [(ngModel)]="password"
            name="password"
            type="password"
            required
            class="w-full px-3 py-2 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white focus:outline-none focus:border-sky-400"
          />
        </div>

        <button
          type="submit"
          [disabled]="submitting()"
          class="w-full py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition disabled:opacity-50"
        >
          {{ submitting() ? 'Please wait...' : isRegisterMode() ? 'Create Account' : 'Sign In' }}
        </button>
      </form>

      <button
        type="button"
        (click)="isRegisterMode.set(!isRegisterMode())"
        class="text-xs text-sky-400 hover:underline"
      >
        {{ isRegisterMode() ? 'Already have an account? Sign in' : 'Need an account? Register' }}
      </button>
    </div>
  `,
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  email = '';
  password = '';
  displayName = '';
  readonly isRegisterMode = signal(false);
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  submit(): void {
    this.submitting.set(true);
    this.error.set(null);
    const req$ = this.isRegisterMode()
      ? this.auth.register(this.email, this.password, this.displayName)
      : this.auth.login(this.email, this.password);

    req$.subscribe({
      next: () => {
        this.submitting.set(false);
        this.router.navigate(['/dashboard']);
      },
      error: (err) => {
        this.submitting.set(false);
        this.error.set(err?.error?.error?.message || 'Authentication failed.');
      },
    });
  }
}
