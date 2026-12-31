import { env } from '../../config/env';
import { LeadDeskAuth } from './leaddesk.auth';
import { LeadDeskClient } from './leaddesk.client';

export async function checkLeadDeskHealth(userId?: string) {
  const start = Date.now();
  try {
    const res = await fetch(`${env.LEADDESK_API_URL.replace(/\/$/, '')}/health`);
    const latencyMs = Date.now() - start;
    if (!res.ok) {
      return { reachable: false, authenticated: false, latencyMs, error: `HTTP ${res.status}` };
    }

    if (!userId) {
      return { reachable: true, authenticated: false, latencyMs };
    }

    try {
      const creds = await LeadDeskAuth.getCredentials(userId);
      const client = new LeadDeskClient(creds);
      const me = await client.request('GET', '/auth/me');
      return { reachable: true, authenticated: true, latencyMs, user: me?.user ?? me };
    } catch (authErr: any) {
      return {
        reachable: true,
        authenticated: false,
        latencyMs,
        error: authErr?.message ?? 'Credentials not configured',
      };
    }
  } catch (err: any) {
    return {
      reachable: false,
      authenticated: false,
      latencyMs: Date.now() - start,
      error: err?.message ?? 'LeadDesk unreachable',
    };
  }
}
