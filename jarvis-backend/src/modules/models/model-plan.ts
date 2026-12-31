import { AppError } from '../../common/errors/app-error';
import { logger } from '../../infrastructure/logger/logger';
import { AIRequest, AIResponseChunk } from './ai-provider.interface';
import { CloudAccountsService } from './cloud/cloud-accounts.service';
import { CLOUD_PROVIDERS, CloudAccount, cloudModelName, generateCloud, parseCloudModel } from './cloud/cloud-providers';
import { OperationType, modelRouterService } from './model-router.service';
import { openJarvisProvider } from './openjarvis.provider';

interface Candidate {
  name: string;
  account?: CloudAccount;
}

const cloud = (account: CloudAccount): Candidate => ({ name: cloudModelName(account.id, account.model), account });
const describe = (c: Candidate) => (c.account ? CLOUD_PROVIDERS[c.account.id].label : `the local model ${c.name}`);

/** Which model answers, and which ones may step in when it cannot. */
export class ModelPlan {
  /** Told to the user when another model than the chosen one answered. */
  notice?: string;

  constructor(
    private current: Candidate,
    private readonly others: () => Promise<Candidate[]> = async () => []
  ) {}

  static local(model: string): ModelPlan {
    return new ModelPlan({ name: model });
  }

  get model(): string {
    return this.current.name;
  }

  get isCloud(): boolean {
    return Boolean(this.current.account);
  }

  /** Uses the first preferred model that is available; a service the user connected can stand in for a missing local model. */
  static async create(userId: string, operation: OperationType, preferred: Array<string | null | undefined>): Promise<ModelPlan> {
    const localModel = async (): Promise<Candidate | null> => {
      const { installedModels } = await openJarvisProvider.healthCheck();
      const wanted = preferred.find((name) => name && installedModels.includes(name)) ?? undefined;
      const { model } = modelRouterService.resolveModel(operation, installedModels, wanted);
      return installedModels.includes(model) ? { name: model } : null;
    };

    for (const name of preferred) {
      if (!parseCloudModel(name)) {
        if (name) break;
        continue;
      }
      const account = await CloudAccountsService.forModel(userId, name);
      if (!account) continue;
      return new ModelPlan(cloud(account), async () => {
        const local = await localModel();
        return local ? [local] : (await CloudAccountsService.standby(userId)).filter((a) => a.id !== account.id).map(cloud);
      });
    }

    const local = await localModel();
    if (local) return new ModelPlan(local, async () => (await CloudAccountsService.standby(userId)).map(cloud));
    const [first, ...rest] = (await CloudAccountsService.standby(userId)).map(cloud);
    if (!first) return ModelPlan.local(modelRouterService.resolveModel(operation, []).model);
    const plan = new ModelPlan(first, async () => rest);
    plan.notice = `No local model is available, so ${describe(first)} answered.`;
    return plan;
  }

  /** Generates a reply. The request is rebuilt for each model, because small local models need a shorter one. */
  async *generate(build: (isCloud: boolean) => AIRequest): AsyncIterable<AIResponseChunk> {
    let waiting: Candidate[] | undefined;
    for (;;) {
      const candidate = this.current;
      const request = build(this.isCloud);
      let started = false;
      try {
        const chunks = candidate.account
          ? generateCloud(candidate.account, request)
          : openJarvisProvider.generate({ ...request, model: candidate.name });
        for await (const chunk of chunks) {
          if (chunk.content || chunk.toolCalls?.length) started = true;
          yield chunk;
        }
        return;
      } catch (err) {
        // Half an answer is never continued by another model.
        if (started || request.signal?.aborted) throw err;
        waiting ??= await this.others();
        const next = waiting.shift();
        if (!next) throw err;
        const reason = candidate.account && err instanceof AppError ? err.message : `The local model ${candidate.name} did not answer.`;
        logger.warn('Switching model', { from: candidate.name, to: next.name, reason });
        this.current = next;
        this.notice = `${reason} So ${describe(next)} answered instead.`;
      }
    }
  }
}
