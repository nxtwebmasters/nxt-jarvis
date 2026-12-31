import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { errorText } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="card mx-auto mt-10 max-w-md space-y-5">
      <div>
        <h1 class="text-xl font-semibold text-white">{{ registering() ? 'Create your Jarvis account' : 'Sign in to Jarvis' }}</h1>
        <p class="page-note">Your account is stored only on this computer.</p>
      </div>
      @if (error()) {
        <div class="alert" role="alert">{{ error() }}</div>
      }
      <form (ngSubmit)="submit()" class="space-y-4">
        @if (registering()) {
          <label class="block"><span class="label">Your name</span>
            <input class="input" name="name" autocomplete="name" [(ngModel)]="displayName" required /></label>
        }
        <label class="block"><span class="label">Email</span>
          <input class="input" name="email" type="email" autocomplete="email" [(ngModel)]="email" required /></label>
        <label class="block"><span class="label">Password{{ registering() ? ' (at least 8 characters)' : '' }}</span>
          <input class="input" name="password" type="password" [attr.autocomplete]="registering() ? 'new-password' : 'current-password'" [(ngModel)]="password" required /></label>
        <button class="btn btn-primary w-full" [disabled]="busy() || !email || !password || (registering() && !displayName.trim())">
          {{ busy() ? 'Please wait…' : registering() ? 'Create account' : 'Sign in' }}
        </button>
      </form>
      @if (registering()) {
        <p class="text-xs text-slate-400">Keep this password safe: it cannot be reset by email.</p>
      }
      <button class="text-sm text-sky-400 hover:underline" (click)="registering.set(!registering())">
        {{ registering() ? 'Already have an account? Sign in' : 'New here? Create an account' }}
      </button>
    </div>
  `,
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  email = '';
  password = '';
  displayName = '';
  readonly registering = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      if (this.registering()) await this.auth.register(this.email, this.password, this.displayName.trim());
      else await this.auth.login(this.email, this.password);
      await this.router.navigateByUrl(this.route.snapshot.queryParamMap.get('returnUrl') ?? '/dashboard');
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.busy.set(false);
    }
  }
}
