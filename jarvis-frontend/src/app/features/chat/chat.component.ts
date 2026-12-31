import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ChatMessageItem, ChatService, ConversationItem } from '../../core/services/chat.service';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="h-[calc(100vh-7rem)] flex gap-4 max-w-7xl mx-auto">
      <!-- Conversations Sidebar -->
      <aside class="w-72 bg-jarvis-card border border-jarvis-border rounded-xl p-3 flex flex-col gap-3">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-semibold text-white">Conversations</h2>
          <button
            (click)="newChat()"
            class="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 text-xs border border-sky-500/30"
          >
            + New
          </button>
        </div>

        <input
          [(ngModel)]="searchQuery"
          (ngModelChange)="loadConversations()"
          placeholder="Search history..."
          class="w-full px-3 py-1.5 rounded-lg bg-jarvis-bg border border-jarvis-border text-xs text-white focus:outline-none focus:border-sky-400"
        />

        <div class="flex-1 overflow-y-auto space-y-1">
          @for (c of conversations(); track c.id) {
            <div
              (click)="selectConversation(c.id)"
              class="p-2.5 rounded-lg cursor-pointer text-xs flex items-center justify-between gap-2 border transition"
              [class]="activeConversationId() === c.id ? 'bg-sky-500/15 border-sky-500/30 text-white' : 'bg-transparent border-transparent text-slate-300 hover:bg-slate-800/50'"
            >
              <span class="truncate">{{ c.title }}</span>
              <button
                (click)="deleteConv(c.id, $event)"
                class="text-slate-500 hover:text-rose-400"
                title="Delete"
              >
                &times;
              </button>
            </div>
          }
        </div>
      </aside>

      <!-- Main Chat Area -->
      <section class="flex-1 bg-jarvis-card border border-jarvis-border rounded-xl flex flex-col overflow-hidden">
        <div class="px-5 py-3 border-b border-jarvis-border flex items-center justify-between">
          <div class="text-sm font-medium text-white">Chat with Jarvis</div>
          <div class="text-xs text-slate-400">
            @if (activeModel()) {
              Model: <span class="text-sky-300">{{ activeModel() }}</span>
            }
          </div>
        </div>

        <div class="flex-1 overflow-y-auto p-5 space-y-4">
          @if (!messages().length) {
            <div class="text-center text-slate-400 text-sm mt-16 space-y-2">
              <div class="text-lg font-medium text-slate-200">How can I help you today?</div>
              <p class="text-xs text-slate-500">
                Try: "Plan my day", "Summarize my pending LeadDesk tasks", or "Remember I prefer deep work in the morning."
              </p>
            </div>
          }

          @for (m of messages(); track $index) {
            <div class="flex" [class]="m.role === 'user' ? 'justify-end' : 'justify-start'">
              <div
                class="max-w-2xl rounded-xl px-4 py-3 text-sm whitespace-pre-wrap"
                [class]="m.role === 'user' ? 'bg-sky-500/20 border border-sky-500/30 text-white' : 'bg-jarvis-bg border border-jarvis-border text-slate-200'"
              >
                <div>{{ m.content }}</div>
                @if (m.role === 'assistant' && m.id) {
                  <div class="mt-2 pt-2 border-t border-jarvis-border/50 flex items-center gap-3 text-xs text-slate-500">
                    <span>{{ m.modelUsed }}</span>
                    <button (click)="feedback(m.id, 1)" class="hover:text-emerald-400">Helpful</button>
                    <button (click)="feedback(m.id, -1)" class="hover:text-rose-400">Needs work</button>
                  </div>
                }
              </div>
            </div>
          }
        </div>

        @if (error()) {
          <div class="mx-5 mb-2 p-2.5 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-200 text-xs">
            {{ error() }}
          </div>
        }

        <form (ngSubmit)="send()" class="p-4 border-t border-jarvis-border flex gap-2">
          <input
            [(ngModel)]="prompt"
            name="prompt"
            placeholder="Message Jarvis..."
            [disabled]="streaming()"
            class="flex-1 px-4 py-2.5 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-white focus:outline-none focus:border-sky-400"
          />
          @if (streaming()) {
            <button
              type="button"
              (click)="stop()"
              class="px-4 py-2.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-sm font-medium"
            >
              Stop
            </button>
          } @else {
            <button
              type="submit"
              [disabled]="!prompt.trim()"
              class="px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm disabled:opacity-50"
            >
              Send
            </button>
          }
        </form>
      </section>
    </div>
  `,
})
export class ChatComponent implements OnInit {
  private readonly chatService = inject(ChatService);

  readonly conversations = signal<ConversationItem[]>([]);
  readonly activeConversationId = signal<string | undefined>(undefined);
  readonly messages = signal<ChatMessageItem[]>([]);
  readonly streaming = signal(false);
  readonly activeModel = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  searchQuery = '';
  prompt = '';
  private currentStreamId: string | null = null;

  ngOnInit(): void {
    this.loadConversations();
  }

  loadConversations(): void {
    this.chatService.listConversations(this.searchQuery || undefined).subscribe({
      next: (res) => this.conversations.set(res.data.conversations),
      error: () => {},
    });
  }

  newChat(): void {
    this.activeConversationId.set(undefined);
    this.messages.set([]);
    this.error.set(null);
  }

  selectConversation(id: string): void {
    this.activeConversationId.set(id);
    this.chatService.getConversation(id).subscribe({
      next: (res) => this.messages.set(res.data.conversation.messages),
      error: (err) => this.error.set(err?.error?.error?.message || 'Failed to load conversation.'),
    });
  }

  deleteConv(id: string, event: Event): void {
    event.stopPropagation();
    this.chatService.deleteConversation(id).subscribe({
      next: () => {
        if (this.activeConversationId() === id) this.newChat();
        this.loadConversations();
      },
    });
  }

  async send(): Promise<void> {
    const text = this.prompt.trim();
    if (!text || this.streaming()) return;

    this.prompt = '';
    this.error.set(null);
    this.streaming.set(true);

    this.messages.update((prev) => [
      ...prev,
      { id: '', role: 'user', content: text },
      { id: '', role: 'assistant', content: '' },
    ]);

    await this.chatService.streamMessage(
      { conversationId: this.activeConversationId(), message: text },
      {
        onMeta: (meta) => {
          this.currentStreamId = meta.streamId;
          this.activeConversationId.set(meta.conversationId);
          this.activeModel.set(meta.model);
        },
        onToken: (token) => {
          this.messages.update((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            copy[copy.length - 1] = { ...last, content: last.content + token };
            return copy;
          });
        },
        onDone: (done) => {
          this.streaming.set(false);
          this.currentStreamId = null;
          this.messages.update((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            copy[copy.length - 1] = { ...last, id: done.messageId, modelUsed: done.model };
            return copy;
          });
          this.loadConversations();
        },
        onError: (err) => {
          this.streaming.set(false);
          this.currentStreamId = null;
          this.error.set(err);
        },
      }
    );
  }

  stop(): void {
    if (this.currentStreamId) {
      this.chatService.stopStream(this.currentStreamId).subscribe();
    }
    this.streaming.set(false);
  }

  feedback(messageId: string, score: -1 | 0 | 1): void {
    this.chatService.setFeedback(messageId, score).subscribe();
  }
}
