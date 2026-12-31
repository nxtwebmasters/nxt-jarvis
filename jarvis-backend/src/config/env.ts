import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4100),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://jarvis:jarvis_dev_password_change_me@localhost:5433/jarvis_db?schema=public'),
  REDIS_URL: z.string().optional(),
  CORS_ORIGIN: z.string().default('http://localhost:4300'),
  JWT_ACCESS_SECRET: z.string().min(16).default('jarvis_dev_access_secret_change_in_production_32chars'),
  JWT_REFRESH_SECRET: z.string().min(16).default('jarvis_dev_refresh_secret_change_in_production_32chars'),
  JWT_ACCESS_EXPIRY: z.string().default('15m'),
  JWT_REFRESH_EXPIRY: z.string().default('30d'),
  ENCRYPTION_KEY: z.string().min(16).default('jarvis_dev_32byte_encryption_key_00'),
  JARVIS_AI_URL: z.string().url().default('http://localhost:8100'),
  JARVIS_VOICE_URL: z.string().url().default('http://localhost:8200'),
  LEADDESK_API_URL: z.string().default('http://localhost:4000/api/v1'),
  LEADDESK_EXTENSION_TOKEN: z.string().optional(),
  LEADDESK_ORG_ID: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration');
}

export const env = parsed.data;
