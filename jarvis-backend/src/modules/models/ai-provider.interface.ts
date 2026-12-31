export interface AIMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
}

export interface AIToolCall {
  id?: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface AIRequest {
  messages: AIMessage[];
  model?: string;
  temperature?: number;
  numCtx?: number;
  tools?: Array<Record<string, unknown>>;
  keepAlive?: string;
  signal?: AbortSignal;
}

export interface AIResponseChunk {
  content: string;
  done: boolean;
  model?: string;
  toolCalls?: AIToolCall[];
  latencyMs?: number;
}

export interface AIHealth {
  status: 'up' | 'down' | 'degraded';
  openjarvisSdkInstalled: boolean;
  ollamaStatus: 'up' | 'down';
  installedModels: string[];
  latencyMs?: number;
  error?: string;
}

export interface ModelInfo {
  name: string;
  size?: number;
  digest?: string;
  modified_at?: string;
  details?: Record<string, unknown>;
}

export interface AgentRequest {
  agentName: string;
  temperature?: number;
  messages: AIMessage[];
  model?: string;
  tools?: Array<Record<string, unknown>>;
  signal?: AbortSignal;
}

export interface AgentResult {
  content: string;
  toolCalls: AIToolCall[];
  model: string;
  latencyMs?: number;
}

export interface AIProvider {
  initialize(): Promise<void>;
  healthCheck(): Promise<AIHealth>;
  generate(request: AIRequest): AsyncIterable<AIResponseChunk>;
  executeAgent(request: AgentRequest): Promise<AgentResult>;
  listModels(): Promise<ModelInfo[]>;
  shutdown(): Promise<void>;
}
