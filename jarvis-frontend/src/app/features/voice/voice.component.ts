import { Component, computed, inject } from '@angular/core';
import { SettingsService } from '../../core/services/settings.service';
import { VoiceService } from '../../core/services/voice.service';
import { VoiceSessionService } from '../../core/services/voice-session.service';
import { ApprovalCardComponent } from '../../shared/approval-card.component';
import { MarkdownPipe } from '../../shared/markdown.pipe';
import { cloudService } from '../../shared/model-label';

@Component({
  selector: 'app-voice',
  standalone: true,
  imports: [MarkdownPipe, ApprovalCardComponent],
  template: `
    <div class="page">
      <div>
        <h1 class="page-title">Voice</h1>
        <p class="page-note">Audio is processed on this computer and never stored or sent to the internet.
          @if (cloud(); as name) { The words you say go to {{ name }}, the AI model you chose. }</p>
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
        <button class="btn" [class.btn-danger]="session.handsFree()" (click)="toggleHandsFree()">
          {{ session.handsFree() || session.starting() ? 'Turn off "Hey Jarvis"' : 'Turn on "Hey Jarvis"' }}
        </button>
        <p class="max-w-md text-xs text-slate-500">
          Say "Hey Jarvis" once, then just talk. After each answer I keep listening for a few seconds, so you can carry on without repeating it.
          Say "that's all" to finish, or "Hey Jarvis" to interrupt me. It works on every page while this tab is open, and starts by itself next time.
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
              @if (m.metadata?.notice) { <p class="text-xs text-amber-300">{{ m.metadata?.notice }}</p> }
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
  private readonly settings = inject(SettingsService);
  readonly cloud = computed(() => cloudService(this.settings.current()?.defaultModel));

  readonly buttonLabel = computed(() => ({ idle: 'Talk', listening: 'Done', thinking: 'Cancel', speaking: 'Stop' })[this.session.state()]);
  readonly hint = computed(() => {
    switch (this.session.state()) {
      case 'listening': return this.session.inConversation() ? 'Go on, I\'m listening. No need to say "Hey Jarvis".' : 'Listening. I stop when you pause.';
      case 'thinking': return 'Working on it…';
      case 'speaking': return 'Speaking…';
      default:
        if (this.voice.needsClick()) return 'Click anywhere on this page once, so the browser lets me listen.';
        if (this.session.elsewhere()) return 'Jarvis is already listening in another tab.';
        if (this.session.starting()) return 'Getting ready to listen…';
        return this.session.handsFree() ? 'Say "Hey Jarvis", then your request.' : 'Press Talk and say, for example, "Remind me to call Ali tomorrow at 3".';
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
    if (this.session.handsFree() || this.session.starting()) this.session.stopHandsFree();
    else this.session.startHandsFree();
  }
}
