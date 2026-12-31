import { Component, computed, inject } from '@angular/core';
import { VoiceService } from '../../core/services/voice.service';
import { VoiceSessionService } from '../../core/services/voice-session.service';
import { ApprovalCardComponent } from '../../shared/approval-card.component';
import { MarkdownPipe } from '../../shared/markdown.pipe';

@Component({
  selector: 'app-voice',
  standalone: true,
  imports: [MarkdownPipe, ApprovalCardComponent],
  template: `
    <div class="page">
      <div>
        <h1 class="page-title">Voice</h1>
        <p class="page-note">Speech is processed on this computer. Audio is never stored or sent to the internet.</p>
      </div>
      @if (session.error()) {
        <div class="alert" role="alert">{{ session.error() }}</div>
      }
      <div class="card flex flex-col items-center gap-4 py-8 text-center">
        <button
          class="h-28 w-28 rounded-full border-2 text-sm font-semibold transition"
          [class]="session.state() === 'idle' ? 'border-sky-400 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30' : 'animate-pulse border-emerald-400 bg-emerald-500/20 text-emerald-200'"
          (click)="press()"
        >
          {{ buttonLabel() }}
        </button>
        <p class="text-sm text-slate-300" aria-live="polite">{{ hint() }}</p>
        <button class="btn" [class.btn-danger]="session.handsFree()" [disabled]="session.starting()" (click)="toggleHandsFree()">
          {{ session.starting() ? 'Starting…' : session.handsFree() ? 'Turn off "Hey Jarvis"' : 'Turn on "Hey Jarvis"' }}
        </button>
        <p class="max-w-md text-xs text-slate-500">
          While it is on, "Hey Jarvis" works on every page. Keep this browser tab open.
        </p>
      </div>

      @if (session.messages().length) {
        <div class="card space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="card-title">This conversation</h2>
            <button class="btn btn-small" [disabled]="session.state() !== 'idle'" (click)="session.newConversation()">Start over</button>
          </div>
          @for (m of session.messages(); track $index) {
            <div class="text-sm">
              <div class="text-xs text-slate-500">{{ m.role === 'user' ? 'You' : 'Jarvis' }}</div>
              <div class="markdown text-slate-200" [innerHTML]="m.content | markdown"></div>
              @if (m.metadata?.approval; as approval) {
                @if (m.resolution) {
                  <p class="text-xs text-slate-500">Answered.</p>
                } @else {
                  <app-approval class="mt-2 block" [approval]="approval" (resolved)="session.resolved(m, $event)" />
                }
              }
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class VoiceComponent {
  readonly session = inject(VoiceSessionService);
  private readonly voice = inject(VoiceService);

  readonly buttonLabel = computed(() => ({ idle: 'Talk', listening: 'Done', thinking: 'Cancel', speaking: 'Stop' })[this.session.state()]);
  readonly hint = computed(() => {
    switch (this.session.state()) {
      case 'listening': return 'Listening. I stop when you pause.';
      case 'thinking': return 'Working on it…';
      case 'speaking': return 'Speaking…';
      default: return this.session.handsFree() ? 'Say "Hey Jarvis", then your request.' : 'Press Talk and say, for example, "Remind me to call Ali tomorrow at 3".';
    }
  });

  press(): void {
    switch (this.session.state()) {
      case 'idle': return void this.session.talk();
      case 'listening': return this.voice.stopRecording();
      default: return this.session.cancel();
    }
  }

  toggleHandsFree(): void {
    if (this.session.handsFree()) this.session.stopHandsFree();
    else void this.session.startHandsFree();
  }
}
