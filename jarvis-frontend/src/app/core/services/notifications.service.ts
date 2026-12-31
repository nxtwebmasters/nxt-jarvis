import { Injectable, effect, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { SettingsService } from './settings.service';
import { VoiceService } from './voice.service';

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  category: string;
  channel: string;
  isRead: boolean;
  createdAt: string;
}

const POLL_MS = 15_000;

@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly api = inject(ApiService);
  private readonly settings = inject(SettingsService);
  private readonly voice = inject(VoiceService);

  readonly items = signal<AppNotification[]>([]);
  readonly unread = signal(0);
  readonly toasts = signal<AppNotification[]>([]);
  private seen: Set<string> | null = null;

  constructor() {
    const auth = inject(AuthService);
    effect((onCleanup) => {
      if (!auth.signedIn()) {
        this.seen = null;
        this.items.set([]);
        this.toasts.set([]);
        this.unread.set(0);
        return;
      }
      void this.refresh();
      const timer = setInterval(() => void this.refresh(), POLL_MS);
      onCleanup(() => clearInterval(timer));
    });
  }

  async refresh(): Promise<void> {
    const data = await this.api
      .get<{ notifications: AppNotification[]; unread: number }>('/notifications')
      .catch(() => null);
    if (!data) return;
    this.items.set(data.notifications);
    this.unread.set(data.unread);

    const unreadNow = data.notifications.filter((n) => !n.isRead);
    // On first load, show only reminders that fired while the page was closed.
    const fresh = this.seen
      ? unreadNow.filter((n) => !this.seen!.has(n.id))
      : unreadNow.filter((n) => n.category === 'REMINDER');
    this.seen = new Set(data.notifications.map((n) => n.id));
    for (const n of fresh.filter((f) => f.channel !== 'SILENT').slice(0, 3)) this.alert(n);
  }

  dismiss(id: string): void {
    this.toasts.update((list) => list.filter((n) => n.id !== id));
    void this.markRead(id);
  }

  async markRead(id: string): Promise<void> {
    await this.api.patch(`/notifications/${id}/read`, {});
    await this.refresh();
  }

  async markAllRead(): Promise<void> {
    await this.api.post('/notifications/read-all');
    this.toasts.set([]);
    await this.refresh();
  }

  async clearRead(): Promise<void> {
    await this.api.delete('/notifications/read');
    await this.refresh();
  }

  private alert(n: AppNotification): void {
    this.toasts.update((list) => [...list, n].slice(-4));
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(`Jarvis: ${n.title}`, { body: n.body.slice(0, 200), tag: n.id });
    }
    if (n.category === 'REMINDER' && this.settings.current()?.voiceEnabled && !this.voice.recording()) {
      // The browser may block sound until the page has been clicked.
      this.voice.speak(`Reminder. ${n.body}`).catch(() => undefined);
    }
  }
}
