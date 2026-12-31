import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-voice',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 class="text-2xl font-semibold text-white">Voice Assistant</h1>
        <p class="text-sm text-slate-400 mt-1">
          Local speech-to-text (faster-whisper), wake word (openWakeWord), and Piper TTS
        </p>
      </div>

      <div class="p-5 rounded-xl bg-jarvis-card border border-jarvis-border space-y-3">
        <div class="flex items-center justify-between">
          <span class="text-sm font-medium text-white">Voice Engine Status</span>
          <span class="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-sky-300">
            {{ status()?.status || 'checking...' }}
          </span>
        </div>
        @if (status()?.capabilities; as cap) {
          <div class="grid grid-cols-2 gap-3 text-xs text-slate-300">
            <div>Wake Phrase: <span class="text-white">{{ cap.wake_phrase }}</span></div>
            <div>Whisper Model: <span class="text-white">{{ cap.whisper_model }}</span></div>
            <div>Piper Voice: <span class="text-white">{{ cap.piper_voice }}</span></div>
            <div>Faster-Whisper: <span class="text-white">{{ cap.faster_whisper_installed ? 'Ready' : 'Missing' }}</span></div>
          </div>
        }
      </div>

      <div class="p-8 rounded-xl bg-jarvis-card border border-jarvis-border text-center space-y-4">
        <button
          (click)="toggleRecording()"
          class="px-8 py-4 rounded-full font-semibold text-sm transition"
          [class]="recording() ? 'bg-rose-500 text-white animate-pulse' : 'bg-sky-500 hover:bg-sky-400 text-slate-950'"
        >
          {{ recording() ? 'Stop Listening' : 'Push to Talk' }}
        </button>
        <p class="text-xs text-slate-400">
          Browser microphone capture uses Web Audio API; audio is processed locally by jarvis-voice.
        </p>
        @if (transcript()) {
          <div class="p-3 rounded-lg bg-jarvis-bg border border-jarvis-border text-sm text-slate-200">
            {{ transcript() }}
          </div>
        }
      </div>
    </div>
  `,
})
export class VoiceComponent implements OnInit {
  private readonly http = inject(HttpClient);
  readonly status = signal<any>(null);
  readonly recording = signal(false);
  readonly transcript = signal<string | null>(null);
  private mediaRecorder: MediaRecorder | null = null;

  private headers(): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${localStorage.getItem('jarvis_access_token') || ''}` });
  }

  ngOnInit(): void {
    this.http.get<any>(`${environment.apiBaseUrl}/assistant/voice/status`, { headers: this.headers() }).subscribe({
      next: (res) => this.status.set(res.data),
      error: () => this.status.set({ status: 'down' }),
    });
  }

  async toggleRecording(): Promise<void> {
    if (this.recording()) {
      this.mediaRecorder?.stop();
      this.recording.set(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.mediaRecorder = new MediaRecorder(stream);
      this.mediaRecorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        this.transcript.set('Audio captured. Connect jarvis-voice container for local Whisper transcription.');
      };
      this.mediaRecorder.start();
      this.recording.set(true);
    } catch {
      this.transcript.set('Microphone permission denied or unavailable.');
    }
  }
}
