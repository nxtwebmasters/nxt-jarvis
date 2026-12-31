import { Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApprovalsService, yesOrNo } from '../../core/services/approvals.service';
import { ChatMessage, ChatService } from '../../core/services/chat.service';
import { VoiceService } from '../../core/services/voice.service';
import { ApprovalCardComponent } from '../../shared/approval-card.component';
import { MarkdownPipe } from '../../shared/markdown.pipe';
import { modelLabel } from '../../shared/model-label';
import { Page } from '../../shared/page';

interface Conversation {
  id: string;
  title: string;
  isPinned: boolean;
}

const SPEAK_KEY = 'jarvis_speak_replies';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [FormsModule, MarkdownPipe, ApprovalCardComponent],
  template: `
    <div class="mx-auto flex h-full max-w-6xl gap-4">
      <aside class="card w-full flex-col gap-3 !p-3 md:flex md:w-64" [class.hidden]="!showList()" [class.flex]="showList()">
        <button class="btn btn-primary" (click)="newChat()">New chat</button>
        <input class="input" aria-label="Search conversations" placeholder="Search conversations" [(ngModel)]="search" (ngModelChange)="loadConversations()" />
        <div class="min-h-0 flex-1 space-y-1 overflow-y-auto">
          @for (c of conversations(); track c.id) {
            <div class="group flex items-center rounded-lg text-sm" [class]="c.id === activeId() ? 'bg-sky-500/15 text-white' : 'text-slate-300 hover:bg-slate-800/50'">
              <button class="min-w-0 flex-1 truncate px-2.5 py-2 text-left" (click)="open(c.id)">{{ c.isPinned ? '📌 ' : '' }}{{ c.title }}</button>
              <button class="px-1 text-xs text-slate-500 hover:text-white" [attr.aria-label]="(c.isPinned ? 'Unpin ' : 'Pin ') + c.title" (click)="pin(c)">{{ c.isPinned ? 'Unpin' : 'Pin' }}</button>
              <button class="px-2 text-slate-500 hover:text-rose-400" [attr.aria-label]="'Delete ' + c.title" (click)="remove(c)">&times;</button>
            </div>
          } @empty {
            <p class="empty">No conversations.</p>
          }
        </div>
      </aside>

      <section class="card min-w-0 flex-1 flex-col overflow-hidden !p-0 md:flex" [class.hidden]="showList()" [class.flex]="!showList()">
        <div class="flex items-center justify-between gap-2 border-b border-jarvis-border px-4 py-2 text-xs">
          <button class="btn btn-small md:hidden" (click)="showList.set(true)">Conversations</button>
          <label class="ml-auto flex items-center gap-2 text-slate-300">
            <input type="checkbox" [ngModel]="speakReplies()" (ngModelChange)="setSpeak($event)" /> Read replies aloud
          </label>
          @if (voice.speaking()) {
            <button class="btn btn-small" (click)="voice.stopSpeaking()">Stop speaking</button>
          }
          @if (messages().length) {
            <button class="btn btn-small" [disabled]="streaming()" (click)="clear()">Clear</button>
          }
        </div>

        <div #scroller class="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          @if (!messages().length) {
            <div class="mt-10 text-center">
              <h1 class="text-lg font-medium text-white">How can I help?</h1>
              <div class="mt-4 flex flex-wrap justify-center gap-2">
                @for (s of suggestions; track s) {
                  <button class="btn btn-small" (click)="send(s)">{{ s }}</button>
                }
              </div>
            </div>
          }
          @for (m of messages(); track $index; let last = $last) {
            @if (m.role === 'user') {
              <div class="flex justify-end">
                <div class="max-w-[85%] whitespace-pre-wrap break-words rounded-xl border border-sky-500/30 bg-sky-500/20 px-4 py-2.5 text-sm text-white">{{ m.content }}</div>
              </div>
            } @else {
              <div class="max-w-[90%] rounded-xl border border-jarvis-border bg-jarvis-bg px-4 py-3 text-sm text-slate-200">
                @if (m.content) {
                  <div class="markdown" [innerHTML]="m.content | markdown"></div>
                } @else {
                  <span class="animate-pulse text-slate-400">Thinking…</span>
                }
                @if (m.metadata?.notice) { <p class="mt-2 text-xs text-amber-300">{{ m.metadata?.notice }}</p> }
                @if (m.metadata?.approval; as approval) {
                  <div class="mt-3">
                    @if (m.resolution) {
                      <div class="markdown rounded-lg border border-jarvis-border p-3 text-slate-300" [innerHTML]="m.resolution | markdown"></div>
                    } @else {
                      <app-approval [approval]="approval" (resolved)="resolved(m, $event)" />
                    }
                  </div>
                }
                @if (m.id) {
                  <div class="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    @if (m.metadata?.stopped) { <span>Stopped</span> }
                    @if (m.modelUsed) { <span>{{ label(m.modelUsed) }}</span> }
                    <button class="hover:text-white" (click)="copy(m.content)">Copy</button>
                    <button class="hover:text-white" (click)="speak(m.content)">Listen</button>
                    @if (last && m.modelUsed && !streaming()) {
                      <button class="hover:text-white" (click)="regenerate()">Try again</button>
                    }
                    <button [class]="m.feedbackScore === 1 ? 'text-emerald-400' : 'hover:text-white'" (click)="feedback(m, 1)">Helpful</button>
                    <button [class]="m.feedbackScore === -1 ? 'text-rose-400' : 'hover:text-white'" (click)="feedback(m, -1)">Not helpful</button>
                  </div>
                }
              </div>
            }
          }
        </div>

        @if (error()) {
          <div class="alert mx-4 mb-2" role="alert">{{ error() }}</div>
        }
        <form class="flex items-end gap-2 border-t border-jarvis-border p-3" (ngSubmit)="send(prompt)">
          <textarea class="input max-h-40 flex-1 resize-none" name="prompt" rows="2" aria-label="Message" placeholder="Message Jarvis" [(ngModel)]="prompt" (keydown.enter)="onEnter($event)"></textarea>
          <button type="button" class="btn" [class.btn-danger]="voice.recording()" [disabled]="streaming() || transcribing()" (click)="dictate()">
            {{ voice.recording() ? 'Done' : transcribing() ? '…' : 'Speak' }}
          </button>
          @if (streaming()) {
            <button type="button" class="btn btn-danger" (click)="stop()">Stop</button>
          } @else {
            <button class="btn btn-primary" [disabled]="!prompt.trim()">Send</button>
          }
        </form>
      </section>
    </div>
  `,
})
export class ChatComponent extends Page implements OnInit {
  private readonly chat = inject(ChatService);
  private readonly approvals = inject(ApprovalsService);
  readonly voice = inject(VoiceService);
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');

  readonly label = modelLabel;
  readonly suggestions = ['Good morning', 'Plan my day', 'Add milk and eggs to my shopping list', 'Create a morning routine at 7am with make bed, exercise and breakfast', 'What can you do?'];
  readonly conversations = signal<Conversation[]>([]);
  readonly activeId = signal<string | undefined>(undefined);
  readonly messages = signal<ChatMessage[]>([]);
  readonly showList = signal(false);
  readonly speakReplies = signal(localStorage.getItem(SPEAK_KEY) === 'true');
  readonly dictating = signal(false);
  readonly transcribing = computed(() => this.dictating() && !this.voice.recording());
  readonly streaming = signal(false);

  search = '';
  prompt = '';
  private streamId: string | null = null;
  private stopRequested = false;

  ngOnInit(): void {
    this.voice.warm();
    void this.loadConversations();
    const message = this.chat.handover();
    this.chat.handover.set(null);
    if (message) void this.send(message);
  }

  async loadConversations(): Promise<void> {
    const params: Record<string, string> = this.search.trim() ? { search: this.search.trim() } : {};
    const data = await this.api.get('/conversations', params).catch(() => null);
    if (data) this.conversations.set(data.conversations);
  }

  newChat(): void {
    if (this.streaming()) this.stop();
    this.activeId.set(undefined);
    this.messages.set([]);
    this.error.set(null);
    this.showList.set(false);
  }

  async open(id: string): Promise<void> {
    if (this.streaming()) this.stop();
    this.activeId.set(id);
    this.showList.set(false);
    await this.run(async () => {
      const [{ conversation }] = await Promise.all([this.api.get(`/conversations/${id}`), this.approvals.refresh()]);
      if (this.activeId() !== id) return;
      const pending = new Set(this.approvals.pending().map((a) => a.id));
      this.messages.set(
        conversation.messages.map((m: ChatMessage) => ({
          ...m,
          resolution: m.metadata?.approval && !pending.has(m.metadata.approval.id) ? 'Already answered or expired.' : undefined,
        }))
      );
      this.scrollToEnd();
    });
  }

  async pin(c: Conversation): Promise<void> {
    await this.run(() => this.api.patch(`/conversations/${c.id}`, { isPinned: !c.isPinned }));
    await this.loadConversations();
  }

  async remove(c: Conversation): Promise<void> {
    if (!confirm(`Delete "${c.title}"?`)) return;
    if (await this.run(() => this.api.delete(`/conversations/${c.id}`))) {
      if (this.activeId() === c.id) this.newChat();
      await this.loadConversations();
    }
  }

  async clear(): Promise<void> {
    if (!confirm('Remove all messages in this conversation?')) return;
    if (await this.run(() => this.api.post(`/conversations/${this.activeId()}/clear`))) this.messages.set([]);
  }

  onEnter(event: Event): void {
    if ((event as KeyboardEvent).shiftKey || (event as KeyboardEvent).isComposing) return;
    event.preventDefault();
    void this.send(this.prompt);
  }

  async send(input: string): Promise<void> {
    const text = input.trim();
    if (!text || this.streaming()) return;
    this.prompt = '';

    const last = this.messages().at(-1);
    const approval = last?.resolution ? undefined : last?.metadata?.approval;
    const decision = approval && yesOrNo(text);
    if (approval && decision) {
      await this.run(async () => this.resolved(last!, await this.approvals.resolve(approval.id, decision)));
      return;
    }
    this.messages.update((list) => [...list, { id: '', role: 'user', content: text }]);
    await this.reply({ message: text });
  }

  async regenerate(): Promise<void> {
    const question = this.messages().at(-2);
    if (!question) return;
    this.messages.update((list) => list.slice(0, -1));
    await this.reply({ message: question.content, regenerate: true });
  }

  private async reply(payload: { message: string; regenerate?: boolean }): Promise<void> {
    this.error.set(null);
    this.streaming.set(true);
    this.stopRequested = false;
    this.voice.stopSpeaking();
    const speech = this.speakReplies() ? this.voice.startSpeech() : null;
    let spoken = '';
    let reply: ChatMessage = { id: '', role: 'assistant', content: '' };
    this.messages.update((list) => [...list, reply]);
    this.scrollToEnd();
    // Matching by identity means a reply never lands in a conversation opened meanwhile.
    const change = (changes: Partial<ChatMessage>) => {
      const next = { ...reply, ...changes };
      this.messages.update((list) => list.map((m) => (m === reply ? next : m)));
      reply = next;
    };
    const drop = () => this.messages.update((list) => list.filter((m) => m !== reply));

    try {
      const done = await this.chat.send(
        { ...payload, conversationId: this.activeId(), spoken: Boolean(speech) },
        {
          onMeta: (meta) => {
            this.streamId = meta.streamId;
            if (this.messages().includes(reply)) this.activeId.set(meta.conversationId);
            if (this.stopRequested) this.stop();
          },
          onToken: (token, say) => {
            const follow = this.nearEnd();
            change({ content: reply.content + token });
            spoken += say ?? token;
            if (this.messages().includes(reply)) speech?.update(spoken);
            if (follow) this.scrollToEnd();
          },
        }
      );
      if (done) change({ id: done.messageId, modelUsed: done.model, metadata: done.metadata });
      else if (!reply.content) drop();
      this.scrollToEnd();
      speech?.end().catch((err) => this.error.set(err.message));
    } catch (err: any) {
      if (speech) this.voice.stopSpeaking();
      if (!reply.content) drop();
      this.error.set(err.message);
    } finally {
      this.streaming.set(false);
      this.streamId = null;
      void this.loadConversations();
    }
  }

  stop(): void {
    this.stopRequested = true;
    this.voice.stopSpeaking();
    if (this.streamId) this.chat.stop(this.streamId).catch(() => undefined);
  }

  resolved(message: ChatMessage, resolution: string): void {
    this.messages.update((list) => list.map((m) => (m === message ? { ...m, resolution } : m)));
    this.scrollToEnd();
  }

  async dictate(): Promise<void> {
    if (this.voice.recording()) return this.voice.stopRecording();
    this.dictating.set(true);
    await this.run(async () => {
      const text = await this.voice.listen();
      this.dictating.set(false);
      if (text) await this.send(text);
      else this.error.set('I did not hear anything. Check your microphone and try again.');
    });
    this.dictating.set(false);
  }

  setSpeak(on: boolean): void {
    this.speakReplies.set(on);
    localStorage.setItem(SPEAK_KEY, String(on));
    if (!on) this.voice.stopSpeaking();
  }

  async speak(text: string): Promise<void> {
    await this.voice.speak(text).catch((err) => this.error.set(err.message));
  }

  async copy(text: string): Promise<void> {
    await this.run(() => navigator.clipboard.writeText(text));
  }

  async feedback(m: ChatMessage, score: 1 | -1): Promise<void> {
    const next = m.feedbackScore === score ? 0 : score;
    if (await this.run(() => this.api.post(`/conversations/messages/${m.id}/feedback`, { score: next }))) {
      this.messages.update((list) => list.map((x) => (x.id === m.id ? { ...x, feedbackScore: next } : x)));
    }
  }

  private nearEnd(): boolean {
    const el = this.scroller().nativeElement;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }

  private scrollToEnd(): void {
    setTimeout(() => {
      const el = this.scroller().nativeElement;
      el.scrollTop = el.scrollHeight;
    });
  }
}
