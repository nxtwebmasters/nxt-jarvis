import { AppError } from '../../common/errors/app-error';
import { LeadDeskCredentials } from './leaddesk.types';

/** What a refused request was trying to do, in the user's words. */
const ACTIONS: Array<[RegExp, string, string]> = [
  [/^\/tasks/, 'see your tasks', 'change tasks'],
  [/^\/followups/, 'see your follow-ups', 'add follow-ups'],
  [/^\/calendar/, 'see your work calendar', 'add to your work calendar'],
  [/^\/reports/, 'see your weekly report', ''],
];

/** LeadDesk limits what its extension tokens may do; a new token has the same limits. */
function notPermitted(method: string, path: string, details: unknown): AppError {
  const [, read, write] = ACTIONS.find(([pattern]) => pattern.test(path)) ?? [null, 'see that', 'do that'];
  const message =
    method === 'GET'
      ? `LeadDesk does not let Jarvis's access token ${read}. Open LeadDesk itself for that.`
      : `LeadDesk does not let Jarvis's access token ${write}, so nothing was changed. Please do it in LeadDesk itself${path.startsWith('/calendar') ? ', or say "personal event" to keep it in Jarvis' : ''}.`;
  return new AppError('LEADDESK_NOT_PERMITTED', message, 403, details);
}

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
        if (res.status === 403 && /extension token does not allow/i.test(msg)) throw notPermitted(method, path, json);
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
