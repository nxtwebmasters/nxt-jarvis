import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { ApprovalsService, yesOrNo } from './approvals.service';
import { AuthService } from './auth.service';
import { ChatMessage, ChatService } from './chat.service';
import { VoiceService } from './voice.service';

/** A spoken conversation. It lives outside the Voice page, so "Hey Jarvis" works everywhere in the app. */
@Injectable({ providedIn: 'root' })
export class VoiceSessionService {
  private readonly voice = inject(VoiceService);
  private readonly chat = inject(ChatService);
  private readonly approvals = inject(ApprovalsService);

  readonly handsFree = signal(false);
  readonly starting = signal(false);
  readonly thinking = signal(false);
  readonly messages = signal<ChatMessage[]>([]);
  readonly error = signal<string | null>(null);
  readonly state = computed(() =>
    this.voice.recording() ? 'listening' : this.voice.speaking() ? 'speaking' : this.thinking() ? 'thinking' : 'idle'
  );

  private conversationId?: string;
  private streamId?: string;
  private stopWake: (() => void) | null = null;
  private active = false;
  private cancelled = false;

  constructor() {
    const auth = inject(AuthService);
    effect(() => {
      if (auth.signedIn()) return;
      this.stopHandsFree();
      this.cancel();
      this.newConversation();
    });
  }

  newConversation(): void {
    this.conversationId = undefined;
    this.messages.set([]);
    this.error.set(null);
  }

  /** Listens, answers aloud, and keeps going while Jarvis is waiting for an answer. */
  async talk(): Promise<void> {
    if (this.active) return;
    this.active = true;
    this.cancelled = false;
    this.error.set(null);
    try {
      let expectsReply = true;
      while (expectsReply && !this.cancelled) {
        const text = (await this.whileThinking(() => this.voice.listen())).trim();
        // Only the wake word was picked up: listen for the request itself.
        if (/^(hey |hi )?jarvis[.!?,]*$/i.test(text)) continue;
        if (!text || this.cancelled) return;
        const reply = await this.answer(text);
        if (this.cancelled) return;
        await this.voice.speak(reply.content);
        expectsReply = Boolean(reply.metadata?.awaiting || (reply.metadata?.approval && !reply.resolution));
      }
    } catch (err: any) {
      this.error.set(err.message);
    } finally {
      this.active = false;
    }
  }

  cancel(): void {
    this.cancelled = true;
    if (this.streamId) this.chat.stop(this.streamId).catch(() => undefined);
    this.voice.stopRecording();
    this.voice.stopSpeaking();
  }

  async startHandsFree(): Promise<void> {
    this.error.set(null);
    this.starting.set(true);
    try {
      this.stopWake = await this.voice.waitForWakeWord(
        () => void this.talk(),
        (reason) => {
          this.handsFree.set(false);
          this.error.set(reason);
        }
      );
      this.handsFree.set(true);
    } catch (err: any) {
      this.error.set(err.message);
    } finally {
      this.starting.set(false);
    }
  }

  stopHandsFree(): void {
    this.stopWake?.();
    this.stopWake = null;
    this.handsFree.set(false);
  }

  private async answer(text: string): Promise<ChatMessage> {
    const previous = this.messages().at(-1);
    this.messages.update((list) => [...list, { id: '', role: 'user', content: text }]);

    const approval = previous?.resolution ? undefined : previous?.metadata?.approval;
    const decision = approval && yesOrNo(text);
    if (approval && decision) {
      const content = await this.whileThinking(() => this.approvals.resolve(approval.id, decision));
      this.update(previous!, { resolution: content });
      const reply: ChatMessage = { id: '', role: 'assistant', content };
      this.messages.update((list) => [...list, reply]);
      return reply;
    }

    let reply: ChatMessage = { id: '', role: 'assistant', content: '' };
    this.messages.update((list) => [...list, reply]);
    const change = (changes: Partial<ChatMessage>) => (reply = this.update(reply, changes));
    try {
      const done = await this.whileThinking(() =>
        this.chat.send(
          { conversationId: this.conversationId, message: text },
          {
            onMeta: (meta) => {
              this.conversationId = meta.conversationId;
              this.streamId = meta.streamId;
            },
            onToken: (token) => change({ content: reply.content + token }),
          }
        )
      );
      return change({ id: done?.messageId ?? '', metadata: done?.metadata });
    } catch (err) {
      if (!reply.content) this.messages.update((list) => list.filter((m) => m !== reply));
      throw err;
    } finally {
      this.streamId = undefined;
    }
  }

  /** Records how an approval was answered with the on-screen buttons. */
  resolved(message: ChatMessage, resolution: string): void {
    this.update(message, { resolution });
  }

  private update(message: ChatMessage, changes: Partial<ChatMessage>): ChatMessage {
    const next = { ...message, ...changes };
    this.messages.update((list) => list.map((m) => (m === message ? next : m)));
    return next;
  }

  private async whileThinking<T>(work: () => Promise<T>): Promise<T> {
    this.thinking.set(true);
    try {
      return await work();
    } finally {
      this.thinking.set(false);
    }
  }
}
