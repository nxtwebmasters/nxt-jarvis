import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';

export interface MessageMetadata {
  tool?: string;
  approval?: { id: string; description: string };
  awaiting?: string;
  stopped?: boolean;
  /** Why another model than the chosen one answered. */
  notice?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  modelUsed?: string | null;
  feedbackScore?: number | null;
  metadata?: MessageMetadata | null;
  /** Local only: how the user answered an approval in this message. */
  resolution?: string;
}

export interface StreamHandlers {
  onMeta?: (meta: { streamId: string; conversationId: string; model: string }) => void;
  /** `speech` is how to say the text aloud, when that differs from how it is written. */
  onToken: (token: string, speech?: string) => void;
}

export interface ChatDone {
  messageId: string;
  conversationId: string;
  model: string | null;
  metadata: MessageMetadata;
}

@Injectable({ providedIn: 'root' })
export class ChatService {
  private readonly api = inject(ApiService);

  /** A message typed on another page, for the Chat page to send when it opens. */
  readonly handover = signal<string | null>(null);

  /** Sends a message and resolves when the reply is complete, or with null if it was stopped. */
  async send(
    payload: { conversationId?: string; message: string; model?: string; agentName?: string; regenerate?: boolean; spoken?: boolean },
    handlers: StreamHandlers
  ): Promise<ChatDone | null> {
    const res = await this.api.fetch('/assistant/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return null;
      buffer += value;
      const events = buffer.split('\n\n');
      buffer = events.pop()!;
      for (const event of events) {
        const type = event.match(/^event: (.*)$/m)?.[1];
        const data = JSON.parse(event.match(/^data: (.*)$/m)?.[1] ?? '{}');
        if (type === 'meta') handlers.onMeta?.(data);
        else if (type === 'token') handlers.onToken(data.content, data.speech);
        else if (type === 'done') return data;
        else if (type === 'error') throw new Error(data.message);
      }
    }
  }

  stop(streamId: string): Promise<unknown> {
    return this.api.post(`/assistant/chat/${streamId}/stop`);
  }
}
