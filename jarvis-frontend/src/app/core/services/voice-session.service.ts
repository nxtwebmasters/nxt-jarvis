import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { ApprovalsService, yesOrNo } from './approvals.service';
import { AuthService } from './auth.service';
import { ChatMessage, ChatService } from './chat.service';
import { MicrophoneBlockedError, Speech, VoiceService } from './voice.service';

const HANDS_FREE_KEY = 'jarvis_hands_free';
// Said when an answer takes longer than a person would stay silent. The voice service keeps these ready.
const FILLERS = ['Let me see.', 'Hmm, let me think.', 'One moment.'];
const FILLER_AFTER_MS = 1_600;
const RETRY_MS = 3_000;
const MAX_RETRY_MS = 60_000;

/** "Hey" is often misheard as "May", "And" or "A", so any one word before the name counts. */
const WAKE_WORDS = /^(?:[a-z']+,? )?jarvis\b[\s.!?,]*/i;
/** What Whisper tends to write down for a cough or a creaking chair. */
const NOISE = /^(?:you|uh|um|hmm+|mm+|oh|so|\W*|\[.*\]|\(.*\))[.!?,]*$/i;
const THANKS = /^(?:(?:okay|ok|great|perfect|no|alright),? )?(?:thanks|thank you|cheers)(?: (?:a lot|so much|very much))?(?:,? (?:jarvis|that'?s (?:all|it)))?[.!]*$/i;
const GOODBYE =
  /^(?:(?:okay|ok|no|alright|right),? )?(?:that(?:'s| is|'ll be| will be) (?:all|it|everything)(?: for now)?|good ?bye|bye(?: bye)?|good night|stop(?: listening| talking)?|never ?mind|go to sleep|be quiet|nothing(?: else)?|see you(?: later)?)(?:,? (?:thanks|thank you))?(?:,? jarvis)?[.!]*$/i;

/** Whether this ends the conversation, and what Jarvis says to it. */
export function farewell(text: string): string | null {
  if (THANKS.test(text)) return 'Anytime.';
  if (!GOODBYE.test(text)) return null;
  return /night/i.test(text) ? 'Good night.' : /bye|see you/i.test(text) ? 'Talk to you later.' : 'Alright.';
}

/** A spoken conversation. It lives outside the Voice page, so "Hey Jarvis" works everywhere in the app. */
@Injectable({ providedIn: 'root' })
export class VoiceSessionService {
  private readonly voice = inject(VoiceService);
  private readonly chat = inject(ChatService);
  private readonly approvals = inject(ApprovalsService);

  readonly handsFree = signal(false);
  readonly starting = signal(false);
  /** Another tab already listens; two would both answer. */
  readonly elsewhere = signal(false);
  /** The browser has not been asked for the microphone yet. */
  readonly invite = signal(false);
  readonly thinking = signal(false);
  /** Listening for a follow-up, so "Hey Jarvis" is not needed. */
  readonly inConversation = signal(false);
  readonly messages = signal<ChatMessage[]>([]);
  readonly error = signal<string | null>(null);
  readonly state = computed(() =>
    this.voice.recording() ? 'listening' : this.voice.speaking() ? 'speaking' : this.thinking() ? 'thinking' : 'idle'
  );

  private conversationId?: string;
  private streamId?: string;
  private listening: AbortController | null = null;
  private speech: Speech | null = null;
  private active = false;
  private cancelled = false;
  private interrupted = false;
  private fillers = 0;

  constructor() {
    const auth = inject(AuthService);
    effect(() => {
      if (auth.signedIn()) {
        void this.resumeHandsFree();
        return;
      }
      this.stopListening();
      this.invite.set(false);
      this.cancel();
      this.newConversation();
    });
  }

  newConversation(): void {
    this.conversationId = undefined;
    this.messages.set([]);
    this.error.set(null);
  }

  /** Holds a conversation: listens, answers aloud, and listens again until the user falls silent or says goodbye. */
  async talk({ called = false } = {}): Promise<void> {
    if (this.active) return;
    this.active = true;
    this.cancelled = false;
    this.interrupted = false;
    this.error.set(null);
    this.voice.warm(true);
    try {
      let followUp = false;
      let misheard = 0;
      while (!this.cancelled) {
        const heard = await this.whileThinking(() => this.voice.listen({ followUp, called }));
        if (this.cancelled || (heard === null && !called)) return;
        const text = heard?.trim().replace(WAKE_WORDS, '') ?? '';
        const nameOnly = !text && (called || heard?.trim());
        this.interrupted = false;
        called = false;
        if (nameOnly) {
          await this.reply('Yes?');
          called = this.interrupted;
          followUp = !called;
          continue;
        }
        if (NOISE.test(text)) {
          if (++misheard > 1) return;
          followUp = true;
          continue;
        }
        misheard = 0;

        const previous = this.messages().at(-1);
        const deciding = previous?.metadata?.approval && !previous.resolution && yesOrNo(text);
        const goodbye = deciding ? null : farewell(text);
        if (goodbye) return await this.reply(goodbye);

        await this.answer(text);
        if (this.cancelled) return;
        if (!this.interrupted) await this.speech?.end();
        this.inConversation.set(true);
        // Right after "Hey Jarvis" the first words are already in the buffer; after an answer it holds Jarvis's own voice.
        called = this.interrupted;
        followUp = !called;
      }
    } catch (err: any) {
      this.voice.stopSpeaking();
      this.error.set(err.message);
    } finally {
      this.inConversation.set(false);
      this.active = false;
    }
  }

  /** "Hey Jarvis" starts a conversation, or cuts Jarvis short in the middle of one. */
  private wake(): void {
    if (!this.active) return void this.talk({ called: true });
    if (this.voice.recording()) return;
    this.interrupted = true;
    this.stopAnswer();
  }

  cancel(): void {
    this.cancelled = true;
    this.stopAnswer();
    this.voice.stopRecording();
  }

  private stopAnswer(): void {
    if (this.streamId) this.chat.stop(this.streamId).catch(() => undefined);
    this.voice.stopSpeaking();
  }

  /** Starts listening when the app opens, if the user did not turn it off. */
  private async resumeHandsFree(): Promise<void> {
    if (localStorage.getItem(HANDS_FREE_KEY) === 'off' || this.listening) return;
    const permission = await navigator.permissions?.query({ name: 'microphone' as PermissionName }).catch(() => null);
    if (permission?.state === 'granted') this.startHandsFree();
    else if (permission?.state !== 'denied') this.invite.set(true);
  }

  startHandsFree(): void {
    if (this.listening) return;
    localStorage.setItem(HANDS_FREE_KEY, 'on');
    this.invite.set(false);
    this.error.set(null);
    this.voice.warm(true);
    const run = (this.listening = new AbortController());
    void this.keepListening(run.signal).finally(() => {
      if (this.listening !== run) return;
      this.listening = null;
      this.starting.set(false);
      this.elsewhere.set(false);
    });
  }

  /** Turned off by the user, so it also stays off next time. */
  stopHandsFree(): void {
    localStorage.setItem(HANDS_FREE_KEY, 'off');
    this.invite.set(false);
    this.stopListening();
  }

  private stopListening(): void {
    this.listening?.abort();
    this.listening = null;
    this.handsFree.set(false);
    this.starting.set(false);
    this.elsewhere.set(false);
  }

  private async keepListening(stop: AbortSignal): Promise<void> {
    this.starting.set(true);
    const waiting = setTimeout(() => this.elsewhere.set(true), 1_000);
    await navigator.locks
      .request('jarvis-microphone', { signal: stop }, async () => {
        clearTimeout(waiting);
        this.elsewhere.set(false);
        let delay = RETRY_MS;
        while (!stop.aborted) {
          this.starting.set(true);
          let close: (() => void) | undefined;
          try {
            let lost: (reason: string) => void = () => undefined;
            const ended = new Promise<string | null>((resolve) => {
              lost = resolve;
              stop.addEventListener('abort', () => resolve(null), { once: true });
            });
            close = await this.voice.waitForWakeWord(() => this.wake(), lost);
            if (stop.aborted) return;
            this.starting.set(false);
            this.handsFree.set(true);
            this.error.set(null);
            delay = RETRY_MS;
            const reason = await ended;
            if (reason) this.error.set(`${reason} Reconnecting…`);
          } catch (err: any) {
            if (stop.aborted) return;
            this.error.set(err.message);
            if (err instanceof MicrophoneBlockedError) return;
          } finally {
            close?.();
            if (!stop.aborted) this.handsFree.set(false);
          }
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, delay);
            stop.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
          });
          delay = Math.min(delay * 2, MAX_RETRY_MS);
        }
      })
      .catch((err) => {
        if (!stop.aborted) this.error.set(err.message);
      });
    clearTimeout(waiting);
  }

  private async answer(text: string): Promise<void> {
    const previous = this.messages().at(-1);
    this.messages.update((list) => [...list, { id: '', role: 'user', content: text }]);

    const approval = previous?.resolution ? undefined : previous?.metadata?.approval;
    const decision = approval && yesOrNo(text);
    if (approval && decision) {
      const content = await this.whileThinking(() => this.approvals.resolve(approval.id, decision));
      this.update(previous!, { resolution: content });
      this.messages.update((list) => [...list, { id: '', role: 'assistant', content }]);
      if (!this.cancelled && !this.interrupted) this.speak(content);
      return;
    }

    const speech = (this.speech = this.voice.startSpeech());
    let spoken = '';
    const filler = setTimeout(() => {
      if (this.cancelled || this.interrupted) return;
      speech.fill(FILLERS[this.fillers++ % FILLERS.length]);
    }, FILLER_AFTER_MS);
    let reply: ChatMessage = { id: '', role: 'assistant', content: '' };
    this.messages.update((list) => [...list, reply]);
    const change = (changes: Partial<ChatMessage>) => (reply = this.update(reply, changes));
    const drop = () => this.messages.update((list) => list.filter((m) => m !== reply));
    try {
      const done = await this.whileThinking(() =>
        this.chat.send(
          { conversationId: this.conversationId, message: text, spoken: true },
          {
            onMeta: (meta) => {
              this.conversationId = meta.conversationId;
              this.streamId = meta.streamId;
              if (this.cancelled || this.interrupted) this.stopAnswer();
            },
            onToken: (token, say) => {
              change({ content: reply.content + token });
              spoken += say ?? token;
              if (!this.cancelled && !this.interrupted) speech.update(spoken);
            },
          }
        )
      );
      change({ id: done?.messageId ?? '', metadata: done?.metadata });
      if (!reply.content) drop();
    } catch (err) {
      if (!reply.content) drop();
      clearTimeout(filler);
      throw err;
    } finally {
      this.streamId = undefined;
    }
  }

  private speak(text: string): void {
    this.speech = this.voice.startSpeech();
    this.speech.update(text);
  }

  /** A short remark that is not part of the written conversation. */
  private async reply(text: string): Promise<void> {
    this.speak(text);
    await this.speech!.end();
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
