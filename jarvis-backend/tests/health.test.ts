import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

describe('System Health Endpoints', () => {
  const app = createApp();

  it('GET /api/v1/system/health/live returns alive status', async () => {
    const res = await request(app).get('/api/v1/system/health/live');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('alive');
    expect(res.body.data.service).toBe('jarvis-backend');
  });

  it('GET /api/v1/unknown returns 404 JSON error', async () => {
    const res = await request(app).get('/api/v1/unknown');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
