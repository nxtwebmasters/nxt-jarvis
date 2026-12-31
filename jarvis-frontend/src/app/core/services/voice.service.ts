import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';

const SAMPLE_RATE = 16_000;
const CHUNK_MS = 80;
const MAX_RECORDING_MS = 30_000;
const NO_SPEECH_MS = 6_000;
// After a bare "Hey Jarvis" the user is waiting for a sign of life.
const CALLED_MS = 1_800;
// How long Jarvis waits for a follow-up after answering.
const FOLLOW_UP_MS = 9_000;
// Ignored after an answer: the room may still echo Jarvis's last word.
const ECHO_MS = 240;
// A click or a cough is shorter than this.
const MIN_SPEECH_MS = 240;
const SILENCE_MS = 1_000;
// Halfway through that pause the words are already being written down, in case nothing more comes.
const GUESS_MS = 480;
const MAX_SPOKEN = 1500;
// Sentences after the first are spoken together up to about this length.
const SPOKEN_PART = 130;
// A long first sentence is begun at its first comma or joining word, so that the answer begins sooner.
const LONG_FIRST_SENTENCE = 60;
const MIN_FIRST_PHRASE = 18;
// Kept from before the wake word fires, so "Hey Jarvis, remind me..." loses no words.
const PRE_ROLL_CHUNKS = 8;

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

/** The user or the browser does not allow the microphone, so trying again is pointless. */
export class MicrophoneBlockedError extends Error {}

type Chunk = Int16Array<ArrayBuffer>;

/** A reply being read aloud while it is written. */
export interface Speech {
  /** The whole reply so far. */
  update(markdown: string): void;
  /** Something to say if nothing has been heard yet. It is skipped when the reply is ready first. */
  fill(text: string): void;
  /** No more text is coming; resolves when everything was spoken or it was interrupted. */
  end(): Promise<void>;
}

/** Where the next part to speak ends, or `from` when no sentence is complete yet. */
export function sentenceEnd(text: string, from: number, complete: boolean): number {
  let end = from;
  if (from === 0) {
    const first = /[.!?:]+[*_"')]*\s|\n/.exec(text)?.index ?? text.length;
    const phrase = new RegExp(`^[^\\n]{${MIN_FIRST_PHRASE},}?(?:[,;]\\s|\\s(?=(?:because|and|but|so|which|when|while|if|who|where|by|for|with) ))`).exec(text)?.[0].length ?? Infinity;
    if (first > LONG_FIRST_SENTENCE && phrase < first && !text.slice(0, phrase).includes('`')) return phrase;
  }
  // A number followed by a full stop is a list marker, not a sentence.
  for (const m of text.slice(from).matchAll(/(?<!(?:^|\n)\s*\d+)[.!?:]+[*_"')]*\s|\n/g)) {
    const at = from + m.index + m[0].length;
    if (!speakable(text.slice(from, at)) || (text.slice(0, at).split('```').length - 1) % 2) continue;
    if (end > from && at - from > SPOKEN_PART) return end;
    end = at;
    if (from === 0) return end;
  }
  if (complete && (end === from || text.length - from <= SPOKEN_PART)) return text.length;
  return end;
}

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
  /** The browser keeps sound off until the page has been clicked or a key pressed. */
  readonly needsClick = signal(false);

  /** Receives audio while recording. */
  private sink: ((chunk: Chunk) => void) | null = null;
  private finishRecording: (() => void) | null = null;
  /** The last moments heard while waiting for the wake word; null when not waiting. */
  private recent: Chunk[] | null = null;
  private endSpeech: (() => void) | null = null;

  /**
   * Records until the speaker pauses or stopRecording() is called, then returns the text ('' if there were no words,
   * null if nobody spoke). A follow-up starts right after Jarvis spoke, so it ignores what was heard before.
   */
  async listen({ followUp = false, called = false } = {}): Promise<string | null> {
    if (this.recording()) return null;
    this.stopSpeaking();
    this.recording.set(true);

    const chunks: Chunk[] = [...((!followUp && this.recent) || [])];
    // After "Hey Jarvis" the speaker is known to be talking.
    let loud = 0;
    const heardSpeech = () => loud >= MIN_SPEECH_MS;
    let closeMic: (() => void) | null = null;
    let guess: Promise<string> | null = null;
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
          if (level > Math.max(0.01, noise * 3) && !(followUp && elapsed <= ECHO_MS)) {
            loud += CHUNK_MS;
            quiet = 0;
            guess = null;
          }
          if (heardSpeech() && quiet === GUESS_MS) {
            guess = this.transcribe(chunks);
            guess.catch(() => undefined);
          }
          const patience = heardSpeech() ? SILENCE_MS : followUp ? FOLLOW_UP_MS : called ? CALLED_MS : NO_SPEECH_MS;
          if (elapsed >= MAX_RECORDING_MS || quiet >= patience) resolve();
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
    if (!heardSpeech()) return null;
    return guess ?? this.transcribe(chunks);
  }

  private async transcribe(chunks: Chunk[]): Promise<string> {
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

  private trying: string | null = null;

  /** Lets the user hear a voice before choosing it. */
  async tryVoice(voice: string): Promise<void> {
    this.trying = voice;
    try {
      await this.speak("Good to hear from you. You've got a quiet morning, and it's twenty two degrees outside.");
    } finally {
      this.trying = null;
    }
  }

  /** Speaks the text; resolves when finished or interrupted. */
  speak(markdown: string): Promise<void> {
    const speech = this.startSpeech();
    speech.update(markdown);
    return speech.end();
  }

  /** Speaks a reply sentence by sentence while it is still being written. */
  startSpeech(): Speech {
    this.stopSpeaking();
    const cancel = new AbortController();
    const { signal } = cancel;
    const queue: Promise<Blob>[] = [];
    let previous: Promise<unknown> = Promise.resolve();
    let written = '';
    let sent = 0;
    let spoken = 0;
    let ended = false;
    let wake: () => void = () => undefined;
    this.endSpeech = () => cancel.abort();
    signal.addEventListener('abort', () => wake());

    // The first sound is the start of the reply or a filler, whichever is ready first.
    let opening = true;
    let open: (filler: Blob | null) => void = () => undefined;
    const opened = new Promise<Blob | null>((resolve) => (open = resolve));
    signal.addEventListener('abort', () => open(null));

    const enqueue = (part: string) => {
      const text = speakable(part).slice(0, MAX_SPOKEN - spoken);
      if (!text) return;
      spoken += text.length;
      this.speaking.set(true);
      // Fetched before it is needed, so there is no gap, but in order, so a long part never delays the first one.
      const audio = previous.then(() => this.synthesize(text, signal));
      previous = audio;
      audio.then(() => open(null), () => open(null));
      queue.push(audio);
      wake();
    };
    const flush = () => {
      for (let cut = sentenceEnd(written, sent, ended); cut > sent; cut = sentenceEnd(written, sent, ended)) {
        enqueue(written.slice(sent, cut));
        sent = cut;
      }
    };
    const playing = (async () => {
      try {
        const filler = await opened;
        opening = false;
        if (filler) await this.play(filler, signal);
        while (!signal.aborted) {
          const next = queue.shift();
          if (next) await this.play(await next, signal);
          else if (ended) return;
          else await new Promise<void>((resolve) => (wake = resolve));
        }
      } catch (err) {
        if (!signal.aborted) throw err;
      } finally {
        if (!signal.aborted) this.speaking.set(false);
        cancel.abort();
      }
    })();
    playing.catch(() => undefined);

    return {
      fill: (text) => {
        this.synthesize(text, signal)
          .then((audio) => {
            if (!opening || signal.aborted) return;
            this.speaking.set(true);
            open(audio);
          })
          .catch(() => undefined);
      },
      update: (markdown) => {
        // Links to sources are for reading, not for listening.
        written = markdown.replace(/\n+Source: \[[\s\S]*$/, '');
        if (!signal.aborted) flush();
      },
      end: () => {
        ended = true;
        if (!signal.aborted) flush();
        if (!spoken) open(null);
        wake();
        return playing;
      },
    };
  }

  private async synthesize(text: string, signal: AbortSignal): Promise<Blob> {
    const res = await this.api.fetch('/assistant/voice/synthesize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice: this.trying ?? undefined }),
      signal,
    });
    return res.blob();
  }

  private async play(blob: Blob, signal: AbortSignal): Promise<void> {
    if (signal.aborted) return;
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    try {
      await new Promise<void>((resolve, reject) => {
        signal.addEventListener('abort', () => resolve());
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error('Could not play the reply.'));
        audio.play().catch((err) =>
          reject(err.name === 'NotAllowedError' ? new Error('The browser is keeping sound off. Click anywhere on this page once, then ask again.') : err)
        );
      });
    } finally {
      audio.pause();
      URL.revokeObjectURL(url);
    }
  }

  stopSpeaking(): void {
    this.endSpeech?.();
    this.endSpeech = null;
    this.speaking.set(false);
  }

  /** Loads the AI model ahead of a question, so the first answer is not slow. */
  warm(spoken = false): void {
    this.api.post('/assistant/warm', { spoken }).catch(() => undefined);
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
    }, () => ws?.close());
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

  private async openMicrophone(onChunk: (chunk: Chunk) => void, onUnplugged?: () => void): Promise<() => void> {
    if (!navigator.mediaDevices) {
      throw new MicrophoneBlockedError('The microphone only works at http://localhost or over HTTPS.');
    }
    const stream = await navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      .catch((err) => {
        if (err.name === 'NotFoundError') throw new Error('No microphone is connected.');
        throw new MicrophoneBlockedError('Jarvis cannot use the microphone. Allow it in the browser address bar, then try again.');
      });
    const context = new AudioContext({ sampleRate: SAMPLE_RATE });
    const allowSound = () => void context.resume();
    const report = () => this.needsClick.set(context.state === 'suspended');
    context.onstatechange = report;
    document.addEventListener('pointerdown', allowSound);
    document.addEventListener('keydown', allowSound);
    stream.getAudioTracks()[0].onended = () => onUnplugged?.();
    const close = () => {
      document.removeEventListener('pointerdown', allowSound);
      document.removeEventListener('keydown', allowSound);
      context.onstatechange = null;
      this.needsClick.set(false);
      stream.getTracks().forEach((t) => t.stop());
      if (context.state !== 'closed') void context.close();
    };
    const worklet = URL.createObjectURL(new Blob([PCM_WORKLET], { type: 'text/javascript' }));
    try {
      await context.audioWorklet.addModule(worklet);
      const node = new AudioWorkletNode(context, 'pcm');
      node.port.onmessage = (e) => onChunk(e.data);
      context.createMediaStreamSource(stream).connect(node);
      report();
      return close;
    } catch {
      close();
      throw new Error('This browser cannot record audio for Jarvis. Use Chrome or Edge.');
    } finally {
      URL.revokeObjectURL(worklet);
    }
  }
}
