import { Component, computed, effect, inject, signal } from '@angular/core';
import { NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/services/auth.service';
import { NotificationsService } from './core/services/notifications.service';
import { SettingsService } from './core/services/settings.service';
import { VoiceSessionService } from './core/services/voice-session.service';
import { VoiceService } from './core/services/voice.service';
import { cloudService } from './shared/model-label';
import { MarkdownPipe } from './shared/markdown.pipe';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MarkdownPipe],
  template: `
    @if (!auth.signedIn()) {
      <main class="min-h-screen p-6"><router-outlet /></main>
    } @else {
      <div class="flex h-dvh">
        @if (menuOpen()) {
          <button class="fixed inset-0 z-20 bg-black/60 md:hidden" aria-label="Close menu" (click)="menuOpen.set(false)"></button>
        }
        <aside
          class="fixed inset-y-0 left-0 z-30 flex w-60 flex-col border-r border-jarvis-border bg-jarvis-surface md:static md:flex"
          [class.hidden]="!menuOpen()"
        >
          <div class="flex items-center gap-3 border-b border-jarvis-border px-5 py-4">
            <div class="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-400/40 bg-sky-500/20 font-bold text-sky-400">J</div>
            <div>
              <div class="font-semibold tracking-wide text-white">JARVIS</div>
              <div class="text-xs text-slate-400">{{ cloud() ? 'Answers by ' + cloud() : 'Runs on this computer' }}</div>
            </div>
          </div>
          <nav class="flex-1 space-y-1 overflow-y-auto p-3 text-sm">
            @for (link of links; track link.path) {
              <a
                [routerLink]="link.path"
                routerLinkActive="!border-sky-500/30 bg-sky-500/15 !text-sky-300"
                class="block rounded-lg border border-transparent px-3 py-2 text-slate-300 transition hover:bg-slate-800/60"
                >{{ link.title }}</a
              >
            }
          </nav>
          <div class="border-t border-jarvis-border p-4 text-sm">
            <div class="truncate text-slate-200">{{ settings.current()?.displayName }}</div>
            <button class="mt-1 text-xs text-slate-400 hover:text-white" (click)="auth.logout()">Sign out</button>
          </div>
        </aside>

        <div class="flex min-w-0 flex-1 flex-col">
          <header class="relative flex h-14 shrink-0 items-center justify-between gap-3 border-b border-jarvis-border bg-jarvis-surface px-4">
            <button class="btn btn-small md:invisible" (click)="menuOpen.set(true)">Menu</button>
            <div class="flex items-center gap-2">
              @if (session.handsFree() || session.starting() || session.state() !== 'idle') {
                <a routerLink="/voice" class="badge badge-ok">{{ voiceLabel() }}</a>
                @if (session.state() !== 'idle') {
                  <button class="btn btn-small" (click)="session.cancel()">Stop</button>
                }
              }
              <button class="btn btn-small" [attr.aria-expanded]="bellOpen()" (click)="bellOpen.set(!bellOpen())">
                Notifications
                @if (notifications.unread()) {
                  <span class="ml-2 rounded-full bg-sky-500 px-1.5 text-slate-950">{{ notifications.unread() }}</span>
                }
              </button>
            </div>

            @if (bellOpen()) {
              <section class="absolute right-3 top-14 z-20 flex max-h-[70vh] w-[min(24rem,calc(100vw-1.5rem))] flex-col rounded-xl border border-jarvis-border bg-jarvis-card shadow-xl" aria-label="Notifications">
                <div class="flex justify-end gap-2 border-b border-jarvis-border p-2">
                  <button class="btn btn-small" (click)="notifications.markAllRead()">Mark all read</button>
                  <button class="btn btn-small" (click)="notifications.clearRead()">Clear read</button>
                </div>
                <div class="overflow-y-auto">
                  @for (n of notifications.items(); track n.id) {
                    <button class="block w-full border-b border-jarvis-border p-3 text-left text-sm hover:bg-slate-800/50" [class.opacity-60]="n.isRead" (click)="notifications.markRead(n.id)">
                      <span class="flex justify-between gap-2">
                        <span class="font-medium text-white">{{ n.title }}</span>
                        <span class="shrink-0 text-xs text-slate-500">{{ settings.dateTime(n.createdAt) }}</span>
                      </span>
                      <span class="markdown mt-1 block text-slate-300" [innerHTML]="n.body | markdown"></span>
                    </button>
                  } @empty {
                    <p class="empty">Nothing yet. Reminders and briefings appear here.</p>
                  }
                </div>
              </section>
            }
          </header>
          @if (session.invite()) {
            <div class="flex flex-wrap items-center gap-3 border-b border-sky-500/30 bg-sky-500/10 px-4 py-2 text-sm text-slate-200">
              <span class="flex-1">Talk to Jarvis without clicking: allow the microphone once, then just say "Hey Jarvis".</span>
              <button class="btn btn-small btn-primary" (click)="session.startHandsFree()">Allow</button>
              <button class="btn btn-small" (click)="session.stopHandsFree()">No thanks</button>
            </div>
          }
          <main class="min-h-0 flex-1 overflow-y-auto p-4 md:p-6"><router-outlet /></main>
        </div>
      </div>

      <div class="fixed right-4 top-16 z-40 w-[min(22rem,calc(100vw-2rem))] space-y-2" role="status">
        @for (n of notifications.toasts(); track n.id) {
          <div class="rounded-xl border border-sky-500/40 bg-jarvis-card p-4 shadow-xl">
            <div class="flex items-start justify-between gap-3">
              <div class="text-sm font-semibold text-white">{{ n.title }}</div>
              <button class="btn btn-small" (click)="notifications.dismiss(n.id)">Dismiss</button>
            </div>
            <div class="markdown mt-1 max-h-40 overflow-y-auto text-sm text-slate-300" [innerHTML]="n.body | markdown"></div>
          </div>
        }
      </div>
    }
  `,
})
export class AppComponent {
  readonly auth = inject(AuthService);
  readonly notifications = inject(NotificationsService);
  readonly settings = inject(SettingsService);
  readonly session = inject(VoiceSessionService);
  private readonly voice = inject(VoiceService);
  readonly cloud = computed(() => cloudService(this.settings.current()?.defaultModel));
  readonly menuOpen = signal(false);
  readonly bellOpen = signal(false);

  readonly links = [
    { path: '/dashboard', title: 'Today' },
    { path: '/chat', title: 'Chat' },
    { path: '/voice', title: 'Voice' },
    { path: '/home', title: 'Home' },
    { path: '/planner', title: 'Planner' },
    { path: '/automations', title: 'Reminders & automations' },
    { path: '/leaddesk', title: 'LeadDesk' },
    { path: '/memory', title: 'Memory' },
    { path: '/agents', title: 'Agents' },
    { path: '/models', title: 'AI models' },
    { path: '/settings', title: 'Settings' },
  ];

  constructor() {
    effect(() => {
      if (this.auth.signedIn()) this.settings.load().catch(() => undefined);
      else this.settings.current.set(null);
    });
    inject(Router).events.subscribe((e) => {
      if (!(e instanceof NavigationStart)) return;
      this.menuOpen.set(false);
      this.bellOpen.set(false);
    });
  }

  voiceLabel(): string {
    if (this.voice.needsClick()) return 'Click anywhere to let me listen';
    const idle = this.session.elsewhere() ? 'Listening in another tab' : this.session.handsFree() ? 'Say "Hey Jarvis"' : 'Getting ready…';
    return { idle, listening: this.session.inConversation() ? 'Go on, I\'m listening…' : 'Listening…', thinking: 'Thinking…', speaking: 'Speaking…' }[this.session.state()];
  }
}
