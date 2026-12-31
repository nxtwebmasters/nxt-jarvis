import { AppError } from '../../common/errors/app-error';
import { LeadDeskCredentials } from './leaddesk.types';

export class LeadDeskClient {
  constructor(private readonly creds: LeadDeskCredentials) {}

  async request<T = any>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown
  ): Promise<T> {
    const url = `${this.creds.apiUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-extension-token': this.creds.extensionToken,
    };
    if (this.creds.orgId) {
      headers['x-org-id'] = this.creds.orgId;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);

    try {
      const res = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      const json = (await res.json().catch(() => ({}))) as any;
      if (!res.ok) {
        const msg = json?.error?.message || json?.message || `LeadDesk API error (${res.status})`;
        throw new AppError('LEADDESK_API_ERROR', msg, res.status >= 500 ? 502 : res.status, json);
      }
      return (json?.data ?? json) as T;
    } catch (err: any) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        'LEADDESK_UNREACHABLE',
        err?.name === 'AbortError' ? 'LeadDesk API timed out.' : err?.message ?? 'LeadDesk unreachable.',
        503
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
