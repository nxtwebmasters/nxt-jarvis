import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  timezone: string;
}

interface AuthResponse {
  success: boolean;
  data: {
    user: AuthUser;
    accessToken: string;
    refreshToken: string;
  };
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  readonly currentUser = signal<AuthUser | null>(null);

  login(email: string, password: string) {
    return this.http.post<AuthResponse>(`${environment.apiBaseUrl}/auth/login`, { email, password }).pipe(
      tap((res) => {
        if (res.success) {
          localStorage.setItem('jarvis_access_token', res.data.accessToken);
          localStorage.setItem('jarvis_refresh_token', res.data.refreshToken);
          this.currentUser.set(res.data.user);
        }
      })
    );
  }

  register(email: string, password: string, displayName: string) {
    return this.http
      .post<AuthResponse>(`${environment.apiBaseUrl}/auth/register`, {
        email,
        password,
        displayName,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
      .pipe(
        tap((res) => {
          if (res.success) {
            localStorage.setItem('jarvis_access_token', res.data.accessToken);
            localStorage.setItem('jarvis_refresh_token', res.data.refreshToken);
            this.currentUser.set(res.data.user);
          }
        })
      );
  }
}
