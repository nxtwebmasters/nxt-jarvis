import { env } from '../../config/env';
import { AppError } from '../../common/errors/app-error';
import {
  AgentRequest,
  AgentResult,
  AIHealth,
  AIProvider,
  AIRequest,
  AIResponseChunk,
  AIToolCall,
  ModelInfo,
} from './ai-provider.interface';

export class OpenJarvisProvider implements AIProvider {
  private readonly baseUrl: string;

  constructor(baseUrl = env.JARVIS_AI_URL) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async initialize(): Promise<void> {
    await this.healthCheck();
  }

  async healthCheck(): Promise<AIHealth> {
    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(`${this.baseUrl}/health`, { signal: controller.signal });
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        return {
          status: 'down',
          openjarvisSdkInstalled: false,
          ollamaStatus: 'down',
          installedModels: [],
          latencyMs,
          error: `HTTP ${res.status}`,
        };
      }
      const data = (await res.json()) as any;
      const ollamaUp = data?.ollama?.status === 'up';
      return {
        status: ollamaUp ? 'up' : 'degraded',
        openjarvisSdkInstalled: Boolean(data?.openjarvis_sdk_installed),
        ollamaStatus: ollamaUp ? 'up' : 'down',
        installedModels: data?.ollama?.installed_models ?? [],
        latencyMs,
        error: ollamaUp ? undefined : data?.ollama?.error,
      };
    } catch (err: any) {
      return {
        status: 'down',
        openjarvisSdkInstalled: false,
        ollamaStatus: 'down',
        installedModels: [],
        latencyMs: Date.now() - start,
        error: err?.message ?? 'AI service unreachable',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async *generate(request: AIRequest): AsyncIterable<AIResponseChunk> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 300_000);
    const onExternalAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const res = await fetch(`${this.baseUrl}/v1/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: request.messages,
          model: request.model,
          temperature: request.temperature ?? 0.7,
          num_ctx: request.numCtx,
          tools: request.tools,
          keep_alive: request.keepAlive ?? '30m',
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => '');
        throw new AppError('AI_INFERENCE_ERROR', `Inference failed (${res.status}): ${text}`, 502);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const parsed = JSON.parse(trimmed) as any;
          if (parsed.error) throw new AppError('AI_INFERENCE_ERROR', parsed.error, 503);
          const toolCalls: AIToolCall[] | undefined = parsed?.message?.tool_calls?.map((tc: any) => ({
            id: tc.id,
            name: tc.function?.name ?? tc.name,
            arguments:
              typeof tc.function?.arguments === 'string'
                ? JSON.parse(tc.function.arguments)
                : tc.function?.arguments ?? {},
          }));

          yield {
            content: parsed?.message?.content ?? '',
            done: Boolean(parsed?.done),
            model: parsed?.model,
            toolCalls,
            latencyMs: parsed?.jarvis_latency_ms,
          };
        }
      }
    } catch (err: any) {
      if (err instanceof AppError) throw err;
      if (err?.name === 'AbortError') {
        throw new AppError('AI_TIMEOUT_OR_CANCELLED', 'Inference request was cancelled or timed out.', 499);
      }
      throw new AppError('AI_UNAVAILABLE', err?.message ?? 'Local AI service unavailable.', 503);
    } finally {
      clearTimeout(timeout);
      request.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  async executeAgent(request: AgentRequest): Promise<AgentResult> {
    let content = '';
    const toolCalls: AIToolCall[] = [];
    let model = request.model ?? '';
    let latencyMs: number | undefined;

    for await (const chunk of this.generate({
      messages: request.messages,
      model: request.model,
      tools: request.tools,
      temperature: request.temperature,
      signal: request.signal,
    })) {
      content += chunk.content;
      if (chunk.toolCalls?.length) {
        toolCalls.push(...chunk.toolCalls);
      }
      if (chunk.model) model = chunk.model;
      if (chunk.latencyMs !== undefined) latencyMs = chunk.latencyMs;
    }

    return { content, toolCalls, model, latencyMs };
  }

  async listModels(): Promise<ModelInfo[]> {
    const res = await fetch(`${this.baseUrl}/v1/models`);
    if (!res.ok) {
      throw new AppError('OLLAMA_UNAVAILABLE', 'Failed to list Ollama models.', 503);
    }
    const data = (await res.json()) as { models?: ModelInfo[] };
    return data.models ?? [];
  }

  async getRecommendations(): Promise<unknown> {
    const res = await fetch(`${this.baseUrl}/v1/hardware/recommendations`);
    if (!res.ok) {
      throw new AppError('AI_UNAVAILABLE', 'Failed to fetch hardware recommendations.', 503);
    }
    return res.json();
  }

  async pullModel(name: string): Promise<Response> {
    const res = await fetch(`${this.baseUrl}/v1/models/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) {
      throw new AppError('MODEL_PULL_FAILED', `Failed to pull model ${name}.`, 502);
    }
    return res;
  }

  async deleteModel(name: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/v1/models/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      throw new AppError('MODEL_DELETE_FAILED', `Failed to delete model ${name}.`, 502);
    }
  }

  async embed(text: string, model?: string): Promise<number[]> {
    const res = await fetch(`${this.baseUrl}/v1/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, model }),
    });
    if (!res.ok) {
      throw new AppError('EMBEDDING_FAILED', 'Failed to generate local embedding.', 503);
    }
    const data = (await res.json()) as { embedding?: number[] };
    return data.embedding ?? [];
  }

  async shutdown(): Promise<void> {
    // Stateless HTTP client; no persistent connection pool to close.
  }
}

export const openJarvisProvider = new OpenJarvisProvider();
