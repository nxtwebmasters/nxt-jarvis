import { AppError } from '../../../common/errors/app-error';
import { prisma } from '../../../infrastructure/database/prisma';
import { decryptSecret, encryptSecret } from '../../../infrastructure/security/crypto';
import {
  CLOUD_PROVIDERS,
  CLOUD_PROVIDER_IDS,
  CloudAccount,
  CloudProviderId,
  cloudModelName,
  listCloudModels,
  parseCloudModel,
} from './cloud-providers';

interface Stored {
  /** May a connected service answer when no local model can? */
  fallback: boolean;
  accounts: Partial<Record<CloudProviderId, { key?: string; baseUrl?: string; model: string }>>;
}

const settingKey = (userId: string) => `ai_providers:${userId}`;
const PRIVATE_HOST = /^(?:localhost|host\.docker\.internal|(?:127\.\d+|10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+)$/;

/** An address for an OpenAI-compatible service. Keys only travel encrypted, except to this computer or home network. */
export function checkBaseUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new AppError('VALIDATION_ERROR', 'Enter the full address, for example https://api.example.com/v1.', 400);
  }
  const local = PRIVATE_HOST.test(url.hostname);
  if (url.username || url.password || !(url.protocol === 'https:' || (url.protocol === 'http:' && local))) {
    throw new AppError('VALIDATION_ERROR', 'The address must start with https://, unless the service runs on this computer or home network.', 400);
  }
  if (/^169\.254\./.test(url.hostname)) throw new AppError('VALIDATION_ERROR', 'That address is not allowed.', 400);
  return (url.origin + url.pathname).replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
}

/** The user's own accounts with AI services. Keys are encrypted and never leave the server again. */
export class CloudAccountsService {
  private static async read(userId: string): Promise<Stored> {
    const row = await prisma.systemSetting.findUnique({ where: { key: settingKey(userId) } });
    const value = row?.value as unknown as Stored | undefined;
    return { fallback: value?.fallback ?? true, accounts: value?.accounts ?? {} };
  }

  private static async write(userId: string, stored: Stored): Promise<void> {
    const value = JSON.parse(JSON.stringify(stored));
    await prisma.systemSetting.upsert({ where: { key: settingKey(userId) }, create: { key: settingKey(userId), value }, update: { value } });
  }

  private static open(id: CloudProviderId, saved: NonNullable<Stored['accounts'][CloudProviderId]>): CloudAccount {
    return { id, model: saved.model, baseUrl: saved.baseUrl, apiKey: saved.key && decryptSecret(saved.key) };
  }

  static async overview(userId: string) {
    const { fallback, accounts } = await this.read(userId);
    return {
      fallback,
      providers: CLOUD_PROVIDER_IDS.map((id) => {
        const { label, keyUrl } = CLOUD_PROVIDERS[id];
        const saved = accounts[id];
        return {
          id,
          label,
          keyUrl,
          connected: Boolean(saved),
          model: saved?.model ?? null,
          name: saved ? cloudModelName(id, saved.model) : null,
          baseUrl: saved?.baseUrl ?? null,
        };
      }),
    };
  }

  static async get(userId: string, id: CloudProviderId): Promise<CloudAccount> {
    const saved = (await this.read(userId)).accounts[id];
    if (!saved) throw new AppError('NOT_FOUND', `${CLOUD_PROVIDERS[id].label} is not connected.`, 404);
    return this.open(id, saved);
  }

  /** The account behind a "cloud/..." model name, or null when it is a local model or no longer connected. */
  static async forModel(userId: string, name?: string | null): Promise<CloudAccount | null> {
    const wanted = parseCloudModel(name);
    if (!wanted) return null;
    const account = await this.get(userId, wanted.id).catch(() => null);
    return account && { ...account, model: wanted.model };
  }

  /** Accounts that may step in when no local model can answer. */
  static async standby(userId: string): Promise<CloudAccount[]> {
    const { fallback, accounts } = await this.read(userId);
    return fallback ? CLOUD_PROVIDER_IDS.flatMap((id) => (accounts[id] ? [this.open(id, accounts[id]!)] : [])) : [];
  }

  /** Saves an account after checking that the service accepts it. */
  static async connect(userId: string, id: CloudProviderId, input: { apiKey?: string; baseUrl?: string; model?: string }) {
    const { label } = CLOUD_PROVIDERS[id];
    const stored = await this.read(userId);
    const saved = stored.accounts[id] && this.open(id, stored.accounts[id]!);
    const baseUrl = id === 'custom' ? checkBaseUrl(input.baseUrl ?? saved?.baseUrl ?? '') : undefined;
    // A saved key belongs to the address it was entered for.
    const apiKey = input.apiKey ?? (saved?.baseUrl === baseUrl ? saved?.apiKey : undefined);
    if (!apiKey && id !== 'custom') throw new AppError('VALIDATION_ERROR', `Enter your ${label} key.`, 400);

    const account: CloudAccount = { id, apiKey, baseUrl, model: '' };
    const models = await listCloudModels(account).catch((err) => {
      // Small self-hosted services often cannot list their models.
      if (id === 'custom' && input.model) return [] as string[];
      throw err;
    });
    const current = saved && models.includes(saved.model) ? saved.model : undefined;
    const model = input.model ?? current ?? models[0];
    if (!model) throw new AppError('VALIDATION_ERROR', 'Enter the name of the model to use.', 400);
    if (models.length && !models.includes(model)) throw new AppError('VALIDATION_ERROR', `${label} does not offer "${model}" to this account.`, 400);

    stored.accounts[id] = { key: apiKey && encryptSecret(apiKey), baseUrl, model };
    await this.write(userId, stored);
    return { model, name: cloudModelName(id, model), models };
  }

  static async disconnect(userId: string, id: CloudProviderId): Promise<void> {
    const stored = await this.read(userId);
    delete stored.accounts[id];
    await this.write(userId, stored);
  }

  static async setFallback(userId: string, fallback: boolean): Promise<void> {
    await this.write(userId, { ...(await this.read(userId)), fallback });
  }
}
