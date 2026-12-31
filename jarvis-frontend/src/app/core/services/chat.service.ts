import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface ConversationItem {
  id: string;
  title: string;
  agentName: string;
  modelName?: string | null;
  isPinned: boolean;
  updatedAt: string;
}

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  modelUsed?: string;
  feedbackScore?: number | null;
  createdAt?: string;
}

@Injectable({ providedIn: 'root' })
export class ChatService {
  private readonly http = inject(HttpClient);

  private authHeaders(): HttpHeaders {
    const token = localStorage.getItem('jarvis_access_token') || '';
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }

  listConversations(search?: string): Observable<{ success: boolean; data: { conversations: ConversationItem[] } }> {
    const q = search ? `?search=${encodeURIComponent(search)}` : '';
    return this.http.get<{ success: boolean; data: { conversations: ConversationItem[] } }>(
      `${environment.apiBaseUrl}/conversations${q}`,
      { headers: this.authHeaders() }
    );
  }

  getConversation(id: string): Observable<{ success: boolean; data: { conversation: ConversationItem & { messages: ChatMessageItem[] } } }> {
    return this.http.get<{ success: boolean; data: { conversation: ConversationItem & { messages: ChatMessageItem[] } } }>(
      `${environment.apiBaseUrl}/conversations/${id}`,
      { headers: this.authHeaders() }
    );
  }

  deleteConversation(id: string): Observable<unknown> {
    return this.http.delete(`${environment.apiBaseUrl}/conversations/${id}`, { headers: this.authHeaders() });
  }

  setFeedback(messageId: string, score: -1 | 0 | 1): Observable<unknown> {
    return this.http.post(
      `${environment.apiBaseUrl}/conversations/messages/${messageId}/feedback`,
      { score },
      { headers: this.authHeaders() }
    );
  }

  stopStream(streamId: string): Observable<unknown> {
    return this.http.post(
      `${environment.apiBaseUrl}/assistant/chat/${streamId}/stop`,
      {},
      { headers: this.authHeaders() }
    );
  }

  async streamMessage(
    payload: { conversationId?: string; message: string; model?: string; regenerate?: boolean },
    handlers: {
      onMeta?: (meta: { streamId: string; conversationId: string; model: string }) => void;
      onToken: (token: string) => void;
      onDone: (done: { messageId: string; conversationId: string; model: string; latencyMs?: number }) => void;
      onError: (err: string) => void;
    }
  ): Promise<void> {
    const token = localStorage.getItem('jarvis_access_token') || '';
    const res = await fetch(`${environment.apiBaseUrl}/assistant/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok || !res.body) {
      handlers.onError(`Request failed (${res.status}). Please sign in first.`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let currentEvent = 'message';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          const data = JSON.parse(line.slice(5).trim());
          if (currentEvent === 'meta') handlers.onMeta?.(data);
          else if (currentEvent === 'token') handlers.onToken(data.content ?? '');
          else if (currentEvent === 'done') handlers.onDone(data);
          else if (currentEvent === 'error') handlers.onError(data.message ?? 'Stream error');
        }
      }
    }
  }
}
