const SERVICES: Record<string, string> = { anthropic: 'Claude', openai: 'OpenAI', gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter', custom: 'Other service' };

/** The service behind a cloud model name such as "cloud/gemini/gemini-helium", or null for a model on this computer. */
export function cloudService(name?: string | null): string | null {
  return SERVICES[/^cloud\/([a-z]+)\//.exec(name ?? '')?.[1] ?? ''] ?? null;
}

export function modelLabel(name: string): string {
  const service = cloudService(name);
  return service ? `${service}: ${name.split('/').slice(2).join('/')}` : name;
}
