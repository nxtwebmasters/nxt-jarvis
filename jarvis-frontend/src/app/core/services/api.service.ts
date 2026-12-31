import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

interface Envelope<T> {
  data: T;
}

/** Calls the Jarvis API and returns the response's data. Rejects with a readable Error. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly base = environment.apiBaseUrl;

  get<T = any>(path: string, params: Record<string, string> = {}): Promise<T> {
    return this.unwrap(this.http.get<Envelope<T>>(this.base + path, { params }));
  }
  post<T = any>(path: string, body: unknown = {}): Promise<T> {
    return this.unwrap(this.http.post<Envelope<T>>(this.base + path, body));
  }
  put<T = any>(path: string, body: unknown): Promise<T> {
    return this.unwrap(this.http.put<Envelope<T>>(this.base + path, body));
  }
  patch<T = any>(path: string, body: unknown): Promise<T> {
    return this.unwrap(this.http.patch<Envelope<T>>(this.base + path, body));
  }
  delete<T = any>(path: string): Promise<T> {
    return this.unwrap(this.http.delete<Envelope<T>>(this.base + path));
  }

  /** For streams and audio, which HttpClient does not handle well. */
  async fetch(path: string, init: RequestInit): Promise<Response> {
    const send = (token: string | null) =>
      fetch(this.base + path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
    let res = await send(this.auth.accessToken());
    if (res.status === 401) {
      const token = await this.auth.refresh();
      if (token) res = await send(token);
    }
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.error?.message ?? 'Jarvis is not responding. Check that it is running.');
    }
    return res;
  }

  private async unwrap<T>(request: Observable<Envelope<T>>): Promise<T> {
    try {
      return (await firstValueFrom(request)).data;
    } catch (err: any) {
      throw Object.assign(new Error(errorText(err)), { code: err?.error?.error?.code });
    }
  }
}

export function errorText(err: any): string {
  return (
    err?.error?.error?.message ??
    (err?.status === 0 || err?.status >= 502
      ? 'Jarvis is not responding. Check that it is running.'
      : err?.status
        ? 'Something went wrong. Please try again.'
        : (err?.message ?? 'Something went wrong. Please try again.'))
  );
}
