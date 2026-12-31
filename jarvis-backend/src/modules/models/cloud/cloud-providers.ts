import Anthropic from '@anthropic-ai/sdk';
import { AppError } from '../../../common/errors/app-error';
import { AIMessage, AIRequest, AIResponseChunk, AIToolCall } from '../ai-provider.interface';

export const CLOUD_PROVIDER_IDS = ['anthropic', 'openai', 'gemini', 'groq', 'openrouter', 'custom'] as const;
export type CloudProviderId = (typeof CLOUD_PROVIDER_IDS)[number];

interface ProviderInfo {
  label: string;
  api: 'anthropic' | 'responses' | 'chat';
  baseUrl?: string;
  /** Where the user creates a key. */
  keyUrl?: string;
  /** Suggested models, best first. Only offered when the account really has them. */
  suggested: string[];
  /** Which of the listed models can hold a text conversation. */
  chat?: RegExp;
  notChat?: RegExp;
  /** Asks for short thinking, so that spoken answers start quickly. */
  effort?: string;
  /** A request that fails when the key is wrong, for providers whose model list is public. */
  keyCheck?: string;
}

export const CLOUD_PROVIDERS: Record<CloudProviderId, ProviderInfo> = {
  anthropic: {
    label: 'Claude',
    api: 'anthropic',
    keyUrl: 'https://platform.claude.com/settings/keys',
    suggested: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'],
  },
  openai: {
    label: 'OpenAI',
    api: 'responses',
    baseUrl: 'https://api.openai.com/v1',
    keyUrl: 'https://platform.openai.com/api-keys',
    suggested: ['gpt-6.3-astra'],
    chat: /^(?:gpt-|o\d|chatgpt-)/,
    notChat: /audio|realtime|image|transcribe|tts|search|embed|instruct|moderation/,
    effort: 'low',
  },
  gemini: {
    label: 'Gemini',
    api: 'chat',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyUrl: 'https://aistudio.google.com/apikey',
    suggested: ['gemini-helium', 'gemini-3-flash'],
    chat: /^gemini-/,
    notChat: /embed|image|tts|audio|live|omni|video/,
    effort: 'low',
  },
  groq: {
    label: 'Groq',
    api: 'chat',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyUrl: 'https://console.groq.com/keys',
    suggested: [],
    notChat: /whisper|tts|guard|embed/,
  },
  openrouter: {
    label: 'OpenRouter',
    api: 'chat',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyUrl: 'https://openrouter.ai/keys',
    suggested: [],
    keyCheck: '/key',
  },
  custom: { label: 'Other service', api: 'chat', suggested: [] },
};

export interface CloudAccount {
  id: CloudProviderId;
  apiKey?: string;
  baseUrl?: string;
  model: string;
}

/** Cloud models are named "cloud/<provider>/<model>", so they can never be confused with an Ollama model. */
export const cloudModelName = (id: CloudProviderId, model: string) => `cloud/${id}/${model}`;

export function parseCloudModel(name?: string | null): { id: CloudProviderId; model: string } | null {
  const [, id, model] = /^cloud\/([a-z]+)\/(.+)$/.exec(name ?? '') ?? [];
  return CLOUD_PROVIDER_IDS.includes(id as CloudProviderId) ? { id: id as CloudProviderId, model } : null;
}

/** Turns a provider's refusal into something the user can act on, without ever repeating the key. */
export function providerError(account: Pick<CloudAccount, 'id' | 'apiKey'>, status: number | undefined, detail = ''): AppError {
  const { label } = CLOUD_PROVIDERS[account.id];
  const safe = (account.apiKey ? detail.split(account.apiKey).join('…') : detail).replace(/\s+/g, ' ').trim().slice(0, 200);
  const invalidKey = status === 401 || status === 403 || (status === 400 && /api key/i.test(detail));
  const message = invalidKey
    ? `${label} did not accept the key.`
    : status === 402 || /credit balance|quota|billing/i.test(detail)
      ? `${label} says the account has no credit or quota left.`
      : status === 429
        ? `${label} is limiting requests right now.`
        : status === 404
          ? `${label} does not offer that model to this account.`
          : status && status < 500
            ? `${label} refused the request${safe ? `: ${safe}` : '.'}`
            : status
              ? `${label} is having problems right now.`
              : `${label} could not be reached.`;
  return new AppError('AI_CLOUD_ERROR', message, 502);
}

const IDLE_MS = 45_000;

/** Aborts when the caller stops, or when nothing has arrived for a while. */
function watchdog(external?: AbortSignal) {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const stop = () => controller.abort();
  external?.addEventListener('abort', stop, { once: true });
  if (external?.aborted) stop();
  return {
    signal: controller.signal,
    alive: () => {
      clearTimeout(timer);
      timer = setTimeout(stop, IDLE_MS);
    },
    end: () => {
      clearTimeout(timer);
      external?.removeEventListener('abort', stop);
    },
  };
}

/** Provider APIs want a conversation that starts with the user and has no empty messages. */
function split(messages: AIMessage[]) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const turns = messages.filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim()) as Array<{
    role: 'user' | 'assistant';
    content: string;
  }>;
  return { system, turns: turns.slice(Math.max(0, turns.findIndex((m) => m.role === 'user'))) };
}

const functionsOf = (tools: AIRequest['tools'] = []) =>
  tools.map((t) => t.function as { name: string; description: string; parameters: Record<string, unknown> });

function parseArguments(json: string): Record<string, unknown> {
  try {
    const value = JSON.parse(json || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    // The tool's own schema then rejects the missing details, so nothing runs on half an instruction.
    return {};
  }
}

// ---------------------------------------------------------------- Claude

const claude = (account: CloudAccount) =>
  new Anthropic({ apiKey: account.apiKey, authToken: null, baseURL: account.baseUrl, maxRetries: 1 });
const NO_EFFORT = /claude-3|haiku-4|sonnet-4-5|sonnet-4-2|opus-4-[012]/;
// If a safety filter declines a harmless request, Claude's own API retries it on another Claude model.
const REFUSAL_FALLBACK = /^claude-(?:fable-5-[12]|opus-5(?:-[56])?|sonnet-5-[56])$/;

async function* generateClaude(account: CloudAccount, request: AIRequest, signal: AbortSignal, alive: () => void): AsyncIterable<AIResponseChunk> {
  const { system, turns } = split(request.messages);
  const tools = functionsOf(request.tools);
  const stream = claude(account).beta.messages.stream(
    {
      model: account.model,
      max_tokens: 16_000,
      system,
      messages: turns,
      ...(NO_EFFORT.test(account.model) ? {} : { output_config: { effort: 'low' as const } }),
      ...(tools.length
        ? { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters as any, eager_input_streaming: true })) }
        : {}),
      ...(REFUSAL_FALLBACK.test(account.model)
        ? { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const }
        : {}),
    },
    { signal }
  );
  for await (const event of stream) {
    alive();
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') yield { content: event.delta.text, done: false };
  }
  const message = await stream.finalMessage();
  if (message.stop_reason === 'refusal') throw new AppError('AI_CLOUD_REFUSED', 'Claude declined to answer that.', 422);
  const toolCalls: AIToolCall[] =
    message.stop_reason === 'tool_use'
      ? message.content.flatMap((b) => (b.type === 'tool_use' ? [{ id: b.id, name: b.name, arguments: b.input as Record<string, unknown> }] : []))
      : [];
  yield { content: '', done: true, model: message.model, toolCalls };
}

// ---------------------------------------------------------------- OpenAI and compatible services

async function request(account: CloudAccount, path: string, init: RequestInit = {}): Promise<globalThis.Response> {
  const base = (account.baseUrl ?? CLOUD_PROVIDERS[account.id].baseUrl ?? '').replace(/\/+$/, '');
  const res = await fetch(base + path, {
    ...init,
    // A redirect could carry the key to another server.
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', ...(account.apiKey ? { Authorization: `Bearer ${account.apiKey}` } : {}) },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let detail = text;
    try {
      const body = JSON.parse(text);
      detail = String((Array.isArray(body) ? body[0] : body)?.error?.message ?? '');
    } catch {
      // Not JSON: usually an HTML error page, which would not help anyone.
      detail = '';
    }
    throw Object.assign(providerError(account, res.status, detail), {
      unknownEffort: res.status === 400 && /reasoning|effort|thinking/i.test(detail),
    });
  }
  return res;
}

async function* serverEvents(res: globalThis.Response, alive: () => void): AsyncIterable<any> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    alive();
    buffer += decoder.decode(part, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const data = line.startsWith('data:') ? line.slice(5).trim() : '';
      if (data && data !== '[DONE]') yield JSON.parse(data);
    }
  }
}

/** Not every model lets you choose how long it thinks; those that do not are simply asked again without it. */
async function post(account: CloudAccount, path: string, body: object, effort: object, signal: AbortSignal) {
  const send = (extra: object) => request(account, path, { method: 'POST', body: JSON.stringify({ ...body, ...extra }), signal });
  try {
    return await send(effort);
  } catch (err: any) {
    if (!err?.unknownEffort || !Object.keys(effort).length) throw err;
    return send({});
  }
}

async function* generateResponses(account: CloudAccount, req: AIRequest, signal: AbortSignal, alive: () => void): AsyncIterable<AIResponseChunk> {
  const { system, turns } = split(req.messages);
  const { effort } = CLOUD_PROVIDERS[account.id];
  const res = await post(
    account,
    '/responses',
    {
      model: account.model,
      instructions: system,
      input: turns,
      stream: true,
      store: false,
      ...(req.tools?.length ? { tools: functionsOf(req.tools).map((t) => ({ type: 'function', ...t, strict: false })) } : {}),
    },
    effort ? { reasoning: { effort } } : {},
    signal
  );
  const toolCalls: AIToolCall[] = [];
  let model: string | undefined;
  let finished = false;
  for await (const event of serverEvents(res, alive)) {
    if (event.type === 'response.output_text.delta' || event.type === 'response.refusal.delta') yield { content: event.delta, done: false };
    else if (event.type === 'response.output_item.done' && event.item?.type === 'function_call') {
      toolCalls.push({ id: event.item.call_id, name: event.item.name, arguments: parseArguments(event.item.arguments) });
    } else if (event.type === 'response.failed' || event.type === 'error') {
      throw providerError(account, 500, event.response?.error?.message ?? event.message);
    } else if (event.type === 'response.completed' || event.type === 'response.incomplete') {
      model = event.response?.model;
      finished = event.type === 'response.completed';
    }
  }
  yield { content: '', done: true, model, toolCalls: finished ? toolCalls : [] };
}

async function* generateChat(account: CloudAccount, req: AIRequest, signal: AbortSignal, alive: () => void): AsyncIterable<AIResponseChunk> {
  const { system, turns } = split(req.messages);
  const { effort } = CLOUD_PROVIDERS[account.id];
  const res = await post(
    account,
    '/chat/completions',
    {
      model: account.model,
      messages: [{ role: 'system', content: system }, ...turns],
      stream: true,
      ...(req.tools?.length ? { tools: functionsOf(req.tools).map((f) => ({ type: 'function', function: f })), tool_choice: 'auto' } : {}),
    },
    effort ? { reasoning_effort: effort } : {},
    signal
  );
  const calls: Array<{ key: unknown; id?: string; name: string; json: string }> = [];
  let model: string | undefined;
  let cutOff = false;
  for await (const event of serverEvents(res, alive)) {
    if (event.error) throw providerError(account, 500, event.error.message);
    model = event.model ?? model;
    const choice = event.choices?.[0];
    if (choice?.finish_reason === 'length') cutOff = true;
    if (choice?.delta?.content) yield { content: choice.delta.content, done: false };
    for (const part of choice?.delta?.tool_calls ?? []) {
      // Some services leave out the index and send each call whole.
      const key = part.index ?? part.id;
      let call = calls.find((c) => c.key === key && (!part.id || !c.id || c.id === part.id));
      if (!call) calls.push((call = { key, id: part.id, name: '', json: '' }));
      call.name ||= part.function?.name ?? '';
      call.json += part.function?.arguments ?? '';
    }
  }
  yield {
    content: '',
    done: true,
    model,
    toolCalls: cutOff ? [] : calls.map((c) => ({ id: c.id, name: c.name, arguments: parseArguments(c.json) })),
  };
}

function explain(account: CloudAccount, err: any): Error {
  if (err instanceof AppError) return err;
  if (err instanceof Anthropic.APIConnectionError) return providerError(account, undefined);
  if (err instanceof Anthropic.APIError) return providerError(account, err.status, (err.error as any)?.error?.message ?? '');
  return providerError(account, undefined);
}

const GENERATORS = { anthropic: generateClaude, responses: generateResponses, chat: generateChat };

export async function* generateCloud(account: CloudAccount, req: AIRequest): AsyncIterable<AIResponseChunk> {
  const started = Date.now();
  const watch = watchdog(req.signal);
  watch.alive();
  try {
    for await (const chunk of GENERATORS[CLOUD_PROVIDERS[account.id].api](account, req, watch.signal, watch.alive)) {
      yield chunk.done ? { ...chunk, latencyMs: Date.now() - started } : chunk;
    }
  } catch (err) {
    if (req.signal?.aborted) throw new AppError('AI_TIMEOUT_OR_CANCELLED', 'The request was cancelled.', 499);
    throw explain(account, err);
  } finally {
    watch.end();
  }
}

/** The account's chat models, suggested ones first. Fails when the key is not accepted. */
export async function listCloudModels(account: CloudAccount): Promise<string[]> {
  const info = CLOUD_PROVIDERS[account.id];
  const signal = AbortSignal.timeout(20_000);
  try {
    let names: string[] = [];
    if (info.api === 'anthropic') {
      for await (const model of claude(account).models.list({ limit: 100 }, { signal })) names.push(model.id);
    } else {
      if (info.keyCheck) await request(account, info.keyCheck, { signal });
      const body = (await (await request(account, '/models', { signal })).json()) as any;
      names = (body?.data ?? []).map((m: any) => String(m.id).replace(/^models\//, ''));
    }
    names = [...new Set(names)].filter((n) => (!info.chat || info.chat.test(n)) && !info.notChat?.test(n));
    const suggested = info.suggested.filter((n) => names.includes(n));
    return [...suggested, ...names.filter((n) => !suggested.includes(n)).sort()];
  } catch (err) {
    throw explain(account, err);
  }
}
