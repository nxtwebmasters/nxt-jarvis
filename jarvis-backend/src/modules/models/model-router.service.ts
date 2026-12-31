export type OperationType =
  | 'simple_chat'
  | 'task_extraction'
  | 'daily_planning'
  | 'research_synthesis'
  | 'code_assistance'
  | 'classification';

export type ModelProfile = 'lightweight' | 'reasoning' | 'strong_reasoning' | 'coding';

export interface RoutingConfig {
  profiles: Record<ModelProfile, string>;
  operations: Record<OperationType, ModelProfile>;
}

const DEFAULT_ROUTING: RoutingConfig = {
  profiles: {
    lightweight: process.env.OLLAMA_DEFAULT_MODEL || 'qwen2.5:1.5b',
    reasoning: process.env.OLLAMA_REASONING_MODEL || 'qwen2.5:7b-instruct-q4_K_M',
    strong_reasoning: process.env.OLLAMA_REASONING_MODEL || 'qwen2.5:7b-instruct-q4_K_M',
    coding: 'qwen2.5-coder:7b-q4_K_M',
  },
  operations: {
    simple_chat: 'lightweight',
    task_extraction: 'lightweight',
    classification: 'lightweight',
    daily_planning: 'reasoning',
    research_synthesis: 'strong_reasoning',
    code_assistance: 'coding',
  },
};

/** Embedding models cannot chat, so they are never picked as a fallback. */
const canChat = (model: string) => !/embed|bge|minilm/i.test(model);

export class ModelRouterService {
  private config: RoutingConfig = structuredClone(DEFAULT_ROUTING);

  getRoutingConfig(): RoutingConfig {
    return structuredClone(this.config);
  }

  updateRoutingConfig(partial: Partial<RoutingConfig>): RoutingConfig {
    if (partial.profiles) {
      this.config.profiles = { ...this.config.profiles, ...partial.profiles };
    }
    if (partial.operations) {
      this.config.operations = { ...this.config.operations, ...partial.operations };
    }
    return this.getRoutingConfig();
  }

  resolveModel(
    operation: OperationType,
    installedModels: string[],
    explicitModel?: string
  ): { model: string; profile: ModelProfile; fallbackUsed: boolean } {
    const profile = this.config.operations[operation] ?? 'lightweight';
    if (explicitModel) {
      return { model: explicitModel, profile, fallbackUsed: false };
    }

    const preferred = this.config.profiles[profile];
    if (installedModels.length === 0 || installedModels.includes(preferred)) {
      return { model: preferred, profile, fallbackUsed: false };
    }

    // Fallback to lightweight profile if installed, otherwise first installed model
    const lightweight = this.config.profiles.lightweight;
    if (installedModels.includes(lightweight)) {
      return { model: lightweight, profile: 'lightweight', fallbackUsed: true };
    }

    const firstChatModel = installedModels.find(canChat);
    return { model: firstChatModel ?? preferred, profile, fallbackUsed: Boolean(firstChatModel) };
  }
}

export const modelRouterService = new ModelRouterService();
