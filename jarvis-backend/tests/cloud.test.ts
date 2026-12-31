import http from 'http';
import { AddressInfo } from 'net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { spokenForm } from '../src/common/spoken';
import { prisma } from '../src/infrastructure/database/prisma';
import { LeadDeskAuth } from '../src/integrations/leaddesk/leaddesk.auth';
import { AssistantEngine } from '../src/modules/assistant/assistant.engine';
import { MemoryService } from '../src/modules/memory/memory.service';
import { CloudAccountsService, checkBaseUrl } from '../src/modules/models/cloud/cloud-accounts.service';
import { CloudAccount, generateCloud, listCloudModels, parseCloudModel } from '../src/modules/models/cloud/cloud-providers';
import { ModelPlan } from '../src/modules/models/model-plan';
import { openJarvisProvider } from '../src/modules/models/openjarvis.provider';
import { UsersService } from '../src/modules/users/users.service';

const KEY = 'sk-secret-key-123';
let base = '';
let seen: Array<{ url: string; headers: http.IncomingHttpHeaders; body: any }> = [];
let handler: (url: string, body: any) => { status?: number; json?: unknown; events?: unknown[] };

const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const body = raw ? JSON.parse(raw) : null;
    seen.push({ url: req.url!, headers: req.headers, body });
    const out = handler(req.url!, body);
    res.writeHead(out.status ?? 200, { 'Content-Type': out.events ? 'text/event-stream' : 'application/json' });
    if (out.events) for (const e of out.events as any[]) res.write(`${e.type ? `event: ${e.type}\n` : ''}data: ${JSON.stringify(e)}\n\n`);
    res.end(out.events ? undefined : JSON.stringify(out.json));
  });
});
beforeAll(() => new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => {
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  resolve();
})));
afterAll(() => server.close());
beforeEach(() => (seen = []));
afterEach(() => vi.restoreAllMocks());

const account = (id: CloudAccount['id'], model = 'm-1'): CloudAccount => ({ id, apiKey: KEY, baseUrl: base, model });
const tools = [{ type: 'function', function: { name: 'lists_add', description: 'Add', parameters: { type: 'object', properties: {} } } }];
const messages = [
  { role: 'system' as const, content: 'SYSTEM' },
  { role: 'assistant' as const, content: 'cut off history' },
  { role: 'user' as const, content: 'Hi' },
];

async function collect(acc: CloudAccount, request: any = { messages, tools }) {
  let text = '';
  let calls: any[] = [];
  for await (const c of generateCloud(acc, request)) {
    text += c.content;
    calls = [...calls, ...(c.toolCalls ?? [])];
  }
  return { text, calls };
}

const chat = (delta: object, finish: string | null = null) => ({ model: 'm-1', choices: [{ index: 0, delta, finish_reason: finish }] });

describe('cloud models', () => {
  it('talks to OpenAI-compatible services and joins tool calls sent in pieces', async () => {
    handler = () => ({
      events: [
        chat({ content: 'Hel' }), chat({ content: 'lo' }),
        chat({ tool_calls: [{ index: 0, id: 'a', function: { name: 'lists_add', arguments: '{"items":' } }] }),
        chat({ tool_calls: [{ index: 0, function: { arguments: '["milk"]}' } }] }, 'tool_calls'),
      ],
    });
    expect(await collect(account('groq'))).toEqual({ text: 'Hello', calls: [{ id: 'a', name: 'lists_add', arguments: { items: ['milk'] } }] });
    expect(seen[0].url).toBe('/chat/completions');
    expect(seen[0].headers.authorization).toBe(`Bearer ${KEY}`);
    expect(seen[0].body.messages.map((m: any) => m.role)).toEqual(['system', 'user']);
  });

  it('asks again without a thinking level when the model does not support one', async () => {
    handler = (_url, body) =>
      body.reasoning_effort ? { status: 400, json: [{ error: { message: 'Unsupported reasoning_effort' } }] } : { events: [chat({ content: 'ok' }, 'stop')] };
    expect((await collect(account('gemini'))).text).toBe('ok');
    expect(seen).toHaveLength(2);
  });

  it('uses the Responses API for OpenAI and asks it not to store anything', async () => {
    handler = () => ({
      events: [
        { type: 'response.output_text.delta', delta: 'Hello' },
        { type: 'response.output_item.done', item: { type: 'function_call', call_id: 'c', name: 'lists_add', arguments: '{"items":["eggs"]}' } },
        { type: 'response.completed', response: { model: 'm-1' } },
      ],
    });
    expect(await collect(account('openai'))).toEqual({ text: 'Hello', calls: [{ id: 'c', name: 'lists_add', arguments: { items: ['eggs'] } }] });
    expect(seen[0].body).toMatchObject({ store: false, instructions: 'SYSTEM', input: [{ role: 'user', content: 'Hi' }], reasoning: { effort: 'low' } });
  });

  it('uses the Claude Messages API', async () => {
    handler = () => ({
      events: [
        { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hello' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 't', name: 'lists_add', input: {} } },
        { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"items":["tea"]}' } },
        { type: 'content_block_stop', index: 1 },
        { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 5 } },
        { type: 'message_stop' },
      ],
    });
    expect(await collect(account('anthropic', 'claude-opus-5-6'))).toEqual({ text: 'Hello', calls: [{ id: 't', name: 'lists_add', arguments: { items: ['tea'] } }] });
    expect(seen[0].url).toContain('/v1/messages');
    expect(seen[0].headers.authorization).toBe(`Bearer ${KEY}`);
    expect(seen[0].body).toMatchObject({ system: 'SYSTEM', output_config: { effort: 'low' }, fallbacks: 'default' });
    expect(seen[0].body).not.toHaveProperty('temperature');
  });

  it('explains a refused key without repeating it', async () => {
    for (const id of ['openai', 'groq', 'anthropic'] as const) {
      handler = () => ({ status: 401, json: { type: 'error', error: { type: 'authentication_error', message: `Incorrect API key: ${KEY}` } } });
      const err: any = await collect(account(id)).catch((e) => e);
      expect(err.message).toMatch(/did not accept the key/);
      expect(JSON.stringify(err)).not.toContain(KEY);
    }
  });

  it('lists only models that can chat, best first', async () => {
    handler = () => ({ json: { data: [{ id: 'models/gemini-embedding-2' }, { id: 'models/gemini-3-flash' }, { id: 'models/gemini-4-neon' }, { id: 'models/gemini-helium' }] } });
    expect(await listCloudModels(account('gemini'))).toEqual(['gemini-helium', 'gemini-3-flash', 'gemini-4-neon']);
  });

  it('never mistakes an Ollama model for a cloud one', () => {
    expect(parseCloudModel('qwen2.5:1.5b')).toBeNull();
    expect(parseCloudModel('cloud/other/x')).toBeNull();
    expect(parseCloudModel('cloud/openrouter/meta/llama:free')).toEqual({ id: 'openrouter', model: 'meta/llama:free' });
  });

  it('only sends keys over encrypted connections, or to this home network', () => {
    expect(checkBaseUrl('https://api.example.com/v1/')).toBe('https://api.example.com/v1');
    expect(checkBaseUrl('http://host.docker.internal:1234/v1')).toBe('http://host.docker.internal:1234/v1');
    for (const bad of ['http://api.example.com/v1', 'ftp://x', 'nonsense', 'https://a:b@example.com', 'http://169.254.169.254/latest', 'http://localhost.evil.com']) {
      expect(() => checkBaseUrl(bad)).toThrow();
    }
  });
});

describe('saved accounts', () => {
  it('encrypts the key, never shows it, and does not send it to a new address', async () => {
    let row: any = null;
    vi.spyOn(prisma.systemSetting, 'findUnique').mockImplementation((async () => row) as any);
    vi.spyOn(prisma.systemSetting, 'upsert').mockImplementation((async (a: any) => (row = { value: a.update.value })) as any);
    handler = () => ({ json: { data: [{ id: 'm-1' }] } });
    expect((await CloudAccountsService.connect('u', 'custom', { apiKey: KEY, baseUrl: base })).name).toBe('cloud/custom/m-1');
    expect(JSON.stringify(row)).not.toContain(KEY);
    expect(JSON.stringify(await CloudAccountsService.overview('u'))).not.toContain('secret');
    expect((await CloudAccountsService.get('u', 'custom')).apiKey).toBe(KEY);
    await CloudAccountsService.connect('u', 'custom', { baseUrl: `${base}/other` });
    expect(seen.at(-1)!.headers.authorization).toBeUndefined();
  });
});

describe('choosing who answers', () => {
  const local = (installedModels: string[]) => vi.spyOn(openJarvisProvider, 'healthCheck').mockResolvedValue({ installedModels } as any);
  const standby = (list: CloudAccount[]) => vi.spyOn(CloudAccountsService, 'standby').mockResolvedValue(list);
  const say = async (plan: ModelPlan) => {
    let text = '';
    for await (const c of plan.generate(() => ({ messages }))) text += c.content;
    return text;
  };
  beforeEach(() => (handler = () => ({ events: [chat({ content: 'from the cloud' }, 'stop')] })));

  it('stays on this computer unless a cloud model was chosen or the local one is missing', async () => {
    local(['qwen2.5:1.5b']);
    standby([account('groq')]);
    const plan = await ModelPlan.create('u', 'simple_chat', [undefined, null, 'qwen2.5:1.5b']);
    expect([plan.model, plan.isCloud]).toEqual(['qwen2.5:1.5b', false]);
  });

  it('uses a connected service when no local model is installed, and says so', async () => {
    local([]);
    standby([account('groq')]);
    const plan = await ModelPlan.create('u', 'simple_chat', ['qwen2.5:1.5b']);
    expect(await say(plan)).toBe('from the cloud');
    expect(plan.notice).toContain('Groq');
  });

  it('switches from a failing local model to the cloud, and back', async () => {
    local(['qwen2.5:1.5b']);
    standby([account('groq')]);
    const generate = vi.spyOn(openJarvisProvider, 'generate').mockImplementation(async function* () {
      throw new Error('out of memory');
    } as any);
    const first = await ModelPlan.create('u', 'simple_chat', ['qwen2.5:1.5b']);
    expect(await say(first)).toBe('from the cloud');
    expect(first.model).toBe('cloud/groq/m-1');

    generate.mockImplementation(async function* () {
      yield { content: 'local', done: true };
    } as any);
    handler = () => ({ status: 429, json: { error: { message: 'slow down' } } });
    vi.spyOn(CloudAccountsService, 'forModel').mockImplementation(async (_u, n) => (n?.startsWith('cloud/') ? account('groq') : null));
    const second = await ModelPlan.create('u', 'simple_chat', ['cloud/groq/m-1']);
    expect(await say(second)).toBe('local');
    expect(second.notice).toMatch(/limiting requests.*local model/);
  });

  it('fails plainly when nothing else may answer', async () => {
    local([]);
    standby([]);
    vi.spyOn(openJarvisProvider, 'generate').mockImplementation(async function* () {
      throw new Error('AI down');
    } as any);
    await expect(say(await ModelPlan.create('u', 'simple_chat', ['qwen2.5:1.5b']))).rejects.toThrow('AI down');
  });

  it('lets a cloud model pick a tool, but confirms before changing anything', async () => {
    vi.spyOn(UsersService, 'getSettings').mockResolvedValue({ timezone: 'Asia/Karachi' } as any);
    vi.spyOn(MemoryService, 'relevant').mockResolvedValue([]);
    vi.spyOn(LeadDeskAuth, 'isConfigured').mockResolvedValue(false);
    vi.spyOn(prisma.approvalRequest, 'create').mockResolvedValue({ id: 'a1' } as any);
    handler = () => ({ events: [chat({ tool_calls: [{ id: 'x', function: { name: 'lists_add', arguments: '{"list":"shopping","items":["milk"]}' } }] }, 'tool_calls')] });
    let heard = '';
    const result = await AssistantEngine.run({
      userId: 'u', message: 'we have completely run out of milk again', history: [], spoken: true,
      context: { now: new Date(), timezone: 'Asia/Karachi', workdayStart: '09:00', workdayEnd: '18:00' },
      plan: new ModelPlan({ name: 'cloud/groq/m-1', account: account('groq') }),
      onText: (t, s) => (heard += s ?? t),
    });
    expect(result).toMatchObject({ tool: 'lists.add', approval: { id: 'a1' } });
    expect(heard).toMatch(/^You want me to .*milk.*Shall I go ahead\?$/);
    const names = seen[0].body.tools.map((t: any) => t.function.name);
    expect(names).toContain('planner_briefing');
    expect(names.join()).not.toMatch(/delete/);
  });
});

describe('spoken wording', () => {
  const context = { now: new Date('2027-01-01T05:00:00Z'), timezone: 'Asia/Karachi' };
  it.each([
    ['Your shopping list:\n\n- milk\n- eggs\n- bread', 'Your shopping list: milk, eggs, and bread.'],
    ["I'll remind you: **call Ali**, Sat, Jan 2, 5:00 PM.", "I'll remind you: call Ali, tomorrow at 5 PM."],
    ['Your calendar for Fri, Jan 1:\n\n- 10:00 AM–11:30 AM: **Standup**', 'Your calendar for today: 10 AM to 11:30 AM, Standup.'],
    ['Remember: "I park on level 3"?\n\nNothing happens until you confirm.', 'You want me to remember that I park on level 3. Shall I go ahead?'],
    ['I could not reach LeadDesk, so nothing was changed.', "I couldn't reach LeadDesk, so nothing was changed."],
    ['Your personal to-dos:\n\n- **Fix the tap** (due Mon, Jan 4, 6:00 PM)', 'Your personal to-dos: Fix the tap, due Monday, January 4 at 6 PM.'],
  ])('says %j naturally', (written, said) => expect(spokenForm(written, context)).toBe(said));

  it('keeps long lists short', () => {
    expect(spokenForm(Array.from({ length: 9 }, (_, i) => `- item ${i}`).join('\n'))).toContain('and 4 more');
  });
});
