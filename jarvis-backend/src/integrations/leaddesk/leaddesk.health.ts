import { env } from '../../config/env';
import { LeadDeskAuth } from './leaddesk.auth';
import { LeadDeskClient } from './leaddesk.client';

/** Checks the LeadDesk this user configured, falling back to the default address. */
export async function checkLeadDeskHealth(userId: string) {
  const start = Date.now();
  const creds = await LeadDeskAuth.getCredentials(userId).catch(() => null);
  const apiUrl = (creds?.apiUrl ?? env.LEADDESK_API_URL).replace(/\/$/, '');
  try {
    const res = await fetch(`${apiUrl}/health`, { signal: AbortSignal.timeout(5_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (err: any) {
    return {
      reachable: false,
      authenticated: false,
      latencyMs: Date.now() - start,
      error: `LeadDesk is not reachable at ${apiUrl} (${err?.message ?? 'no response'}).`,
    };
  }

  const latencyMs = Date.now() - start;
  if (!creds) return { reachable: true, authenticated: false, latencyMs, error: 'No extension token has been saved.' };
  try {
    const me = await new LeadDeskClient(creds).request('GET', '/auth/me');
    return { reachable: true, authenticated: true, latencyMs, user: me?.user ?? me };
  } catch (err: any) {
    return { reachable: true, authenticated: false, latencyMs, error: err?.message ?? 'The token was not accepted.' };
  }
}
