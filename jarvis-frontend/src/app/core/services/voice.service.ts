import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';

const SAMPLE_RATE = 16_000;
const CHUNK_MS = 80;
const MAX_RECORDING_MS = 30_000;
const NO_SPEECH_MS = 6_000;
const SILENCE_MS = 1_300;
// Kept from before the wake word fires, so "Hey Jarvis, remind me..." loses no words.
const PRE_ROLL_CHUNKS = 6;

/** Sends microphone audio to the main thread in 80 ms pieces of 16-bit PCM. */
const PCM_WORKLET = `
class Pcm extends AudioWorkletProcessor {
  constructor() { super(); this.out = new Int16Array(${(SAMPLE_RATE * CHUNK_MS) / 1000}); this.n = 0; }
  process([input]) {
    for (const s of input[0] ?? []) {
      this.out[this.n++] = Math.max(-1, Math.min(1, s)) * 32767;
      if (this.n === this.out.length) { this.port.postMessage(this.out.slice()); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('pcm', Pcm);`;

type Chunk = Int16Array<ArrayBuffer>;

export function speakable(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' (code) ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*[-*]\s+(.*[^.!?:])$/gm, '$1.')
    .replace(/[*_`#>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function loudness(chunk: Chunk): number {
  let sum = 0;
  for (const s of chunk) sum += (s / 32768) ** 2;
  return Math.sqrt(sum / chunk.length);
}

function toWav(chunks: Chunk[]): Blob {
  const bytes = chunks.reduce((n, c) => n + c.byteLength, 0);
  const header = new DataView(new ArrayBuffer(44));
  const text = (at: number, value: string) => [...value].forEach((c, i) => header.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  header.setUint32(4, 36 + bytes, true);
  text(8, 'WAVEfmt ');
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true); // PCM
  header.setUint16(22, 1, true); // mono
  header.setUint32(24, SAMPLE_RATE, true);
  header.setUint32(28, SAMPLE_RATE * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  text(36, 'data');
  header.setUint32(40, bytes, true);
  return new Blob([header.buffer, ...chunks], { type: 'audio/wav' });
}

/** Microphone, speech and wake word. All audio is processed by the local voice service. */
@Injectable({ providedIn: 'root' })
export class VoiceService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  readonly recording = signal(false);
  readonly speaking = signal(false);

  /** Receives audio while recording. */
  private sink: ((chunk: Chunk) => void) | null = null;
  private finishRecording: (() => void) | null = null;
  /** The last moments heard while waiting for the wake word; null when not waiting. */
  private recent: Chunk[] | null = null;
  private audio: HTMLAudioElement | null = null;
  private endSpeech: (() => void) | null = null;

  /** Records until the speaker pauses or stopRecording() is called, then returns the text ('' if nothing was said). */
  async listen(): Promise<string> {
    if (this.recording()) return '';
    this.stopSpeaking();
    this.recording.set(true);

    const chunks: Chunk[] = [...(this.recent ?? [])];
    let heardSpeech = false;
    let closeMic: (() => void) | null = null;
    try {
      const finished = new Promise<void>((resolve) => {
        let noise = 0.004;
        let elapsed = 0;
        let quiet = 0;
        this.finishRecording = resolve;
        this.sink = (chunk) => {
          chunks.push(chunk);
          const level = loudness(chunk);
          // Follow the background noise, so a fan is not mistaken for speech.
          noise = Math.max(0.001, level < noise ? level : noise * 1.02);
          elapsed += CHUNK_MS;
          quiet += CHUNK_MS;
          if (level > Math.max(0.01, noise * 3)) {
            heardSpeech = true;
            quiet = 0;
          }
          if (elapsed >= MAX_RECORDING_MS || quiet >= (heardSpeech ? SILENCE_MS : NO_SPEECH_MS)) resolve();
        };
      });
      if (!this.recent) closeMic = await this.openMicrophone((chunk) => this.sink?.(chunk));
      await finished;
    } finally {
      this.sink = null;
      this.finishRecording = null;
      closeMic?.();
      this.recording.set(false);
    }
    if (!heardSpeech) return '';

    const res = await this.api.fetch('/assistant/voice/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: toWav(chunks),
    });
    return (await res.json()).data.text;
  }

  stopRecording(): void {
    this.finishRecording?.();
  }

  /** Speaks the text; resolves when finished or interrupted. */
  async speak(markdown: string): Promise<void> {
    this.stopSpeaking();
    const text = speakable(markdown).slice(0, 1500);
    if (!text) return;
    this.speaking.set(true);
    let interrupted = false;
    let finish: () => void = () => undefined;
    this.endSpeech = () => {
      interrupted = true;
      finish();
    };
    try {
      const res = await this.api.fetch('/assistant/voice/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const blob = await res.blob();
      if (interrupted) return;
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      this.audio = audio;
      try {
        await new Promise<void>((resolve, reject) => {
          finish = resolve;
          audio.onended = () => resolve();
          audio.onerror = () => reject(new Error('Could not play the reply.'));
          audio.play().catch((err) => (interrupted ? resolve() : reject(err)));
        });
      } finally {
        audio.pause();
        URL.revokeObjectURL(url);
      }
    } finally {
      if (!interrupted) this.speaking.set(false);
    }
  }

  stopSpeaking(): void {
    this.audio?.pause();
    this.audio = null;
    this.endSpeech?.();
    this.endSpeech = null;
    this.speaking.set(false);
  }

  /** Listens for "Hey Jarvis". The returned function stops listening. */
  async waitForWakeWord(onWake: () => void, onLost: (reason: string) => void): Promise<() => void> {
    // An expired token would be refused, so make sure it is current.
    await this.api.get('/users/me/settings');
    const recent: Chunk[] = [];
    let ws: WebSocket | null = null;
    let stopped = false;
    const closeMic = await this.openMicrophone((chunk) => {
      recent.push(chunk);
      if (recent.length > PRE_ROLL_CHUNKS) recent.shift();
      this.sink?.(chunk);
      if (ws?.readyState === WebSocket.OPEN) ws.send(chunk);
    });
    const stop = () => {
      stopped = true;
      ws?.close();
      closeMic();
      this.stopRecording();
      this.recent = null;
    };
    try {
      const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/wake`);
      await new Promise<void>((resolve, reject) => {
        socket.onopen = () => socket.send(JSON.stringify({ token: this.auth.accessToken() }));
        socket.onmessage = () => resolve(); // {"event":"ready"}
        socket.onclose = () => reject(new Error('Wake word detection is not available. Check the voice service.'));
      });
      ws = socket;
      this.recent = recent;
      socket.onmessage = (e) => {
        if (!stopped && JSON.parse(e.data).event === 'wake') onWake();
      };
      socket.onclose = () => {
        if (stopped) return;
        stop();
        onLost('Lost the connection to the voice service.');
      };
      return stop;
    } catch (err) {
      stop();
      throw err;
    }
  }

  private async openMicrophone(onChunk: (chunk: Chunk) => void): Promise<() => void> {
    if (!navigator.mediaDevices) {
      throw new Error('The microphone only works at http://localhost or over HTTPS.');
    }
    const stream = await navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      .catch(() => {
        throw new Error('Jarvis cannot use the microphone. Allow it in the browser address bar, then try again.');
      });
    const context = new AudioContext({ sampleRate: SAMPLE_RATE });
    const close = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (context.state !== 'closed') void context.close();
    };
    const worklet = URL.createObjectURL(new Blob([PCM_WORKLET], { type: 'text/javascript' }));
    try {
      await context.audioWorklet.addModule(worklet);
      const node = new AudioWorkletNode(context, 'pcm');
      node.port.onmessage = (e) => onChunk(e.data);
      context.createMediaStreamSource(stream).connect(node);
      return close;
    } catch {
      close();
      throw new Error('This browser cannot record audio for Jarvis. Use Chrome or Edge.');
    } finally {
      URL.revokeObjectURL(worklet);
    }
  }
}
