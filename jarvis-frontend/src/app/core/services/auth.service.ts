import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  timezone: string;
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

const ACCESS = 'jarvis_access_token';
const REFRESH = 'jarvis_refresh_token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  // Bypasses the interceptor, which itself depends on this service.
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly router = inject(Router);
  private readonly base = `${environment.apiBaseUrl}/auth`;
  private refreshing: Promise<string | null> | null = null;

  readonly accessToken = signal<string | null>(localStorage.getItem(ACCESS));
  readonly signedIn = computed(() => this.accessToken() !== null);

  login(email: string, password: string): Promise<void> {
    return this.authenticate('login', { email, password });
  }

  register(email: string, password: string, displayName: string): Promise<void> {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return this.authenticate('register', { email, password, displayName, timezone });
  }

  /** Renews the session. Returns null when the user has to sign in again. */
  refresh(): Promise<string | null> {
    // Refresh tokens work once, so simultaneous requests, including other tabs, must share one renewal.
    this.refreshing ??= this.withLock(() => this.renew()).finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  async logout(): Promise<void> {
    const refreshToken = localStorage.getItem(REFRESH);
    this.clear();
    if (refreshToken) {
      await firstValueFrom(this.http.post(`${this.base}/logout`, { refreshToken })).catch(() => undefined);
    }
    await this.router.navigate(['/login']);
  }

  private async authenticate(path: 'login' | 'register', body: unknown): Promise<void> {
    const res = await firstValueFrom(this.http.post<{ data: Tokens }>(`${this.base}/${path}`, body));
    this.store(res.data);
  }

  private withLock<T>(work: () => Promise<T>): Promise<T> {
    return navigator.locks ? (navigator.locks.request('jarvis-refresh', work) as Promise<T>) : work();
  }

  private async renew(): Promise<string | null> {
    const stored = localStorage.getItem(ACCESS);
    if (stored && stored !== this.accessToken()) {
      // Another tab has already renewed the session.
      this.accessToken.set(stored);
      return stored;
    }
    const refreshToken = localStorage.getItem(REFRESH);
    if (!refreshToken) return this.expire();
    try {
      const res = await firstValueFrom(this.http.post<{ data: Tokens }>(`${this.base}/refresh`, { refreshToken }));
      this.store(res.data);
      return res.data.accessToken;
    } catch (err: any) {
      // Stay signed in when the server is merely unreachable.
      return err?.status === 401 ? this.expire() : null;
    }
  }

  private expire(): null {
    this.clear();
    void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
    return null;
  }

  private store(tokens: Tokens): void {
    localStorage.setItem(REFRESH, tokens.refreshToken);
    localStorage.setItem(ACCESS, tokens.accessToken);
    this.accessToken.set(tokens.accessToken);
  }

  private clear(): void {
    localStorage.removeItem(ACCESS);
    localStorage.removeItem(REFRESH);
    this.accessToken.set(null);
  }
}
