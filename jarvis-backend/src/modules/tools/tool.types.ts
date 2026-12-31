import { z } from 'zod';

export interface JarvisTool {
  name: string;
  category: 'leaddesk' | 'memory' | 'calendar' | 'email' | 'browser' | 'filesystem' | 'system';
  description: string;
  requiresApproval: boolean;
  timeoutMs?: number;
  inputSchema: z.ZodTypeAny;
  execute: (userId: string, args: any) => Promise<unknown>;
}
