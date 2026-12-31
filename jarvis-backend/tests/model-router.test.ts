import { describe, it, expect } from 'vitest';
import { ModelRouterService } from '../src/modules/models/model-router.service';

describe('ModelRouterService', () => {
  it('routes simple_chat to lightweight model when installed', () => {
    const router = new ModelRouterService();
    const res = router.resolveModel('simple_chat', ['qwen2.5:1.5b', 'qwen2.5:7b-instruct-q4_K_M']);
    expect(res.model).toBe('qwen2.5:1.5b');
    expect(res.profile).toBe('lightweight');
    expect(res.fallbackUsed).toBe(false);
  });

  it('falls back to lightweight model when reasoning model is not installed', () => {
    const router = new ModelRouterService();
    const res = router.resolveModel('daily_planning', ['qwen2.5:1.5b']);
    expect(res.model).toBe('qwen2.5:1.5b');
    expect(res.fallbackUsed).toBe(true);
  });

  it('respects explicit model override', () => {
    const router = new ModelRouterService();
    const res = router.resolveModel('code_assistance', ['qwen2.5:1.5b'], 'custom:latest');
    expect(res.model).toBe('custom:latest');
    expect(res.fallbackUsed).toBe(false);
  });
});
